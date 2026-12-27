import { Cause, Effect, Schema } from "effect"
import { notify, ToastProvider } from "../toast.ts"
import { AsyncResult } from "effect/reactivity"
import { Command, Head, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { AlertDialog, Dialog } from "effect/ui/kit"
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
import { SetSecret, DeleteSecret } from "#shared/queries"
import { revealCommand, SecretsLogic, SecretsMessage } from "#shared/logic/secrets"
import { Icon, type IconName } from "../icons.ts"
import { barWidth, Cols, EmptyState, labelClass, mono, PageHeader, Skeleton, TableSkeleton, tableClass, tdClass, thClass } from "../view.ts"

// Web-only: copying needs the browser clipboard, so the host adds it.
const WebMessage = UiSchema.TaggedEnum({
  PressedCopy: { name: Schema.String },
  Copied: { name: Schema.String },
  // Pointer over or focus on a masked value shows it; leaving hides it again.
  EnteredValue: { name: Schema.String },
  LeftValue: { name: Schema.String }
})

const CopyValue = Command.make(
  "vault/CopyValue",
  { args: { name: Schema.String, value: Schema.String } },
  // `writeText` runs inside the click listener, while it still has user activation.
  ({ name, value }) =>
    Effect.tryPromise(() => navigator.clipboard.writeText(value)).pipe(
      Effect.match({
        onSuccess: () => WebMessage.Copied({ name }),
        onFailure: () => SecretsMessage.Failed({ reason: "Couldn't write to the clipboard" })
      })
    )
)

const COLS = ["w-[30%]", "", "w-48", "w-32"]
const HEADERS = ["Name", "Value", "Updated", ""]

/** A ghost icon button with a tooltip and an accessible name. */
const IconButton = <Msg>(h: Html.H<Msg>, icon: IconName, label: string, onPress: Msg, danger = false) =>
  Button(h, { variant: "ghost", size: "icon-sm", class: danger ? "text-destructive hover:text-destructive" : "", onPress })
    .attrs({ "aria-label": label, title: label })
    .children(Icon(h, icon))

export const SecretsPage = Html.component(SecretsLogic, {
  message: WebMessage,
  model: Schema.Struct({ shown: Schema.NullOr(Schema.String) })
}).make({
  init: () => ({ shown: null }),
  update: {
    EnteredValue: ($, { name }) =>
      $.model.revealed[name] !== undefined
        ? $.evolve({ shown: name })
        : $.evolve({ shown: name }).run(revealCommand($.props.project, name)),
    LeftValue: ($, { name }) => ($.model.shown === name ? $.evolve({ shown: null }) : $.model),
    PressedCopy: ($, { name }) => {
      const value = $.model.revealed[name]
      return value === undefined ? $.model : $.run(CopyValue.make({ name, value }))
    },
    Copied: ($, { name }) => $.send(ToastProvider, notify(`copy-${name}`, "info", `Copied ${name}`)),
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
        PageHeader(h, project, "Hover over a value to show it. The first look at each value is logged."),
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
              h.div.class("flex justify-end gap-1").children(Skeleton(h, "size-7"), Skeleton(h, "size-7"), Skeleton(h, "size-7"))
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
                      h.td.class(`${tdClass} ${mono} max-w-[28rem]`).children(
                        h.div
                          .attrs({ tabindex: "0", "aria-label": `Value of ${s.name}, hover or focus to show` })
                          .class("cursor-default truncate rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40")
                          .on("pointerenter", WebMessage.EnteredValue({ name: s.name }))
                          .on("focus", WebMessage.EnteredValue({ name: s.name }))
                          .on("pointerleave", WebMessage.LeftValue({ name: s.name }))
                          .on("blur", WebMessage.LeftValue({ name: s.name }))
                          .children(
                            model.shown === s.name && value !== undefined
                              ? h.code.class("select-all").attr("title", value).children(value)
                              : h.span.class("text-muted-foreground tracking-widest").children(
                                model.shown === s.name ? "loading…" : "••••••••"
                              )
                          )
                      ),
                      h.td.class(`${tdClass} text-xs text-muted-foreground whitespace-nowrap`).children(
                        formatTime(s.updatedAt),
                        h.br,
                        s.updatedBy
                      ),
                      h.td.class(`${tdClass} whitespace-nowrap text-right`).children(
                        h.div.class("inline-flex gap-1").children(
                          // Copy needs the value, so it appears once the value has been shown.
                          value !== undefined
                            ? IconButton(h, "copy", `Copy ${s.name}`, WebMessage.PressedCopy({ name: s.name }))
                            : h.span.class("inline-block size-7"),
                          IconButton(h, "edit", `Edit ${s.name}`, SecretsMessage.RequestedEdit({ name: s.name })),
                          IconButton(h, "delete", `Delete ${s.name}`, SecretsMessage.RequestedDelete({ name: s.name }), true)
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
})
