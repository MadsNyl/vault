import type { Html } from "effect/ui/html"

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
