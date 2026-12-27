import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Icon, type IconName } from "./icons.ts"

// Small stateless view helpers shared by the pages.

export const PageHeader = <Msg>(h: Html.H<Msg>, title: string, subtitle: string) =>
  h.div.class("flex flex-col gap-1").children(
    h.h1.class("m-0 text-xl font-semibold tracking-tight").children(title),
    h.p.class("m-0 text-[13px] text-muted-foreground").children(subtitle)
  )

/** Column widths as Tailwind classes; leave one empty to let it take the rest. */
export const Cols = <Msg>(h: Html.H<Msg>, widths: ReadonlyArray<string>) =>
  h.colgroup(widths.map((w, i) => h.col.key(String(i)).class(w)))

export const Muted = <Msg>(h: Html.H<Msg>, text: string) =>
  h.p.class("m-0 py-6 text-center text-[13px] text-muted-foreground").children(text)

// Fixed layout: columns keep the widths from `Cols`, whatever a row's state; long content is cut with an ellipsis.
export const tableClass = "w-full table-fixed border-collapse text-[13px] [&_tbody_tr:last-child_td]:border-b-0"
// Lines between rows and between columns; the outer border comes from the table's wrapper.
export const thClass = "border-b border-r px-3 py-2 text-left text-xs font-medium text-muted-foreground last:border-r-0"
export const tdClass = "overflow-hidden text-ellipsis whitespace-nowrap border-b border-r px-3 py-2 align-middle last:border-r-0"
export const mono = "font-mono text-[12.5px]"
export const labelClass = "flex flex-col gap-1.5 text-[13px] font-medium"

// ---------- loading and empty states ----------

/** A pulsing placeholder bar. Size it with classes (`h-3 w-24`). */
export const Skeleton = <Msg>(h: Html.H<Msg>, className: string) =>
  h.div.attr("aria-hidden", "true").class(`animate-pulse rounded bg-muted ${className}`)

/**
 * The page's own table with placeholder rows: same columns, widths and headers,
 * so nothing moves when the data arrives. `cells` draws one row's cell contents.
 */
export const TableSkeleton = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly minWidth: string
    readonly cols: ReadonlyArray<string>
    readonly headers: ReadonlyArray<string>
    readonly cells: (row: number) => ReadonlyArray<View.Content<Msg>>
    readonly rows?: number
  }
) =>
  h.div.attrs({ role: "status", "aria-label": "Loading" }).class("overflow-x-auto rounded-lg border").children(
    h.table.class(`${tableClass} ${options.minWidth}`).children(
      Cols(h, options.cols),
      h.thead(h.tr(options.headers.map((t) => h.th.class(thClass).children(t)))),
      h.tbody(
        Array.from({ length: options.rows ?? 5 }, (_, row) =>
          h.tr.key(String(row)).children(options.cells(row).map((cell) => h.td.class(tdClass).children(cell))))
      )
    )
  )

/** Varying bar widths so placeholder rows don't look like a grid. */
export const barWidth = (row: number, widths: ReadonlyArray<string>) => widths[row % widths.length]!

/** A centred empty or error state: an icon in a soft circle, a title, a line of text and an optional action. */
export const EmptyState = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly icon: IconName
    readonly title: string
    readonly description: string
    readonly tone?: "default" | "error"
    readonly action?: View.Content<Msg>
  }
) =>
  h.div
    .attr("role", options.tone === "error" ? "alert" : "status")
    .class("flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-14 text-center")
    .children(
      h.div
        .class(
          `grid size-11 place-items-center rounded-full ${options.tone === "error" ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`
        )
        .children(Icon(h, options.icon, "size-5")),
      h.div.class("flex max-w-sm flex-col gap-1").children(
        h.p.class("m-0 text-[14px] font-medium").children(options.title),
        h.p.class("m-0 text-[13px] text-muted-foreground").children(options.description)
      ),
      options.action ?? null
    )
