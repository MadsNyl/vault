import { Cause, Effect, Exit, Schema } from "effect"
import { notify, ToastProvider } from "../toast.ts"
import { AsyncResult } from "effect/reactivity"
import { Command, Component, Head, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { AlertDialog, Dialog, Tooltip } from "effect/ui/kit"
import {
  AlertDialogBackdrop,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogViewport
} from "#ui/alert-dialog"
import { Button } from "#ui/button"
import { DialogBackdrop, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle, DialogViewport } from "#ui/dialog"
import { Input, inputVariants } from "#ui/input"
import { errorText, formatTime } from "#shared/domain"
import { AuditTag, DeleteSecret, SetSecret, VaultClient } from "#shared/queries"
import { SecretsLogic, SecretsMessage } from "#shared/logic/secrets"
import { TooltipArrow, TooltipPopup, TooltipPositioner, type TooltipParts } from "#ui/tooltip"
import { Icon } from "../icons.ts"
import { barWidth, Cols, EmptyState, labelClass, mono, PageHeader, Skeleton, TableSkeleton, tableClass, tdClass, thClass } from "../view.ts"

// Web-only: the clipboard and tooltips live in the browser host.
const WebMessage = UiSchema.TaggedEnum({
  // Click on a value: show it and copy it; click again to hide it.
  ClickedValue: { name: Schema.String },
  Copied: { name: Schema.String },
  RevealedValue: { name: Schema.String, value: Schema.String, copied: Schema.Boolean },
  FailedReveal: { reason: Schema.String },
  OpenedTip: { id: Schema.String },
  ClosedTip: { id: Schema.String }
})

/** Copies a value already in the page. `writeText` runs inside the click listener, while it has user activation. */
const CopyValue = Command.make(
  "vault/CopyValue",
  { args: { name: Schema.String, value: Schema.String } },
  ({ name, value }) =>
    Effect.tryPromise(() => navigator.clipboard.writeText(value)).pipe(
      Effect.match({
        onSuccess: () => WebMessage.Copied({ name }),
        onFailure: () => WebMessage.FailedReveal({ reason: "Couldn't write to the clipboard" })
      })
    )
)

/**
 * Reads a value and copies it in one click. The clipboard write starts at once, inside
 * the click (Safari requires that), with a promise the browser fills in when the value arrives.
 */
class RevealAndCopy extends Command.Service<RevealAndCopy>()("vault/RevealAndCopy", {
  args: { project: Schema.String, name: Schema.String },
  success: WebMessage,
  invalidates: () => [AuditTag]
}) {
  static readonly layer = this.toLayer(Effect.gen(function*() {
    const client = yield* VaultClient
    return ({ project, name }) =>
      Effect.suspend(() => {
        const read = Effect.runPromiseExit(client.vault.reveal({ params: { project, name } }))
        const blob = read.then((exit) =>
          Exit.isSuccess(exit) ? new Blob([exit.value.value], { type: "text/plain" }) : Promise.reject(new Error("read failed"))
        )
        const copied = navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]).then(() => true, () => false)
        return Effect.gen(function*() {
          const exit = yield* Effect.promise(() => read)
          if (Exit.isFailure(exit)) return WebMessage.FailedReveal({ reason: errorText(Cause.squash(exit.cause)) })
          return WebMessage.RevealedValue({ name, value: exit.value.value, copied: yield* Effect.promise(() => copied) })
        })
      })
  }))
}

const COLS = ["w-[30%]", "", "w-48", "w-24"]
const HEADERS = ["Name", "Value", "Updated", ""]

/** Wraps a trigger with a tooltip whose open state lives in the page Model under `id`. */
const Tip = (
  h: Html.H<typeof WebMessage.Type | typeof SecretsMessage.Type>,
  options: {
    readonly id: string
    readonly open: boolean
    readonly label: string
    readonly trigger: (tooltip: TooltipParts) => View.Content<typeof WebMessage.Type | typeof SecretsMessage.Type>
  }
) =>
  Tooltip(h, {
    props: { open: options.open, sideOffset: 6 },
    onEmit: {
      RequestedOpen: () => WebMessage.OpenedTip({ id: options.id }),
      RequestedClose: () => WebMessage.ClosedTip({ id: options.id })
    },
    view: (tooltip) =>
      h.span.class("inline-flex max-w-full").children(
        options.trigger(tooltip),
        TooltipPositioner(h, tooltip).children(TooltipPopup(h, tooltip).children(TooltipArrow(h, tooltip), options.label))
      )
  })

export const SecretsPage = Html.component(SecretsLogic, {
  message: WebMessage,
  model: Schema.Struct({
    /** The value on display; the others stay masked even once fetched. */
    shown: Schema.NullOr(Schema.String),
    tip: Schema.NullOr(Schema.String)
  })
}).make({
  init: () => ({ shown: null, tip: null }),
  update: {
    ClickedValue: ($, { name }) => {
      if ($.model.shown === name) return $.evolve({ shown: null })
      const value = $.model.revealed[name]
      return value !== undefined
        ? $.evolve({ shown: name }).run(CopyValue.make({ name, value }))
        : $.evolve({ shown: name }).run(RevealAndCopy.make({ project: $.props.project, name }))
    },
    RevealedValue: ($, { name, value, copied }) =>
      $.evolve({ revealed: (r) => ({ ...r, [name]: value }) }).send(
        ToastProvider,
        copied
          ? notify(`copy-${name}`, "success", `Copied ${name}`)
          : notify(`copy-${name}`, "info", `Showing ${name}`, "Couldn't copy it to the clipboard.")
      ),
    FailedReveal: ($, { reason }) =>
      $.evolve({ shown: null }).send(ToastProvider, notify("reveal-error", "error", "Couldn't reveal the value", reason)),
    OpenedTip: ($, { id }) => $.evolve({ tip: id }),
    ClosedTip: ($, { id }) => ($.model.tip === id ? $.evolve({ tip: null }) : $.model),
    Copied: ($, { name }) => $.send(ToastProvider, notify(`copy-${name}`, "success", `Copied ${name}`)),
    // These run after the shared logic's handlers for the same messages.
    SucceededSave: ($, { name }) =>
      $.send(ToastProvider, notify(`save-${name}`, "success", `Saved ${name}`, `in ${$.props.project}`)),
    SucceededDelete: ($, { name }) =>
      $.send(ToastProvider, notify(`delete-${name}`, "success", `Deleted ${name}`, `from ${$.props.project}`)),
    // An editor error already shows inside the open dialog.
    Failed: ($, { reason }) =>
      $.model.editor !== null ? $.model : $.send(ToastProvider, notify("secrets-error", "error", "That didn't work", reason))
  },
  head: ({ props }) => [Head.title(props.project)],
  view: (h, model) => {
    const project = h.props.project
    return h.section.class("flex flex-col gap-5").children(
      h.div.class("flex items-end justify-between gap-4").children(
        PageHeader(h, project, "Click a value to reveal and copy it. Every first look at a value is logged."),
        Button(h, { onPress: SecretsMessage.RequestedNew() }).children(Icon(h, "add"), "New secret")
      ),
      AsyncResult.match(h.queries.secrets, {
        onInitial: () =>
          TableSkeleton(h, {
            minWidth: "min-w-[720px]",
            cols: COLS,
            headers: HEADERS,
            cells: (row) => [
              Skeleton(h, `h-3.5 ${barWidth(row, ["w-40", "w-28", "w-48", "w-32", "w-36"])}`),
              Skeleton(h, "h-3.5 w-20"),
              h.div.class("flex flex-col gap-1.5").children(Skeleton(h, "h-3 w-28"), Skeleton(h, "h-3 w-36")),
              h.div.class("flex justify-end gap-1").children(Skeleton(h, "size-7"), Skeleton(h, "size-7"))
            ]
          }),
        onFailure: ({ cause }) =>
          EmptyState(h, {
            icon: "alert",
            tone: "error",
            title: "Couldn't load secrets",
            description: errorText(Cause.squash(cause))
          }),
        onSuccess: ({ value: secrets }) =>
          secrets.length === 0
            ? EmptyState(h, {
              icon: "key",
              title: `No secrets in ${project} yet`,
              description: "Add the first one. Agents and deploys read it with sec get or sec run.",
              action: Button(h, { variant: "outline", onPress: SecretsMessage.RequestedNew() }).children(Icon(h, "add"), "New secret")
            })
            : h.div.class("overflow-x-auto rounded-lg border").children(
              h.table.class(`${tableClass} min-w-[720px]`).children(
                Cols(h, COLS),
                h.thead(h.tr(HEADERS.map((t) => h.th.class(thClass).children(t)))),
                h.tbody(
                  secrets.map((s) => {
                    const value = model.revealed[s.name]
                    return h.tr.key(s.name).children(
                      h.td.class(`${tdClass} ${mono} font-medium`).attr("title", s.name).children(s.name),
                      h.td.class(`${tdClass} ${mono}`).children(
                        Tip(h, {
                          id: `value:${s.name}`,
                          open: model.tip === `value:${s.name}`,
                          label: model.shown === s.name ? "Click to hide" : "Click to reveal and copy",
                          trigger: (tooltip) =>
                            tooltip.trigger(h.button)
                              .attrs({ type: "button", "aria-label": `${model.shown === s.name ? "Hide" : "Reveal and copy"} ${s.name}` })
                              .class("group block max-w-full cursor-pointer truncate rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40")
                              .on("click", WebMessage.ClickedValue({ name: s.name }))
                              .children(
                                model.shown === s.name
                                  ? value !== undefined
                                    ? h.code.children(value)
                                    : h.span.class("text-muted-foreground").children("loading…")
                                  : [
                                    h.span.key("dots").class("tracking-widest text-muted-foreground group-hover:hidden group-focus-visible:hidden").children("••••••••••••"),
                                    // A stand-in, not the value: nothing is fetched until the click.
                                    h.span.key("blur").class("hidden select-none blur-[5px] group-hover:inline group-focus-visible:inline").attr("aria-hidden", "true").children("k3Xq9vR2mT7wL8pZ4nB6")
                                  ]
                              )
                        })
                      ),
                      h.td.class(`${tdClass} text-xs text-muted-foreground whitespace-nowrap`).children(
                        formatTime(s.updatedAt),
                        h.br,
                        s.updatedBy
                      ),
                      h.td.class(`${tdClass} whitespace-nowrap text-right`).children(
                        h.div.class("inline-flex gap-1").children(
                          Tip(h, {
                            id: `edit:${s.name}`,
                            open: model.tip === `edit:${s.name}`,
                            label: "Edit",
                            trigger: (tooltip) =>
                              Button(h, { element: tooltip.trigger(h.button), variant: "ghost", size: "icon-sm", onPress: SecretsMessage.RequestedEdit({ name: s.name }) })
                                .attr("aria-label", `Edit ${s.name}`)
                                .children(Icon(h, "edit"))
                          }),
                          Tip(h, {
                            id: `delete:${s.name}`,
                            open: model.tip === `delete:${s.name}`,
                            label: "Delete",
                            trigger: (tooltip) =>
                              Button(h, {
                                element: tooltip.trigger(h.button),
                                variant: "ghost",
                                size: "icon-sm",
                                class: "text-destructive hover:text-destructive",
                                onPress: SecretsMessage.RequestedDelete({ name: s.name })
                              })
                                .attr("aria-label", `Delete ${s.name}`)
                                .children(Icon(h, "delete"))
                          })
                        )
                      )
                    )
                  })
                )
              )
            )
      }),

      // ---------- add / edit dialog ----------
      Dialog(h, {
        props: { open: model.editor !== null },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => SecretsMessage.RequestedCloseEditor(),
          Settled: () => undefined
        },
        view: (dialog) =>
          h.div.children(dialog.portal(h.div)?.children(
            DialogBackdrop(h, dialog),
            DialogViewport(h, dialog).children(
              DialogPopup(h, dialog).children(
                model.editor &&
                  h.form.class("flex flex-col gap-4").on("submit", SecretsMessage.RequestedSave()).children(
                    DialogHeader(h).children(
                      DialogTitle(h, dialog).children(model.editor.mode === "new" ? "New secret" : `Edit ${model.editor.name}`),
                      DialogDescription(h, dialog).children(
                        model.editor.mode === "new"
                          ? `Adds a secret to ${project}. Saving an existing name replaces its value.`
                          : "Enter the new value. The old one is replaced when you save."
                      )
                    ),
                    model.editor.mode === "new" &&
                      h.label.class(labelClass).children(
                        "Name",
                        Input(h, {
                          element: dialog.initialFocus(h.input),
                          props: { value: model.editor.name },
                          onUpdate: ({ value }) => SecretsMessage.ChangedDraftName({ name: value })
                        }).attrs({ name: "name", placeholder: "API_TOKEN", autocomplete: "off", spellcheck: "false" }).class(mono)
                      ),
                    h.label.class(labelClass).children(
                      "Value",
                      h.textarea
                        .class(inputVariants({ class: `h-28 py-2 ${mono}` }))
                        .attrs({ name: "value", autocomplete: "off", spellcheck: "false" })
                        .value(model.editor.value)
                        .on("input", ({ value }) => SecretsMessage.ChangedDraftValue({ value }))
                    ),
                    model.editor.error !== null &&
                      h.p.attr("role", "alert").class("m-0 text-[13px] text-destructive").children(model.editor.error),
                    DialogFooter(h).children(
                      Button(h, { element: dialog.close(h.button), variant: "outline" }).children("Cancel"),
                      Button(h, { loading: h.isRunning(SetSecret), props: { type: "submit" } }).children("Save")
                    )
                  )
              )
            )
          ))
      }),

      // ---------- delete confirmation ----------
      AlertDialog(h, {
        props: { open: model.confirmDelete !== null },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => SecretsMessage.CancelledDelete(),
          Settled: () => undefined
        },
        view: (alert) =>
          h.div.children(alert.portal(h.div)?.children(
            AlertDialogBackdrop(h, alert),
            AlertDialogViewport(h, alert).children(
              AlertDialogPopup(h, alert).children(
                AlertDialogHeader(h).children(
                  AlertDialogTitle(h, alert).children(`Delete ${model.confirmDelete ?? ""}?`),
                  AlertDialogDescription(h, alert).children(
                    `It is removed from ${project} for good. Anything still reading it will fail.`
                  )
                ),
                AlertDialogFooter(h).children(
                  Button(h, { element: alert.close(h.button), variant: "outline" }).children("Cancel"),
                  Button(h, {
                    variant: "destructive",
                    loading: h.isRunning(DeleteSecret),
                    onPress: SecretsMessage.ConfirmedDelete()
                  }).children("Delete")
                )
              )
            )
          ))
      })
    )
  }
}).pipe(Component.provide(RevealAndCopy.layer))
