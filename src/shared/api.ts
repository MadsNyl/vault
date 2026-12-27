import { Context, Redacted, Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware, HttpApiSchema, HttpApiSecurity } from "effect/http-api"
import {
  AuditEntry,
  CreatedToken,
  CreateToken,
  Denied,
  Invalid,
  NotFound,
  NotLoggedIn,
  ProjectSummary,
  SecretMeta,
  SecretValue,
  TokenInfo,
  Whoami
} from "./domain.ts"

/** The secrets-service session token behind the HttpOnly cookie, provided to every handler. */
export class SessionToken extends Context.Service<SessionToken, Redacted.Redacted<string>>()("vault/SessionToken") {}

export const SESSION_COOKIE = "vault_session"

/**
 * The browser sends the cookie on its own; the iPhone app sends its token as a
 * bearer header. Clients need no implementation. The Worker's lives in `src/server`.
 */
export class Session extends HttpApiMiddleware.Service<Session, { provides: SessionToken; requires: never }>()(
  "vault/Session",
  {
    security: {
      cookie: HttpApiSecurity.apiKey({ key: SESSION_COOKIE, in: "cookie" }),
      bearer: HttpApiSecurity.bearer
    },
    error: NotLoggedIn
  }
) {}

const errors = [Denied, NotFound, Invalid]
const project = { project: Schema.String }
const secret = { project: Schema.String, name: Schema.String }

export class VaultGroup extends HttpApiGroup.make("vault")
  .add(
    HttpApiEndpoint.get("me", "/me", { success: Whoami, error: errors }),
    HttpApiEndpoint.get("projects", "/projects", { success: Schema.Array(ProjectSummary), error: errors }),
    HttpApiEndpoint.get("secrets", "/projects/:project/secrets", {
      params: project,
      success: Schema.Array(SecretMeta),
      error: errors
    }),
    HttpApiEndpoint.get("reveal", "/projects/:project/secrets/:name", {
      params: secret,
      success: SecretValue,
      error: errors
    }),
    HttpApiEndpoint.put("setSecret", "/projects/:project/secrets/:name", {
      params: secret,
      payload: Schema.Struct({ value: Schema.String }),
      success: HttpApiSchema.NoContent,
      error: errors
    }),
    HttpApiEndpoint.delete("deleteSecret", "/projects/:project/secrets/:name", {
      params: secret,
      success: HttpApiSchema.NoContent,
      error: errors
    }),
    HttpApiEndpoint.get("tokens", "/tokens", { success: Schema.Array(TokenInfo), error: errors }),
    HttpApiEndpoint.post("createToken", "/tokens", { payload: CreateToken, success: CreatedToken, error: errors }),
    HttpApiEndpoint.delete("revokeToken", "/tokens/:id", {
      params: { id: Schema.String },
      success: HttpApiSchema.NoContent,
      error: errors
    }),
    HttpApiEndpoint.get("audit", "/audit", { success: Schema.Array(AuditEntry), error: errors }),
    HttpApiEndpoint.post("logout", "/logout", { success: HttpApiSchema.NoContent, error: errors })
  )
  .middleware(Session)
  .prefix("/api")
{}

export class VaultApi extends HttpApi.make("vault").add(VaultGroup) {}
