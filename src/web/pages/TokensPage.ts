import { Cause } from "effect"
import { notify, ToastProvider } from "../toast.ts"
import { AsyncResult } from "effect/reactivity"
import { Head } from "effect/ui"
import { Html } from "effect/ui/html"
import { AlertDialog, Checkbox, Dialog } from "effect/ui/kit"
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
import { CheckboxIndicator, CheckboxLabel, CheckboxRoot } from "#ui/checkbox"
import { DialogBackdrop, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle, DialogViewport } from "#ui/dialog"
import { Input } from "#ui/input"
import { errorText, formatTime } from "#shared/domain"
import { TokensLogic, TokensMessage } from "#shared/logic/tokens"
import { CreateAgentToken, RevokeToken } from "#shared/queries"
import { Icon } from "../icons.ts"
import { barWidth, Cols, EmptyState, labelClass, mono, PageHeader, Skeleton, TableSkeleton, tableClass, tdClass, thClass } from "../view.ts"

const COLS = ["w-[22%]", "w-20", "", "w-24", "w-36", "w-36", "w-16"]
const HEADERS = ["Name", "Kind", "Projects", "Access", "Last used", "Expires", ""]

export const TokensPage = Html.component(TokensLogic).make({
  update: {
    SucceededCreate: ($) => $.send(ToastProvider, notify("token-created", "success", "Token created", "Copy it now; it isn't shown again.")),
    SucceededRevoke: ($) => $.send(ToastProvider, notify("token-revoked", "success", "Token revoked")),
    Failed: ($, { reason }) =>
      $.model.draft !== null ? $.model : $.send(ToastProvider, notify("tokens-error", "error", "That didn't work", reason))
  },
  head: () => [Head.title("Tokens")],
  view: (h, model) =>
    h.section.class("flex flex-col gap-5").children(
      h.div.class("flex items-end justify-between gap-4").children(
        PageHeader(h, "Tokens", "Login sessions and agent tokens. Agents use a token as SEC_TOKEN with the sec CLI."),
        Button(h, { onPress: TokensMessage.RequestedCreate() }).children(Icon(h, "add"), "New agent token")
      ),
      AsyncResult.match(h.queries.tokens, {
        onInitial: () =>
          TableSkeleton(h, {
            minWidth: "min-w-[860px]",
            cols: COLS,
            headers: HEADERS,
            rows: 3,
            cells: (row) => [
              h.div.class("flex flex-col gap-1.5").children(Skeleton(h, `h-3.5 ${barWidth(row, ["w-32", "w-24", "w-40"])}`), Skeleton(h, "h-3 w-20")),
              Skeleton(h, "h-3.5 w-12"),
              Skeleton(h, `h-3.5 ${barWidth(row, ["w-16", "w-28", "w-20"])}`),
              Skeleton(h, "h-3.5 w-16"),
              Skeleton(h, "h-3 w-24"),
              Skeleton(h, "h-3 w-24"),
              h.div.class("flex justify-end").children(Skeleton(h, "size-7"))
            ]
          }),
        onFailure: ({ cause }) =>
          EmptyState(h, { icon: "alert", tone: "error", title: "Couldn't load tokens", description: errorText(Cause.squash(cause)) }),
        onSuccess: ({ value: tokens }) =>
          tokens.length === 0
            ? EmptyState(h, {
              icon: "token",
              title: "No tokens",
              description: "Create a scoped agent token for CI or an agent; it uses it as SEC_TOKEN.",
              action: Button(h, { variant: "outline", onPress: TokensMessage.RequestedCreate() }).children(Icon(h, "add"), "New agent token")
            })
            : h.div.class("overflow-x-auto rounded-lg border").children(
            h.table.class(`${tableClass} min-w-[860px]`).children(
              Cols(h, COLS),
              h.thead(h.tr(HEADERS.map((t) => h.th.class(thClass).children(t)))),
              h.tbody(
                tokens.map((t) =>
                  h.tr.key(t.id).children(
                    h.td.class(`${tdClass} font-medium`).children(t.name, h.div.class(`${mono} text-xs text-muted-foreground`).children(t.id)),
                    h.td.class(tdClass).children(t.kind === "session" ? "login" : "agent"),
                    h.td.class(`${tdClass} ${mono}`).attr("title", t.projects.join(", ")).children(t.projects.join(", ")),
                    h.td.class(tdClass).children(t.canWrite ? "read/write" : "read-only"),
                    h.td.class(`${tdClass} text-xs text-muted-foreground whitespace-nowrap`).children(formatTime(t.lastUsedAt)),
                    h.td.class(`${tdClass} text-xs text-muted-foreground whitespace-nowrap`).children(formatTime(t.expiresAt)),
                    h.td.class(`${tdClass} text-right`).children(
                      Button(h, { variant: "ghost", size: "icon-sm", class: "text-destructive hover:text-destructive", onPress: TokensMessage.RequestedRevoke({ id: t.id }) })
                        .attrs({ "aria-label": `Revoke ${t.name}`, title: `Revoke ${t.name}` })
                        .children(Icon(h, "delete"))
                    )
                  )
                )
              )
            )
          )
      }),

      // ---------- create dialog; after creating, it shows the token once ----------
      Dialog(h, {
        props: { open: model.draft !== null || model.created !== null },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => TokensMessage.RequestedCloseDialog(),
          Settled: () => undefined
        },
        view: (dialog) =>
          h.div.children(dialog.portal(h.div)?.children(
            DialogBackdrop(h, dialog),
            DialogViewport(h, dialog).children(
              DialogPopup(h, dialog).children(
                model.created !== null
                  ? h.div.class("flex flex-col gap-4").children(
                    DialogHeader(h).children(
                      DialogTitle(h, dialog).children("Token created"),
                      DialogDescription(h, dialog).children("Copy it now. It isn't shown again; revoke and recreate it if lost.")
                    ),
                    h.code
                      .class(`block rounded-md border bg-muted px-3 py-2 break-all select-all ${mono}`)
                      .children(model.created.token),
                    DialogFooter(h).children(Button(h, { element: dialog.close(h.button) }).children("Done"))
                  )
                  : model.draft &&
                    h.form.class("flex flex-col gap-4").on("submit", TokensMessage.RequestedSubmit()).children(
                      DialogHeader(h).children(
                        DialogTitle(h, dialog).children("New agent token"),
                        DialogDescription(h, dialog).children("Scoped to the projects you pick. Read-only unless you allow writes.")
                      ),
                      h.label.class(labelClass).children(
                        "Name",
                        Input(h, {
                          element: dialog.initialFocus(h.input),
                          props: { value: model.draft.name },
                          onUpdate: ({ value }) => TokensMessage.ChangedDraftName({ name: value })
                        }).attrs({ placeholder: "ci-swiss-alps", autocomplete: "off" })
                      ),
                      h.fieldset.class("m-0 flex flex-col gap-2 border-0 p-0").children(
                        h.legend.class("mb-1 text-[13px] font-medium").children("Projects"),
                        AsyncResult.isSuccess(h.queries.projects)
                          ? h.div.class("flex flex-wrap gap-x-4 gap-y-2").children(
                            h.queries.projects.value.map(({ project }) =>
                              Checkbox(h, {
                                key: project,
                                props: { checked: model.draft?.projects.includes(project) ?? false },
                                onEmit: { Toggled: () => TokensMessage.ToggledDraftProject({ project }) },
                                view: (checkbox) =>
                                  CheckboxLabel(h).children(CheckboxRoot(h, checkbox).children(CheckboxIndicator(h, checkbox)), project)
                              })
                            )
                          )
                          : null,
                        Input(h, {
                          props: { value: model.draft.extra },
                          onUpdate: ({ value }) => TokensMessage.ChangedDraftExtraProjects({ text: value })
                        }).attrs({ placeholder: "Other projects, comma-separated, or * for all", autocomplete: "off" })
                      ),
                      Checkbox(h, {
                        props: { checked: model.draft.canWrite },
                        onEmit: { Toggled: () => TokensMessage.ToggledDraftWrite() },
                        view: (checkbox) =>
                          CheckboxLabel(h).children(
                            CheckboxRoot(h, checkbox).children(CheckboxIndicator(h, checkbox)),
                            "Allow writes (set and delete secrets)"
                          )
                      }),
                      h.label.class(labelClass).children(
                        "Expires after (days)",
                        Input(h, {
                          props: { value: model.draft.ttlDays },
                          onUpdate: ({ value }) => TokensMessage.ChangedDraftTtl({ text: value })
                        }).attrs({ inputmode: "numeric", placeholder: "Never" })
                      ),
                      model.draft.error !== null &&
                        h.p.attr("role", "alert").class("m-0 text-[13px] text-destructive").children(model.draft.error),
                      DialogFooter(h).children(
                        Button(h, { element: dialog.close(h.button), variant: "outline" }).children("Cancel"),
                        Button(h, { loading: h.isRunning(CreateAgentToken), props: { type: "submit" } }).children("Create")
                      )
                    )
              )
            )
          ))
      }),

      // ---------- revoke confirmation ----------
      AlertDialog(h, {
        props: { open: model.confirmRevoke !== null },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => TokensMessage.CancelledRevoke(),
          Settled: () => undefined
        },
        view: (alert) =>
          h.div.children(alert.portal(h.div)?.children(
            AlertDialogBackdrop(h, alert),
            AlertDialogViewport(h, alert).children(
              AlertDialogPopup(h, alert).children(
                AlertDialogHeader(h).children(
                  AlertDialogTitle(h, alert).children("Revoke this token?"),
                  AlertDialogDescription(h, alert).children(
                    "Whatever uses it stops working at once. Revoking this browser's own session logs you out."
                  )
                ),
                AlertDialogFooter(h).children(
                  Button(h, { element: alert.close(h.button), variant: "outline" }).children("Cancel"),
                  Button(h, { variant: "destructive", loading: h.isRunning(RevokeToken), onPress: TokensMessage.ConfirmedRevoke() })
                    .children("Revoke")
                )
              )
            )
          ))
      })
    )
})
