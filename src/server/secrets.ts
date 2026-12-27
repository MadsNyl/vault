import { Context, Effect, Redacted, Schema } from "effect"
import { SessionToken } from "#shared/api"
import { Denied, Invalid, NotFound, NotLoggedIn } from "#shared/domain"

interface Fetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>
}

/** The Worker's bindings, provided per request by the fetch handler. */
export interface Env {
  ASSETS: Fetcher
  /** Service binding to the secrets Worker; falls back to public fetch when absent. */
  SECRETS?: Fetcher
  SECRETS_URL: string
  APP_URL: string
}
export class WorkerEnv extends Context.Service<WorkerEnv, Env>()("vault/WorkerEnv") {}

export type SecretsError = NotLoggedIn | Denied | NotFound | Invalid

/** Calls the secrets service, mapping its status codes onto the API's typed errors. */
export const callSecrets = Effect.fnUntraced(function*<A, I>(
  path: string,
  schema: Schema.Codec<A, I> | null,
  init: { method?: string; body?: unknown; token?: Redacted.Redacted<string> } = {}
) {
  const env = yield* WorkerEnv
  const token = init.token ?? (yield* SessionToken)
  const request = new Request(`${env.SECRETS_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${Redacted.value(token)}`,
      ...(init.body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) })
  })
  const res = yield* Effect.promise(() => (env.SECRETS ?? globalThis).fetch(request))
  const body = (yield* Effect.promise(() => res.json().catch(() => ({})))) as { error?: string }
  if (!res.ok) {
    const message = body.error ?? `secrets service answered ${res.status}`
    if (res.status === 401) return yield* new NotLoggedIn({ message })
    if (res.status === 403) return yield* new Denied({ message })
    if (res.status === 404) return yield* new NotFound({ message })
    if (res.status === 400 || res.status === 413) return yield* new Invalid({ message })
    return yield* Effect.die(new Error(message))
  }
  if (schema === null) return undefined as A
  return yield* Schema.decodeUnknownEffect(schema)(body).pipe(Effect.orDie)
})
