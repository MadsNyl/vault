import { Schema } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { errorText, PROJECT_RE } from "../domain.ts"
import { CreateAgentToken, ListProjects, ListTokens, RevokeToken } from "../queries.ts"

// Agent tokens: list, create (value shown once), revoke. Host-neutral.

export const TokensMessage = UiSchema.TaggedEnum({
  RequestedCreate: {},
  ChangedDraftName: { name: Schema.String },
  ToggledDraftProject: { project: Schema.String },
  ChangedDraftExtraProjects: { text: Schema.String },
  ToggledDraftWrite: {},
  ChangedDraftTtl: { text: Schema.String },
  RequestedSubmit: {},
  SucceededCreate: { id: Schema.String, token: Schema.String },
  RequestedCloseDialog: {},
  RequestedRevoke: { id: Schema.String },
  ConfirmedRevoke: {},
  CancelledRevoke: {},
  SucceededRevoke: {},
  Failed: { reason: Schema.String },
  DismissedError: {}
})

const Draft = Schema.Struct({
  name: Schema.String,
  /** Picked from the existing projects. */
  projects: Schema.Array(Schema.String),
  /** Comma-separated extra names, or `*` for every project. */
  extra: Schema.String,
  canWrite: Schema.Boolean,
  ttlDays: Schema.String,
  error: Schema.NullOr(Schema.String)
})

const TokensDef = Component.define({
  name: "Tokens",
  model: Schema.Struct({
    draft: Schema.NullOr(Draft),
    /** The new token, shown once until the dialog closes. */
    created: Schema.NullOr(Schema.Struct({ id: Schema.String, token: Schema.String })),
    confirmRevoke: Schema.NullOr(Schema.String),
    error: Schema.NullOr(Schema.String)
  }),
  message: TokensMessage,
  // The created token must not come back after a remount.
  restore: (model) => ({ ...model, created: null }),
  queries: {
    tokens: { query: ListTokens, args: () => ({}) },
    projects: { query: ListProjects, args: () => ({}) }
  }
})

const emptyDraft = { name: "", projects: [], extra: "", canWrite: false, ttlDays: "", error: null }

export const TokensLogic = TokensDef.logic({
  init: () => ({ draft: null, created: null, confirmRevoke: null, error: null }),
  update: {
    RequestedCreate: ($) => $.evolve({ draft: emptyDraft, created: null }),
    ChangedDraftName: ($, { name }) => ($.model.draft ? $.evolve({ draft: { ...$.model.draft, name, error: null } }) : $.model),
    ToggledDraftProject: ($, { project }) => {
      const d = $.model.draft
      if (!d) return $.model
      const projects = d.projects.includes(project) ? d.projects.filter((p) => p !== project) : [...d.projects, project]
      return $.evolve({ draft: { ...d, projects, error: null } })
    },
    ChangedDraftExtraProjects: ($, { text }) =>
      $.model.draft ? $.evolve({ draft: { ...$.model.draft, extra: text, error: null } }) : $.model,
    ToggledDraftWrite: ($) => ($.model.draft ? $.evolve({ draft: { ...$.model.draft, canWrite: !$.model.draft.canWrite } }) : $.model),
    ChangedDraftTtl: ($, { text }) => ($.model.draft ? $.evolve({ draft: { ...$.model.draft, ttlDays: text, error: null } }) : $.model),
    RequestedSubmit: ($) => {
      const d = $.model.draft
      if (!d) return $.model
      const name = d.name.trim()
      const extra = d.extra.split(",").map((p) => p.trim()).filter(Boolean)
      const projects = [...new Set([...d.projects, ...extra])]
      const fail = (error: string) => $.evolve({ draft: { ...d, error } })
      if (name === "" || name.length > 64) return fail("Give the token a name (max 64 characters).")
      if (projects.length === 0) return fail("Pick at least one project, or type * for all.")
      const bad = projects.find((p) => p !== "*" && !PROJECT_RE.test(p))
      if (bad !== undefined) return fail(`'${bad}' isn't a valid project name.`)
      const ttl = d.ttlDays.trim() === "" ? undefined : Number(d.ttlDays)
      if (ttl !== undefined && !(ttl > 0)) return fail("Expiry must be a positive number of days, or empty.")
      return $.run(
        CreateAgentToken.make({
          payload: { name, projects, canWrite: d.canWrite, ...(ttl === undefined ? {} : { ttlDays: ttl }) }
        }).pipe(
          Command.match({
            onSuccess: (created) => TokensMessage.SucceededCreate(created),
            onFailure: (error) => TokensMessage.Failed({ reason: errorText(error) })
          })
        )
      )
    },
    SucceededCreate: ($, created) => $.evolve({ draft: null, created }),
    RequestedCloseDialog: ($) => $.evolve({ draft: null, created: null }),
    RequestedRevoke: ($, { id }) => $.evolve({ confirmRevoke: id }),
    CancelledRevoke: ($) => $.evolve({ confirmRevoke: null }),
    ConfirmedRevoke: ($) => {
      const id = $.model.confirmRevoke
      if (id === null) return $.model
      return $.run(
        RevokeToken.make({ params: { id } }).pipe(
          Command.match({
            onSuccess: () => TokensMessage.SucceededRevoke(),
            onFailure: (error) => TokensMessage.Failed({ reason: errorText(error) })
          })
        )
      )
    },
    SucceededRevoke: ($) => $.evolve({ confirmRevoke: null }),
    Failed: ($, { reason }) =>
      $.model.draft !== null
        ? $.evolve({ draft: { ...$.model.draft, error: reason } })
        : $.evolve({ confirmRevoke: null, error: reason }),
    DismissedError: ($) => $.evolve({ error: null })
  }
})
