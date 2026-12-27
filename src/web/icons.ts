// Icons from Hugeicons' free set (https://hugeicons.com, MIT). Each icon is plain
// `[tag, attrs]` data with React-style attribute names; `Icon` draws it as SVG.
import {
  Add01Icon,
  Alert02Icon,
  Copy01Icon,
  Delete02Icon,
  Folder01Icon,
  FolderAddIcon,
  GoogleIcon,
  Key01Icon,
  Logout03Icon,
  PencilEdit02Icon,
  SearchRemoveIcon,
  SquareLock02Icon,
  Ticket01Icon,
  WorkHistoryIcon
} from "@hugeicons/core-free-icons"
import type { Html } from "effect/ui/html"

type IconData = ReadonlyArray<readonly [string, Readonly<Record<string, string | number>>]>

export const icons = {
  logo: SquareLock02Icon,
  folder: Folder01Icon,
  folderAdd: FolderAddIcon,
  key: Key01Icon,
  token: Ticket01Icon,
  audit: WorkHistoryIcon,
  noMatch: SearchRemoveIcon,
  alert: Alert02Icon,
  logout: Logout03Icon,
  copy: Copy01Icon,
  edit: PencilEdit02Icon,
  delete: Delete02Icon,
  add: Add01Icon,
  google: GoogleIcon
} satisfies Record<string, IconData>

export type IconName = keyof typeof icons

// `strokeWidth` → `stroke-width`; React's `key` isn't an attribute.
const toAttrs = (attrs: Readonly<Record<string, string | number>>) => {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(attrs)) {
    if (k !== "key") out[k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)] = String(v)
  }
  return out
}

/** A 24px-grid icon in currentColor, sized by its class (default size-4), hidden from screen readers. */
export const Icon = <Msg>(h: Html.H<Msg>, name: IconName, className = "size-4") =>
  h.el("svg")
    .attrs({ viewBox: "0 0 24 24", fill: "none", "aria-hidden": "true", class: `shrink-0 ${className}` })
    .children((icons[name] as IconData).map(([tag, attrs]) => h.el(tag).attrs(toAttrs(attrs))))

/** The app mark, as in public/favicon.svg: the padlock on a rounded square in the inverse colours. */
export const Logo = <Msg>(h: Html.H<Msg>, size: "sm" | "lg" = "sm") =>
  h.span
    .attr("aria-hidden", "true")
    .class(
      size === "sm"
        ? "grid size-7 shrink-0 place-items-center rounded-[7px] bg-foreground text-background"
        : "grid size-12 shrink-0 place-items-center rounded-xl bg-foreground text-background"
    )
    .children(Icon(h, "logo", size === "sm" ? "size-[18px]" : "size-7"))
