import { Pressable, SafeArea } from "@effect/ui-native/kit"
import * as Native from "@effect/ui-native/Native"

// Colours mirror the web app's zinc theme, light and dark.
export const palette = (dark: boolean) =>
  dark
    ? {
      bg: "#09090b",
      card: "#18181b",
      fg: "#fafafa",
      muted: "#a1a1aa",
      border: "#27272a",
      primary: "#fafafa",
      primaryFg: "#18181b",
      soft: "#27272a",
      danger: "#f87171"
    }
    : {
      bg: "#ffffff",
      card: "#ffffff",
      fg: "#09090b",
      muted: "#71717a",
      border: "#e4e4e7",
      primary: "#18181b",
      primaryFg: "#fafafa",
      soft: "#f4f4f5",
      danger: "#dc2626"
    }
export type Palette = ReturnType<typeof palette>

export const mono = "Menlo"

/** A full-height screen inside the safe area, with a large title and an optional trailing action. */
export const Screen = <Msg>(
  h: Native.H<Msg>,
  c: Palette,
  options: {
    readonly title: string
    readonly back?: { readonly label: string; readonly onPress: Msg } | undefined
    readonly action?: { readonly label: string; readonly onPress: Msg } | undefined
  },
  ...children: ReadonlyArray<Native.NoTextInput<Msg, any>>
) =>
  SafeArea(h).style({ flex: 1, backgroundColor: c.bg }).children(
    h.view.style({ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, height: 44 }).children(
      options.back
        ? TextButton(h, c, options.back.label, options.back.onPress, { prefix: "‹ " })
        : h.view,
      options.action ? TextButton(h, c, options.action.label, options.action.onPress) : h.view
    ),
    h.text
      .style({ fontSize: 30, fontWeight: "700", color: c.fg, paddingHorizontal: 20, paddingBottom: 12, letterSpacing: -0.5 })
      .children(options.title),
    ...children
  )

export const TextButton = <Msg>(
  h: Native.H<Msg>,
  c: Palette,
  label: string,
  onPress: Msg,
  options: { readonly prefix?: string; readonly danger?: boolean } = {}
) =>
  Pressable(h, { onPress, props: { pressedStyle: { opacity: 0.5 }, hitSlop: 10 } }).children(
    h.text.style({ fontSize: 17, color: options.danger ? c.danger : c.fg, fontWeight: "500" }).children(
      `${options.prefix ?? ""}${label}`
    )
  )

export const PrimaryButton = <Msg>(h: Native.H<Msg>, c: Palette, label: string, onPress: Msg, busy = false) =>
  Pressable(h, { onPress, props: { pressedStyle: { opacity: 0.8 }, disabled: busy } })
    .style({ backgroundColor: c.primary, borderRadius: 12, paddingVertical: 14, alignItems: "center", opacity: busy ? 0.6 : 1 })
    .children(h.text.style({ color: c.primaryFg, fontSize: 17, fontWeight: "600" }).children(busy ? `${label}…` : label))

export const SecondaryButton = <Msg>(h: Native.H<Msg>, c: Palette, label: string, onPress: Msg, danger = false) =>
  Pressable(h, { onPress, props: { pressedStyle: { opacity: 0.7 } } })
    .style({ backgroundColor: c.soft, borderRadius: 12, paddingVertical: 14, alignItems: "center" })
    .children(h.text.style({ color: danger ? c.danger : c.fg, fontSize: 17, fontWeight: "600" }).children(label))

/** A grouped list section, iOS settings style. */
export const Section = <Msg>(h: Native.H<Msg>, c: Palette, title: string | null, ...rows: ReadonlyArray<Native.NoTextInput<Msg, any>>) =>
  h.view.style({ marginHorizontal: 16, marginBottom: 24 }).children(
    title === null
      ? h.view
      : h.text.style({ fontSize: 13, color: c.muted, marginLeft: 16, marginBottom: 6 }).children(title),
    h.view.style({ backgroundColor: c.card, borderRadius: 12, borderWidth: 1, borderColor: c.border, overflow: "hidden" }).children(
      ...rows
    )
  )

export const rowStyle = (c: Palette, last: boolean): Native.ViewStyle => ({
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  paddingHorizontal: 16,
  paddingVertical: 13,
  borderBottomWidth: last ? 0 : 1,
  borderBottomColor: c.border
})

export const Field = <Msg>(
  h: Native.H<Msg>,
  c: Palette,
  label: string,
  input: Native.NoTextInput<Msg, any>
) =>
  h.view.style({ gap: 6 }).children(
    h.text.style({ fontSize: 13, color: c.muted }).children(label),
    input
  )

export const inputStyle = (c: Palette): Native.TextStyle => ({
  borderWidth: 1,
  borderColor: c.border,
  borderRadius: 10,
  paddingHorizontal: 12,
  paddingVertical: 11,
  fontSize: 16,
  color: c.fg,
  backgroundColor: c.card
})

export const Empty = <Msg>(h: Native.H<Msg>, c: Palette, title: string, text: string) =>
  h.view.style({ alignItems: "center", paddingVertical: 48, paddingHorizontal: 32, gap: 6 }).children(
    h.text.style({ fontSize: 17, fontWeight: "600", color: c.fg }).children(title),
    h.text.style({ fontSize: 15, color: c.muted, textAlign: "center" }).children(text)
  )

/** A short-lived message pinned above the bottom edge (the native stand-in for the web toasts). */
export const Notice = <Msg>(h: Native.H<Msg>, c: Palette, text: string | null) =>
  text === null
    ? h.view
    : h.view.style({ position: "absolute", left: 24, right: 24, bottom: 40, alignItems: "center" }).children(
      h.view.style({ backgroundColor: c.primary, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 }).children(
        h.text.style({ color: c.primaryFg, fontSize: 15, fontWeight: "500" }).children(text)
      )
    )
