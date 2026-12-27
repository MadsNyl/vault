import { Schema } from "effect"

// Host-neutral domain: the web app, the Worker and (later) the iPhone app share it.
// Shapes mirror the secrets service API (../secrets/src/api.ts).

export const Whoami = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  kind: Schema.Literals(["session", "agent"]),
  email: Schema.String,
  projects: Schema.Array(Schema.String),
  canWrite: Schema.Boolean,
  expiresAt: Schema.NullOr(Schema.Number)
})
export type Whoami = typeof Whoami.Type

export const ProjectSummary = Schema.Struct({ project: Schema.String, count: Schema.Number })
export type ProjectSummary = typeof ProjectSummary.Type

export const SecretMeta = Schema.Struct({
  name: Schema.String,
  updatedAt: Schema.Number,
  updatedBy: Schema.String
})
export type SecretMeta = typeof SecretMeta.Type

export const SecretValue = Schema.Struct({ name: Schema.String, value: Schema.String })

export const TokenInfo = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  kind: Schema.Literals(["session", "agent"]),
  email: Schema.String,
  projects: Schema.Array(Schema.String),
  canWrite: Schema.Boolean,
  createdAt: Schema.Number,
  expiresAt: Schema.NullOr(Schema.Number),
  lastUsedAt: Schema.NullOr(Schema.Number)
})
export type TokenInfo = typeof TokenInfo.Type

export const CreateToken = Schema.Struct({
  name: Schema.String,
  projects: Schema.Array(Schema.String),
  canWrite: Schema.Boolean,
  ttlDays: Schema.optional(Schema.Number)
})
export type CreateToken = typeof CreateToken.Type

/** The new token's value is shown once, right after it's created. */
export const CreatedToken = Schema.Struct({ id: Schema.String, token: Schema.String })

export const AuditEntry = Schema.Struct({
  at: Schema.Number,
  actor: Schema.String,
  action: Schema.String,
  project: Schema.NullOr(Schema.String),
  name: Schema.NullOr(Schema.String)
})
export type AuditEntry = typeof AuditEntry.Type

// Same rules the secrets service enforces, checked early in forms.
export const PROJECT_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/
export const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/

// ---------- errors (each carries the status the Worker answers with) ----------

export class NotLoggedIn extends Schema.TaggedError<NotLoggedIn>()(
  "NotLoggedIn",
  { message: Schema.String },
  { httpApiStatus: 401 }
) {}

export class Denied extends Schema.TaggedError<Denied>()("Denied", { message: Schema.String }, { httpApiStatus: 403 }) {}

export class NotFound extends Schema.TaggedError<NotFound>()("NotFound", { message: Schema.String }, {
  httpApiStatus: 404
}) {}

export class Invalid extends Schema.TaggedError<Invalid>()("Invalid", { message: Schema.String }, {
  httpApiStatus: 400
}) {}

/** A readable line for any failure a Query or Command can end with. */
export const errorText = (error: unknown): string => {
  if (typeof error === "object" && error !== null) {
    const e = error as { _tag?: string; message?: string; kind?: string; status?: number }
    if (e._tag === "NotLoggedIn") return "Your session ended. Log in again."
    if (typeof e.message === "string" && e.message !== "") return e.message
    if (e.status !== undefined) return `Request failed (HTTP ${e.status})`
    if (e.kind !== undefined) return `Request failed (${e.kind})`
  }
  return "Something went wrong"
}

export const formatTime = (ms: number | null): string =>
  ms === null ? "never" : new Date(ms).toISOString().replace("T", " ").slice(0, 16)
