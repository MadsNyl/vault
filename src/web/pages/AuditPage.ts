import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Head } from "effect/ui"
import { Html } from "effect/ui/html"
import { Input } from "#ui/input"
import { errorText, formatTime } from "#shared/domain"
import { AuditLogic, AuditMessage, filterAudit } from "#shared/logic/audit"
import { barWidth, Cols, EmptyState, mono, PageHeader, Skeleton, TableSkeleton, tableClass, tdClass, thClass } from "../view.ts"

const COLS = ["w-36", "w-[32%]", "w-40", ""]
const HEADERS = ["When", "Who", "Action", "Secret"]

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
        onInitial: () =>
          TableSkeleton(h, {
            minWidth: "min-w-[720px]",
            cols: COLS,
            headers: HEADERS,
            rows: 8,
            cells: (row) => [
              Skeleton(h, "h-3 w-28"),
              Skeleton(h, `h-3.5 ${barWidth(row, ["w-48", "w-36", "w-56", "w-24"])}`),
              Skeleton(h, `h-3.5 ${barWidth(row, ["w-12", "w-20", "w-16"])}`),
              Skeleton(h, `h-3.5 ${barWidth(row, ["w-40", "w-28", "w-52", "w-0"])}`)
            ]
          }),
        onFailure: ({ cause }) =>
          EmptyState(h, { icon: "alert", tone: "error", title: "Couldn't load the audit log", description: errorText(Cause.squash(cause)) }),
        onSuccess: ({ value }) => {
          const entries = filterAudit(value, model.filter)
          return value.length === 0
            ? EmptyState(h, { icon: "audit", title: "Nothing logged yet", description: "Reads, writes, logins and token changes show up here." })
            : entries.length === 0
            ? EmptyState(h, {
              icon: "noMatch",
              title: `Nothing matches "${model.filter.trim()}"`,
              description: "Try part of an email, an action like read or write, or a project name."
            })
            : h.div.class("overflow-x-auto rounded-lg border").children(
              h.table.class(`${tableClass} min-w-[720px]`).children(
                Cols(h, COLS),
                h.thead(h.tr(HEADERS.map((t) => h.th.class(thClass).children(t)))),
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
