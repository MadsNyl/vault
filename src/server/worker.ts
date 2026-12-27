import { Context, Effect, Layer, Redacted, Schema } from "effect"
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { Session, SESSION_COOKIE, SessionToken, VaultApi } from "#shared/api"
import { AuditEntry, CreatedToken, NotLoggedIn, ProjectSummary, SecretMeta, SecretValue, TokenInfo, Whoami } from "#shared/domain"
import { callSecrets, type Env, WorkerEnv } from "./secrets.ts"

const STATE_COOKIE = "vault_login_state"
const SESSION_DAYS = 7
const seg = encodeURIComponent

// ---------- API: every endpoint forwards to the secrets service with the session token ----------

const withToken = <A, E, R>(httpEffect: Effect.Effect<A, E, R>, credential: Redacted.Redacted<string>) =>
  Redacted.value(credential) === ""
    ? Effect.fail(new NotLoggedIn({ message: "Not logged in" }))
    : Effect.provideService(httpEffect, SessionToken, credential)

// The web app's HttpOnly cookie, or the iPhone app's bearer token: both are secrets-service session tokens.
const SessionLive = Layer.succeed(Session)({
  cookie: (httpEffect, { credential }) => withToken(httpEffect, credential),
  bearer: (httpEffect, { credential }) => withToken(httpEffect, credential)
})

const VaultHandlers = HttpApiBuilder.group(VaultApi, "vault", (handlers) =>
  handlers.handleAll({
    me: () => callSecrets("/v1/whoami", Whoami),
    projects: () =>
      callSecrets("/v1/projects", Schema.Struct({ projects: Schema.Array(ProjectSummary) })).pipe(
        Effect.map((r) => r.projects)
      ),
    secrets: ({ params }) =>
      callSecrets(`/v1/secrets/${seg(params.project)}`, Schema.Struct({ secrets: Schema.Array(SecretMeta) })).pipe(
        Effect.map((r) => r.secrets)
      ),
    reveal: ({ params }) => callSecrets(`/v1/secrets/${seg(params.project)}/${seg(params.name)}`, SecretValue),
    setSecret: ({ params, payload }) =>
      callSecrets(`/v1/secrets/${seg(params.project)}/${seg(params.name)}`, null, { method: "PUT", body: payload }),
    deleteSecret: ({ params }) =>
      callSecrets(`/v1/secrets/${seg(params.project)}/${seg(params.name)}`, null, { method: "DELETE" }),
    tokens: () =>
      callSecrets("/v1/tokens", Schema.Struct({ tokens: Schema.Array(TokenInfo) })).pipe(Effect.map((r) => r.tokens)),
    createToken: ({ payload }) => callSecrets("/v1/tokens", CreatedToken, { method: "POST", body: payload }),
    revokeToken: ({ params }) => callSecrets(`/v1/tokens/${seg(params.id)}`, null, { method: "DELETE" }),
    audit: () =>
      callSecrets("/v1/audit?limit=200", Schema.Struct({ entries: Schema.Array(AuditEntry) })).pipe(
        Effect.map((r) => r.entries)
      ),
    logout: () =>
      callSecrets("/v1/session", null, { method: "DELETE" }).pipe(
        Effect.ignore,
        Effect.andThen(HttpApiBuilder.securitySetCookie(Session.security.cookie, "", { path: "/", maxAge: 0, sameSite: "lax" }))
      )
  })
).pipe(Layer.provide(SessionLive))

const ApiRoutes = HttpApiBuilder.layer(VaultApi).pipe(Layer.provide(VaultHandlers))

// ---------- browser login, through the secrets service's Google flow ----------

const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax" } as const

const AuthRoutes = HttpRouter.addAll([
  HttpRouter.route(
    "GET",
    "/auth/login",
    Effect.gen(function*() {
      const env = yield* WorkerEnv
      const state = crypto.randomUUID().replace(/-/g, "")
      const url = new URL(`${env.SECRETS_URL}/auth/login`)
      url.search = new URLSearchParams({ return: `${env.APP_URL}/auth/callback`, state }).toString()
      return HttpServerResponse.redirect(url).pipe(
        HttpServerResponse.setCookieUnsafe(STATE_COOKIE, state, { ...cookieOptions, path: "/auth", maxAge: "10 minutes" })
      )
    })
  ),
  HttpRouter.route(
    "GET",
    "/auth/callback",
    Effect.gen(function*() {
      const env = yield* WorkerEnv
      const request = yield* HttpServerRequest.HttpServerRequest
      const url = new URL(request.url, env.APP_URL)
      const code = url.searchParams.get("code")
      const expected = request.cookies[STATE_COOKIE]
      if (!code || !expected || url.searchParams.get("state") !== expected) {
        return HttpServerResponse.text("Login failed: state mismatch. Go back and try again.", { status: 400 })
      }
      const res = yield* Effect.promise(() =>
        (env.SECRETS ?? globalThis).fetch(
          new Request(`${env.SECRETS_URL}/auth/exchange`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ code, name: "vault (web)", ttlDays: SESSION_DAYS })
          })
        )
      )
      const body = (yield* Effect.promise(() => res.json().catch(() => ({})))) as { token?: string; error?: string }
      if (!res.ok || !body.token) {
        return HttpServerResponse.text(`Login failed: ${body.error ?? res.status}`, { status: 403 })
      }
      return HttpServerResponse.redirect("/").pipe(
        HttpServerResponse.setCookieUnsafe(SESSION_COOKIE, body.token, {
          ...cookieOptions,
          path: "/",
          maxAge: `${SESSION_DAYS} days`
        }),
        HttpServerResponse.expireCookieUnsafe(STATE_COOKIE, { path: "/auth" })
      )
    })
  )
])

const { handler } = HttpRouter.toWebHandler(
  Layer.mergeAll(ApiRoutes, AuthRoutes).pipe(Layer.provide(HttpServer.layerServices)),
  { disableLogger: true }
)

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    // Assets run first for everything else (see infra); anything that still
    // reaches the Worker outside /api and /auth is the SPA shell.
    if (!pathname.startsWith("/api/") && !pathname.startsWith("/auth/")) return env.ASSETS.fetch(request)
    return handler(request, Context.make(WorkerEnv, env))
  }
}
