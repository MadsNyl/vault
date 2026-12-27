import { ActivityIndicator, Alert, Appearance, Modal, Pressable, SafeArea } from "@effect/ui-native/kit"
import * as Native from "@effect/ui-native/Native"
import { Effect, Result, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Router, UiSchema } from "effect/ui"
import * as Clipboard from "expo-clipboard"
import { formatTime } from "../../../src/shared/domain.ts"
import { TokensLogic, TokensMessage } from "../../../src/shared/logic/tokens.ts"
import { CreateAgentToken } from "../../../src/shared/queries.ts"
import { Empty, Field, inputStyle, mono, Notice, palette, type Palette, PrimaryButton, rowStyle, Screen, Section, SecondaryButton } from "../ui.ts"

const NativeMessage = UiSchema.TaggedEnum({
  ChangedScheme: { dark: Schema.Boolean },
  PressedBack: {},
  PressedCopyToken: {},
  CopiedToken: {},
  ClearedNotice: {}
})

const CopyToken = Command.make("vault-native/CopyToken", { args: { token: Schema.String } }, ({ token }) =>
  Effect.promise(() => Clipboard.setStringAsync(token)).pipe(Effect.as(NativeMessage.CopiedToken())))

const ClearNotice = Command.make("vault-native/ClearTokensNotice", { args: {}, mode: "switch" }, () =>
  Effect.as(Effect.sleep("1800 millis"), NativeMessage.ClearedNotice()))

/** A selectable pill, for picking projects and the access level. */
const Chip = <Msg>(h: Native.H<Msg>, c: Palette, label: string, on: boolean, onPress: Msg) =>
  Pressable(h, { onPress, props: { pressedStyle: { opacity: 0.7 } } })
    .style({
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: on ? c.primary : c.border,
      backgroundColor: on ? c.primary : c.card
    })
    .children(h.text.style({ fontSize: 15, color: on ? c.primaryFg : c.fg, fontFamily: mono }).children(label))

export const TokensScreen = Native.component(TokensLogic, {
  message: NativeMessage,
  model: Schema.Struct({ dark: Schema.Boolean, notice: Schema.NullOr(Schema.String) })
}).make({
  init: () => ({ dark: false, notice: null }),
  subscriptions: () => [Appearance.onChange((scheme) => NativeMessage.ChangedScheme({ dark: scheme === "dark" }))],
  update: {
    ChangedScheme: ($, { dark }) => $.evolve({ dark }),
    PressedBack: ($) => $.run(Router.Back.make({}).pipe(Command.asNoop)),
    PressedCopyToken: ($) => ($.model.created === null ? $.model : $.run(CopyToken.make({ token: $.model.created.token }))),
    CopiedToken: ($) => $.evolve({ notice: "Token copied" }).run(ClearNotice.make({})),
    ClearedNotice: ($) => $.evolve({ notice: null }),
    // The shared logic marked the token; confirm natively.
    RequestedRevoke: ($) =>
      $.run(
        Alert.Alert.make({
          title: "Revoke this token?",
          message: "Whatever uses it stops working at once.",
          buttons: [
            { id: "cancel", text: "Cancel", style: "cancel" },
            { id: "revoke", text: "Revoke", style: "destructive" }
          ]
        }).pipe(
          Command.map((pressed) =>
            Result.getOrUndefined(pressed) === "revoke" ? TokensMessage.ConfirmedRevoke() : TokensMessage.CancelledRevoke()
          )
        )
      ),
    SucceededRevoke: ($) => $.evolve({ notice: "Token revoked" }).run(ClearNotice.make({})),
    Failed: ($, { reason }) =>
      $.model.dialogOpen && $.model.created === null ? $.model : $.evolve({ notice: reason }).run(ClearNotice.make({}))
  },
  view: (h, model) => {
    const c = palette(model.dark)
    const draft = model.draft
    return h.view.style({ flex: 1 }).children(
      Screen(
        h,
        c,
        { title: "Tokens", back: { label: "Vault", onPress: NativeMessage.PressedBack() }, action: { label: "Add", onPress: TokensMessage.RequestedCreate() } },
        h.scroll.style({ flex: 1 }).children(
          AsyncResult.match(h.queries.tokens, {
            onInitial: () => h.view.style({ paddingVertical: 40 }).children(ActivityIndicator(h, {})),
            onFailure: () => Empty(h, c, "Couldn't load tokens", "Check your connection and try again."),
            onSuccess: ({ value: tokens }) =>
              tokens.length === 0
                ? Empty(h, c, "No tokens", "Tap Add to create a scoped token for an agent or CI.")
                : h.view.children(
                  Section(
                    h,
                    c,
                    null,
                    ...tokens.map((t, i) =>
                      Pressable(h, { onPress: TokensMessage.RequestedRevoke({ id: t.id }), props: { pressedStyle: { backgroundColor: c.soft } } })
                        .key(t.id)
                        .style({ ...rowStyle(c, i === tokens.length - 1), flexDirection: "column", alignItems: "stretch", gap: 3 })
                        .children(
                          h.text.style({ fontSize: 16, fontWeight: "600", color: c.fg }).children(t.name),
                          h.text.style({ fontSize: 13, color: c.muted, fontFamily: mono }).children(
                            `${t.kind === "session" ? "login" : "agent"} · ${t.projects.join(", ")} · ${t.canWrite ? "read/write" : "read-only"}`
                          ),
                          h.text.style({ fontSize: 12, color: c.muted }).children(
                            `Last used ${formatTime(t.lastUsedAt)} · expires ${formatTime(t.expiresAt)}`
                          )
                        )
                    )
                  ),
                  h.text.style({ fontSize: 13, color: c.muted, textAlign: "center", paddingHorizontal: 32, paddingBottom: 32 }).children(
                    "Tap a token to revoke it."
                  )
                )
          })
        )
      ),
      Notice(h, c, model.notice),
      model.dialogOpen &&
        Modal(h, { onRequestClose: TokensMessage.RequestedCloseDialog(), animationType: "slide", presentationStyle: "pageSheet" }).children(
          SafeArea(h).style({ flex: 1, backgroundColor: c.bg }).children(
            model.created !== null
              ? h.view.style({ padding: 20, gap: 18 }).children(
                h.text.style({ fontSize: 22, fontWeight: "700", color: c.fg }).children("Copy your token now"),
                h.text.style({ fontSize: 15, color: c.muted }).children("It isn't shown again. Use it as SEC_TOKEN."),
                h.text
                  .style({ fontSize: 14, fontFamily: mono, color: c.fg, backgroundColor: c.soft, borderRadius: 10, padding: 14 })
                  .prop("selectable", true)
                  .children(model.created.token),
                PrimaryButton(h, c, "Copy token", NativeMessage.PressedCopyToken()),
                SecondaryButton(h, c, "Done", TokensMessage.RequestedCloseDialog())
              )
              : draft === null
              ? h.view
              : h.scroll.style({ flex: 1 }).children(
                h.view.style({ padding: 20, gap: 18 }).children(
                  h.text.style({ fontSize: 22, fontWeight: "700", color: c.fg }).children("New agent token"),
                  Field(
                    h,
                    c,
                    "Name",
                    h.input
                      .value(draft.name)
                      .placeholder("ci-swiss-alps")
                      .prop("autoCapitalize", "none")
                      .prop("autoCorrect", false)
                      .style(inputStyle(c))
                      .on("input", ({ value }) => TokensMessage.ChangedDraftName({ name: value }))
                  ),
                  Field(
                    h,
                    c,
                    "Projects",
                    h.view.style({ flexDirection: "row", flexWrap: "wrap", gap: 8 }).children(
                      ...(AsyncResult.isSuccess(h.queries.projects) ? h.queries.projects.value : []).map(({ project }) =>
                        Chip(h, c, project, draft.projects.includes(project), TokensMessage.ToggledDraftProject({ project })).key(project)
                      )
                    )
                  ),
                  h.input
                    .value(draft.extra)
                    .placeholder("Other projects, comma-separated, or * for all")
                    .prop("autoCapitalize", "none")
                    .prop("autoCorrect", false)
                    .style(inputStyle(c))
                    .on("input", ({ value }) => TokensMessage.ChangedDraftExtraProjects({ text: value })),
                  Field(
                    h,
                    c,
                    "Access",
                    h.view.style({ flexDirection: "row", gap: 8 }).children(
                      Chip(h, c, "Read-only", !draft.canWrite, draft.canWrite ? TokensMessage.ToggledDraftWrite() : NativeMessage.ClearedNotice()),
                      Chip(h, c, "Read & write", draft.canWrite, draft.canWrite ? NativeMessage.ClearedNotice() : TokensMessage.ToggledDraftWrite())
                    )
                  ),
                  Field(
                    h,
                    c,
                    "Expires after (days)",
                    h.input
                      .value(draft.ttlDays)
                      .placeholder("Never")
                      .prop("keyboardType", "number-pad")
                      .style(inputStyle(c))
                      .on("input", ({ value }) => TokensMessage.ChangedDraftTtl({ text: value }))
                  ),
                  draft.error === null ? h.view : h.text.style({ fontSize: 14, color: c.danger }).children(draft.error),
                  PrimaryButton(h, c, "Create", TokensMessage.RequestedSubmit(), h.isRunning(CreateAgentToken)),
                  SecondaryButton(h, c, "Cancel", TokensMessage.RequestedCloseDialog())
                )
              )
          )
        )
    )
  }
})
