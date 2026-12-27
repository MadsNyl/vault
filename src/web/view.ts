import type { Html } from "effect/ui/html"
import { Button } from "#ui/button"

// Small stateless view helpers shared by the pages.

export const PageHeader = <Msg>(h: Html.H<Msg>, title: string, subtitle: string) =>
  h.div.class("flex flex-col gap-1").children(
    h.h1.class("m-0 text-xl font-semibold tracking-tight").children(title),
    h.p.class("m-0 text-[13px] text-muted-foreground").children(subtitle)
  )

/** A dismissible error line. */
export const ErrorBanner = <Msg>(h: Html.H<Msg>, error: string | null, onDismiss: Msg) =>
  error === null
    ? null
    : h.div
      .attr("role", "alert")
      .class(
        "flex items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
      )
      .children(h.span(error), Button(h, { variant: "ghost", size: "sm", onPress: onDismiss }).children("Dismiss"))

export const Muted = <Msg>(h: Html.H<Msg>, text: string) =>
  h.p.class("m-0 py-6 text-center text-[13px] text-muted-foreground").children(text)

export const tableClass = "w-full border-collapse text-[13px]"
export const thClass = "border-b px-3 py-2 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase"
export const tdClass = "border-b px-3 py-2 align-middle"
export const mono = "font-mono text-[12.5px]"
export const labelClass = "flex flex-col gap-1.5 text-[13px] font-medium"
