import { Context, Layer } from "effect"
import { HttpApiClient } from "effect/http-api"
import { Query, UiHttpApi } from "effect/ui"
import { VaultApi } from "./api.ts"

/**
 * The typed client of `VaultApi`. It only needs an `HttpClient`: the browser
 * provides `FetchHttpClient` (same origin, cookie sent automatically); a
 * native host provides one with its own base URL and auth.
 */
export class VaultClient extends Context.Service<VaultClient, HttpApiClient.ForApi<typeof VaultApi>>()(
  "vault/VaultClient"
) {
  static readonly layer = Layer.effect(VaultClient, HttpApiClient.make(VaultApi))
}

// Every Query below carries one of these tags; Commands invalidate them.
export const SecretsTag = Query.Tag("secrets")
export const TokensTag = Query.Tag("tokens")
export const AuditTag = Query.Tag("audit")

const base = { api: VaultApi, client: VaultClient, group: "vault" } as const

// ---------- queries ----------

export class GetMe extends UiHttpApi.QueryService<GetMe>()("vault/GetMe", {
  ...base,
  endpoint: "me",
  staleTime: "5 minutes"
}) {}

export class ListProjects extends UiHttpApi.QueryService<ListProjects>()("vault/ListProjects", {
  ...base,
  endpoint: "projects",
  staleTime: "30 seconds",
  tags: [SecretsTag]
}) {}

export class ListSecrets extends UiHttpApi.QueryService<ListSecrets>()("vault/ListSecrets", {
  ...base,
  endpoint: "secrets",
  staleTime: "30 seconds",
  tags: [SecretsTag]
}) {}

export class ListTokens extends UiHttpApi.QueryService<ListTokens>()("vault/ListTokens", {
  ...base,
  endpoint: "tokens",
  staleTime: "30 seconds",
  tags: [TokensTag]
}) {}

export class ListAudit extends UiHttpApi.QueryService<ListAudit>()("vault/ListAudit", {
  ...base,
  endpoint: "audit",
  staleTime: "10 seconds",
  tags: [AuditTag]
}) {}

// ---------- commands ----------

/** Reading a value is a Command, not a Query: it is never cached, and each one is audit-logged. */
export class RevealSecret extends UiHttpApi.CommandService<RevealSecret>()("vault/RevealSecret", {
  ...base,
  endpoint: "reveal",
  invalidates: () => [AuditTag]
}) {}

export class SetSecret extends UiHttpApi.CommandService<SetSecret>()("vault/SetSecret", {
  ...base,
  endpoint: "setSecret",
  invalidates: () => [SecretsTag, AuditTag]
}) {}

export class DeleteSecret extends UiHttpApi.CommandService<DeleteSecret>()("vault/DeleteSecret", {
  ...base,
  endpoint: "deleteSecret",
  invalidates: () => [SecretsTag, AuditTag]
}) {}

export class CreateAgentToken extends UiHttpApi.CommandService<CreateAgentToken>()("vault/CreateAgentToken", {
  ...base,
  endpoint: "createToken",
  invalidates: () => [TokensTag, AuditTag]
}) {}

export class RevokeToken extends UiHttpApi.CommandService<RevokeToken>()("vault/RevokeToken", {
  ...base,
  endpoint: "revokeToken",
  invalidates: () => [TokensTag, AuditTag]
}) {}

export class Logout extends UiHttpApi.CommandService<Logout>()("vault/Logout", { ...base, endpoint: "logout" }) {}

/** Every Query and Command of the app, plus the `VaultClient` they share. Hosts add only an `HttpClient`. */
export const VaultLayer = Layer.mergeAll(
  GetMe.layer,
  ListProjects.layer,
  ListSecrets.layer,
  ListTokens.layer,
  ListAudit.layer,
  RevealSecret.layer,
  SetSecret.layer,
  DeleteSecret.layer,
  CreateAgentToken.layer,
  RevokeToken.layer,
  Logout.layer
).pipe(Layer.provideMerge(VaultClient.layer))
