import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Head } from "effect/ui"
import { Html } from "effect/ui/html"
import { Input } from "#ui/input"
import { errorText, formatTime } from "#shared/domain"
import { AuditLogic, AuditMessage, filterAudit } from "#shared/logic/audit"
import { Cols, mono, Muted, PageHeader, tableClass, tdClass, thClass } from "../view.ts"

export const AuditPage = Html.component(AuditLogic).make({
  head: () => [Head.title("Audit log")],
  view: (h, model) =>
    h.section.class("flex flex-col gap-5").children(
      PageHeader(h, "Audit log", "The latest 200 reads, writes, logins and token changes."),
      Input(h, {
        props: { value: model.filter },
        onUpdate: ({ value }) => AuditMessage.ChangedFilter({ text: value })
      }).attrs({ type: "search", placeholder: "Filter by actor, action, project or name", "aria-label": "Filter" }),
      AsyncResult.match(h.queries.audit, {
        onInitial: () => Muted(h, "Loading…"),
        onFailure: ({ cause }) => Muted(h, `Couldn't load the audit log: ${errorText(Cause.squash(cause))}`),
        onSuccess: ({ value }) => {
          const entries = filterAudit(value, model.filter)
          return entries.length === 0
            ? Muted(h, "Nothing matches.")
            : h.div.class("overflow-x-auto rounded-lg border").children(
              h.table.class(`${tableClass} min-w-[720px]`).children(
                Cols(h, ["w-36", "w-[32%]", "w-40", ""]),
                h.thead(h.tr(["When", "Who", "Action", "Secret"].map((t) => h.th.class(thClass).children(t)))),
                h.tbody(
                  entries.map((e, i) =>
                    h.tr.key(`${e.at}-${i}`).children(
                      h.td.class(`${tdClass} text-xs text-muted-foreground whitespace-nowrap`).children(formatTime(e.at)),
                      h.td.class(tdClass).attr("title", e.actor).children(e.actor),
                      h.td.class(`${tdClass} ${mono}`).children(e.action),
                      h.td.class(`${tdClass} ${mono}`).children(e.project ? `${e.project}/${e.name ?? "*"}` : "")
                    )
                  )
                )
              )
            )
        }
      })
    )
})
