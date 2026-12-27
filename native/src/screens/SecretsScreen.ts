import { ActivityIndicator, Alert, Appearance, Modal, Pressable, SafeArea } from "@effect/ui-native/kit"
import * as Native from "@effect/ui-native/Native"
import { Effect, Result, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Router, UiSchema } from "effect/ui"
import * as Clipboard from "expo-clipboard"
import { formatTime } from "../../../src/shared/domain.ts"
import { revealCommand, SecretsLogic, SecretsMessage } from "../../../src/shared/logic/secrets.ts"
import { SetSecret } from "../../../src/shared/queries.ts"
import { Empty, Field, inputStyle, mono, Notice, palette, PrimaryButton, rowStyle, Screen, Section, SecondaryButton } from "../ui.ts"

// iPhone-only messages on top of the shared secrets logic.
const NativeMessage = UiSchema.TaggedEnum({
  TappedValue: { name: Schema.String },
  LongPressedRow: { name: Schema.String },
  Copied: { name: Schema.String },
  ClearedNotice: {},
  PressedBack: {},
  ChangedScheme: { dark: Schema.Boolean }
})

const Copy = Command.make("vault-native/Copy", { args: { name: Schema.String, value: Schema.String } }, ({ name, value }) =>
  Effect.promise(() => Clipboard.setStringAsync(value)).pipe(Effect.as(NativeMessage.Copied({ name }))))

const ClearNotice = Command.make("vault-native/ClearNotice", { args: {}, mode: "switch" }, () =>
  Effect.as(Effect.sleep("1800 millis"), NativeMessage.ClearedNotice()))

export const SecretsScreen = Native.component(SecretsLogic, {
  message: NativeMessage,
  // Shared logic takes no extra props, so the screen follows the colour scheme itself.
  model: Schema.Struct({ shown: Schema.NullOr(Schema.String), notice: Schema.NullOr(Schema.String), dark: Schema.Boolean })
}).make({
  init: () => ({ shown: null, notice: null, dark: false }),
  subscriptions: () => [Appearance.onChange((scheme) => NativeMessage.ChangedScheme({ dark: scheme === "dark" }))],
  update: {
    // Tap: show and copy. Tap again: hide. A value read once isn't fetched (or logged) again.
    TappedValue: ($, { name }) => {
      if ($.model.shown === name) return $.evolve({ shown: null })
      const value = $.model.revealed[name]
      return value !== undefined
        ? $.evolve({ shown: name }).run(Copy.make({ name, value }))
        : $.evolve({ shown: name }).run(revealCommand($.props.project, name))
    },
    // Runs after the shared logic stored the value.
    SucceededReveal: ($, { name, value }) => ($.model.shown === name ? $.run(Copy.make({ name, value })) : $.model),
    Copied: ($, { name }) => $.evolve({ notice: `Copied ${name}` }).run(ClearNotice.make({})),
    ClearedNotice: ($) => $.evolve({ notice: null }),
    LongPressedRow: ($, { name }) =>
      $.run(
        Alert.Alert.make({
          title: name,
          buttons: [
            { id: "edit", text: "Edit value" },
            { id: "delete", text: "Delete", style: "destructive" },
            { id: "cancel", text: "Cancel", style: "cancel" }
          ]
        }).pipe(
          Command.map((pressed) => {
            const choice = Result.getOrUndefined(pressed)
            return choice === "edit"
              ? SecretsMessage.RequestedEdit({ name })
              : choice === "delete"
              ? SecretsMessage.RequestedDelete({ name })
              : NativeMessage.ClearedNotice()
          })
        )
      ),
    // The shared logic marked the secret for deletion; confirm natively.
    RequestedDelete: ($, { name }) =>
      $.run(
        Alert.Alert.make({
          title: `Delete ${name}?`,
          message: `It is removed from ${$.props.project} for good.`,
          buttons: [
            { id: "cancel", text: "Cancel", style: "cancel" },
            { id: "delete", text: "Delete", style: "destructive" }
          ]
        }).pipe(
          Command.map((pressed) =>
            Result.getOrUndefined(pressed) === "delete" ? SecretsMessage.ConfirmedDelete() : SecretsMessage.CancelledDelete()
          )
        )
      ),
    SucceededSave: ($, { name }) => $.evolve({ notice: `Saved ${name}` }).run(ClearNotice.make({})),
    SucceededDelete: ($, { name }) => $.evolve({ notice: `Deleted ${name}`, shown: null }).run(ClearNotice.make({})),
    Failed: ($, { reason }) => ($.model.editorOpen ? $.model : $.evolve({ notice: reason, shown: null }).run(ClearNotice.make({}))),
    PressedBack: ($) => $.run(Router.Back.make({}).pipe(Command.asNoop)),
    ChangedScheme: ($, { dark }) => $.evolve({ dark })
  },
  view: (h, model) => {
    const c = palette(model.dark)
    const project = h.props.project
    return h.view.style({ flex: 1 }).children(
      Screen(
        h,
        c,
        {
          title: project,
          back: { label: "Vault", onPress: NativeMessage.PressedBack() },
          action: { label: "Add", onPress: SecretsMessage.RequestedNew() }
        },
        h.scroll.style({ flex: 1 }).children(
          AsyncResult.match(h.queries.secrets, {
            onInitial: () => h.view.style({ paddingVertical: 40 }).children(ActivityIndicator(h, {})),
            onFailure: () => Empty(h, c, "Couldn't load secrets", "Check your connection and try again."),
            onSuccess: ({ value: secrets }) =>
              secrets.length === 0
                ? Empty(h, c, `No secrets in ${project} yet`, "Tap Add to create the first one.")
                : h.view.children(
                  Section(
                    h,
                    c,
                    null,
                    ...secrets.map((s, i) => {
                      const shown = model.shown === s.name
                      const value = model.revealed[s.name]
                      return Pressable(h, {
                        onPress: NativeMessage.TappedValue({ name: s.name }),
                        onLongPress: NativeMessage.LongPressedRow({ name: s.name }),
                        props: { pressedStyle: { backgroundColor: c.soft } }
                      })
                        .key(s.name)
                        .style({ ...rowStyle(c, i === secrets.length - 1), flexDirection: "column", alignItems: "stretch", gap: 4 })
                        .children(
                          h.text.style({ fontSize: 15, fontWeight: "600", fontFamily: mono, color: c.fg }).children(s.name),
                          h.text
                            .style({ fontSize: 14, fontFamily: mono, color: shown && value !== undefined ? c.fg : c.muted })
                            .prop("numberOfLines", shown ? 6 : 1)
                            .children(shown ? (value ?? "loading…") : "••••••••••••"),
                          h.text.style({ fontSize: 12, color: c.muted }).children(`${formatTime(s.updatedAt)} · ${s.updatedBy}`)
                        )
                    })
                  ),
                  h.text.style({ fontSize: 13, color: c.muted, textAlign: "center", paddingHorizontal: 32, paddingBottom: 32 }).children(
                    "Tap a value to reveal and copy it. Long-press for edit and delete."
                  )
                )
          })
        )
      ),
      Notice(h, c, model.notice),
      model.editorOpen && model.editor !== null &&
        Modal(h, { onRequestClose: SecretsMessage.RequestedCloseEditor(), animationType: "slide", presentationStyle: "pageSheet" }).children(
          SafeArea(h).style({ flex: 1, backgroundColor: c.bg }).children(
            h.view.style({ padding: 20, gap: 18 }).children(
              h.text.style({ fontSize: 22, fontWeight: "700", color: c.fg }).children(
                model.editor.mode === "new" ? "New secret" : `Edit ${model.editor.name}`
              ),
              model.editor.mode === "new"
                ? Field(
                  h,
                  c,
                  "Name",
                  h.input
                    .value(model.editor.name)
                    .placeholder("API_TOKEN")
                    .prop("autoCapitalize", "characters")
                    .prop("autoCorrect", false)
                    .prop("autoFocus", true)
                    .style({ ...inputStyle(c), fontFamily: mono })
                    .on("input", ({ value }) => SecretsMessage.ChangedDraftName({ name: value }))
                )
                : h.view,
              Field(
                h,
                c,
                "Value",
                h.input
                  .value(model.editor.value)
                  .prop("multiline", true)
                  .prop("autoCapitalize", "none")
                  .prop("autoCorrect", false)
                  .prop("autoFocus", model.editor.mode === "edit")
                  .style({ ...inputStyle(c), fontFamily: mono, minHeight: 110, textAlignVertical: "top" })
                  .on("input", ({ value }) => SecretsMessage.ChangedDraftValue({ value }))
              ),
              model.editor.error === null
                ? h.view
                : h.text.style({ fontSize: 14, color: c.danger }).children(model.editor.error),
              PrimaryButton(h, c, "Save", SecretsMessage.RequestedSave(), h.isRunning(SetSecret)),
              SecondaryButton(h, c, "Cancel", SecretsMessage.RequestedCloseEditor())
            )
          )
        )
    )
  }
})
