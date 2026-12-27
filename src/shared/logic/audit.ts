import { Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
import type { AuditEntry } from "../domain.ts"
import { ListAudit } from "../queries.ts"

// The audit log with a text filter. Host-neutral.

export const AuditMessage = UiSchema.TaggedEnum({ ChangedFilter: { text: Schema.String } })

export const AuditLogic = Component.define({
  name: "Audit",
  model: Schema.Struct({ filter: Schema.String }),
  message: AuditMessage,
  queries: { audit: { query: ListAudit, args: () => ({}) } }
}).logic({
  init: () => ({ filter: "" }),
  update: { ChangedFilter: ($, { text }) => $.evolve({ filter: text }) }
})

/** The entries matching the filter, across actor, action and secret. */
export const filterAudit = (entries: ReadonlyArray<AuditEntry>, filter: string) => {
  const needle = filter.trim().toLowerCase()
  if (needle === "") return entries
  return entries.filter((e) =>
    [e.actor, e.action, e.project ?? "", e.name ?? ""].some((field) => field.toLowerCase().includes(needle))
  )
}
