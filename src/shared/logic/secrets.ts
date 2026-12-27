import { Schema } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { errorText, NAME_RE } from "../domain.ts"
import { DeleteSecret, ListSecrets, RevealSecret, SetSecret } from "../queries.ts"

// One project's secrets: list, reveal, add, edit, delete.
// Host-neutral: the web view (src/web) and a native view finish it.

export const SecretsMessage = UiSchema.TaggedEnum({
  RequestedReveal: { name: Schema.String },
  SucceededReveal: { name: Schema.String, value: Schema.String },
  RequestedHide: { name: Schema.String },
  RequestedNew: {},
  RequestedEdit: { name: Schema.String },
  ChangedDraftName: { name: Schema.String },
  ChangedDraftValue: { value: Schema.String },
  RequestedSave: {},
  SucceededSave: { name: Schema.String },
  RequestedCloseEditor: {},
  RequestedDelete: { name: Schema.String },
  ConfirmedDelete: {},
  CancelledDelete: {},
  SucceededDelete: { name: Schema.String },
  Failed: { reason: Schema.String },
  DismissedError: {}
})

const Editor = Schema.Struct({
  mode: Schema.Literals(["new", "edit"]),
  name: Schema.String,
  value: Schema.String,
  error: Schema.NullOr(Schema.String)
})

const SecretsDef = Component.define({
  name: "Secrets",
  props: Schema.Struct({ project: Schema.String }),
  model: Schema.Struct({
    /** Values revealed in this view; dropped when the page goes away. */
    revealed: Schema.Record(Schema.String, Schema.String),
    editor: Schema.NullOr(Editor),
    confirmDelete: Schema.NullOr(Schema.String),
    error: Schema.NullOr(Schema.String)
  }),
  message: SecretsMessage,
  // Revealed values never survive a restore (e.g. hydration or a remount).
  restore: (model) => ({ ...model, revealed: {} }),
  queries: {
    secrets: { query: ListSecrets, args: ({ props }) => ({ params: { project: props.project } }) }
  }
})

/** Reads one value and reports it to this logic. */
export const revealCommand = (project: string, name: string) =>
  RevealSecret.make({ params: { project, name } }).pipe(
    Command.match({
      onSuccess: (secret) => SecretsMessage.SucceededReveal({ name, value: secret.value }),
      onFailure: (error) => SecretsMessage.Failed({ reason: errorText(error) })
    })
  )

const without = (record: Record<string, string>, key: string) => {
  const { [key]: _gone, ...rest } = record
  return rest
}

export const SecretsLogic = SecretsDef.logic({
  init: () => ({ revealed: {}, editor: null, confirmDelete: null, error: null }),
  update: {
    // Fetched once per page visit: a value already here isn't read (and logged) again.
    RequestedReveal: ($, { name }) =>
      $.model.revealed[name] !== undefined ? $.model : $.run(revealCommand($.props.project, name)),
    SucceededReveal: ($, { name, value }) => $.evolve({ revealed: (r) => ({ ...r, [name]: value }) }),
    RequestedHide: ($, { name }) => $.evolve({ revealed: (r) => without(r, name) }),

    RequestedNew: ($) => $.evolve({ editor: { mode: "new", name: "", value: "", error: null } }),
    // Editing starts from the revealed value when there is one, else blank (the old value stays until saved).
    RequestedEdit: ($, { name }) =>
      $.evolve({ editor: { mode: "edit", name, value: $.model.revealed[name] ?? "", error: null } }),
    ChangedDraftName: ($, { name }) =>
      $.model.editor === null ? $.model : $.evolve({ editor: { ...$.model.editor, name, error: null } }),
    ChangedDraftValue: ($, { value }) =>
      $.model.editor === null ? $.model : $.evolve({ editor: { ...$.model.editor, value, error: null } }),
    RequestedSave: ($) => {
      const editor = $.model.editor
      if (editor === null) return $.model
      const name = editor.name.trim()
      if (!NAME_RE.test(name)) {
        return $.evolve({ editor: { ...editor, error: "Use env-var style: letters, digits and _, not starting with a digit." } })
      }
      if (editor.value === "") return $.evolve({ editor: { ...editor, error: "The value can't be empty." } })
      return $.run(
        SetSecret.make({ params: { project: $.props.project, name }, payload: { value: editor.value } }).pipe(
          Command.match({
            onSuccess: () => SecretsMessage.SucceededSave({ name }),
            onFailure: (error) => SecretsMessage.Failed({ reason: errorText(error) })
          })
        )
      )
    },
    SucceededSave: ($, { name }) =>
      $.evolve({
        editor: null,
        // A shown value would now be stale.
        revealed: (r) => without(r, name)
      }),
    RequestedCloseEditor: ($) => $.evolve({ editor: null }),

    RequestedDelete: ($, { name }) => $.evolve({ confirmDelete: name }),
    CancelledDelete: ($) => $.evolve({ confirmDelete: null }),
    ConfirmedDelete: ($) => {
      const name = $.model.confirmDelete
      if (name === null) return $.model
      return $.run(
        DeleteSecret.make({ params: { project: $.props.project, name } }).pipe(
          Command.match({
            onSuccess: () => SecretsMessage.SucceededDelete({ name }),
            onFailure: (error) => SecretsMessage.Failed({ reason: errorText(error) })
          })
        )
      )
    },
    SucceededDelete: ($, { name }) => $.evolve({ confirmDelete: null, revealed: (r) => without(r, name) }),

    // Errors from a save show inside the editor; anything else in the page banner.
    Failed: ($, { reason }) =>
      $.model.editor !== null
        ? $.evolve({ editor: { ...$.model.editor, error: reason } })
        : $.evolve({ confirmDelete: null, error: reason }),
    DismissedError: ($) => $.evolve({ error: null })
  }
})
