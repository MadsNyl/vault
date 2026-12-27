import { Context, Effect, Layer, Option, Stream, SubscriptionRef } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"
import * as NativeHttpClient from "@effect/ui-native/NativeHttpClient"
import * as Crypto from "expo-crypto"
import * as Linking from "expo-linking"
import * as SecureStore from "expo-secure-store"
import * as WebBrowser from "expo-web-browser"

export const SECRETS_URL = "https://secrets.madsnylund.no"
export const VAULT_URL = "https://vault.madsnylund.no"
const STORE_KEY = "vault.session"

/**
 * The secrets-service session token, kept in the iOS Keychain (expo-secure-store)
 * and mirrored in memory for the HTTP client. `changes` drives the signed-in state.
 */
export class Session extends Context.Service<Session, {
  readonly current: Effect.Effect<Option.Option<string>>
  readonly changes: Stream.Stream<Option.Option<string>>
  readonly save: (token: string) => Effect.Effect<void>
  readonly clear: Effect.Effect<void>
}>()("vault-native/Session") {
  static readonly layer = Layer.effect(
    Session,
    Effect.gen(function*() {
      const stored = yield* Effect.promise(() => SecureStore.getItemAsync(STORE_KEY).catch(() => null))
      const ref = yield* SubscriptionRef.make(Option.fromNullishOr(stored))
      return Session.of({
        current: SubscriptionRef.get(ref),
        changes: SubscriptionRef.changes(ref),
        save: (token) =>
          Effect.promise(() => SecureStore.setItemAsync(STORE_KEY, token)).pipe(
            Effect.andThen(SubscriptionRef.set(ref, Option.some(token)))
          ),
        clear: Effect.promise(() => SecureStore.deleteItemAsync(STORE_KEY).catch(() => undefined)).pipe(
          Effect.andThen(SubscriptionRef.set(ref, Option.none()))
        )
      })
    })
  )
}

/** The vault API client's HTTP: absolute URLs on vault.madsnylund.no, with the session as a bearer token. */
export const AuthedHttpClient = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function*() {
    const client = yield* HttpClient.HttpClient
    const session = yield* Session
    return client.pipe(
      HttpClient.mapRequestEffect((request) =>
        Effect.map(session.current, (token) =>
          Option.match(token, {
            onNone: () => request,
            onSome: (t) => HttpClientRequest.bearerToken(request, t)
          })
        )
      ),
      HttpClient.mapRequest(HttpClientRequest.prependUrl(VAULT_URL))
    )
  })
).pipe(Layer.provide(NativeHttpClient.layer))

const base64Url = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
const bytesToBase64Url = (bytes: Uint8Array) => {
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return base64Url(btoa(bin))
}
const query = (params: Record<string, string>) =>
  Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&")
const param = (url: string, name: string) => {
  const m = url.match(new RegExp(`[?&]${name}=([^&#]*)`))
  return m ? decodeURIComponent(m[1]!) : undefined
}

export type LoginResult =
  | { readonly _tag: "LoggedIn" }
  | { readonly _tag: "Cancelled" }
  | { readonly _tag: "Failed"; readonly reason: string }

/**
 * Google login through the secrets service in an in-app browser (ASWebAuthenticationSession).
 * PKCE: only this app knows the verifier, so a code delivered to the app's URL is useless to anyone else.
 */
export const logIn: Effect.Effect<LoginResult, never, Session> = Effect.gen(function*() {
  const session = yield* Session
  const verifier = bytesToBase64Url(Crypto.getRandomBytes(32))
  const challenge = base64Url(
    yield* Effect.promise(() =>
      Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 })
    )
  )
  const state = bytesToBase64Url(Crypto.getRandomBytes(18))
  // `vault://auth` in the installed app, `exp://<host>/--/auth` in Expo Go.
  const returnUrl = Linking.createURL("auth")
  const loginUrl = `${SECRETS_URL}/auth/login?${
    query({ return: returnUrl, state, code_challenge: challenge, code_challenge_method: "S256" })
  }`
  const result = yield* Effect.promise(() => WebBrowser.openAuthSessionAsync(loginUrl, returnUrl))
  if (result.type !== "success") return { _tag: "Cancelled" } as const
  const code = param(result.url, "code")
  if (code === undefined || param(result.url, "state") !== state) {
    return { _tag: "Failed", reason: "The login didn't come back as expected. Try again." } as const
  }
  const res = yield* Effect.promise(() =>
    fetch(`${SECRETS_URL}/auth/exchange`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, code_verifier: verifier, name: "Vault iPhone app" })
    }).then(async (r) => ({ ok: r.ok, status: r.status, body: (await r.json().catch(() => ({}))) as { token?: string; error?: string } }))
  )
  if (!res.ok || !res.body.token) {
    return { _tag: "Failed", reason: res.body.error ?? `Login failed (HTTP ${res.status})` } as const
  }
  yield* session.save(res.body.token)
  return { _tag: "LoggedIn" } as const
})
