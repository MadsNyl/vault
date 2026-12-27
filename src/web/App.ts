import { Cause, Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Head, Router, UiSchema } from "effect/ui"
import { Html, HtmlHead } from "effect/ui/html"
import { Button, buttonVariants } from "#ui/button"
import { DialogBackdrop, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle, DialogViewport } from "#ui/dialog"
import { Input } from "#ui/input"
import { Toaster } from "#ui/toast"
import { Dialog, ToastProvider } from "effect/ui/kit"
import { errorText, PROJECT_RE } from "#shared/domain"
import { GetMe, ListProjects, Logout } from "#shared/queries"
import { AuditPage } from "./pages/AuditPage.ts"
import { SecretsPage } from "./pages/SecretsPage.ts"
import { TokensPage } from "./pages/TokensPage.ts"
import { AppRoute } from "./routes.ts"
import { Icon } from "./icons.ts"
import { EmptyState, labelClass, mono, Muted, PageHeader, Skeleton } from "./view.ts"

const AppNavigation = Router.navigable(AppRoute)

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  RequestedNewProject: {},
  RequestedCloseNewProject: {},
  ChangedNewProject: { name: Schema.String },
  SubmittedNewProject: {},
  PressedLogout: {},
  LoggedOut: {}
})

/** A full page load, so every cached query and cookie-bound state starts over. */
const ReloadHome = Command.make("vault/ReloadHome", { args: {} }, () =>
  Effect.sync(() => window.location.assign("/")).pipe(Effect.as(AppMessage.LoggedOut())))

const isNotLoggedIn = (cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause) as { _tag?: string }
  return error._tag === "NotLoggedIn"
}

const navLink = (active: boolean) =>
  buttonVariants({ variant: active ? "secondary" : "ghost", size: "sm", class: "w-full justify-start" })

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({
    route: AppRoute,
    /** The New project dialog's draft; `null` while it's closed. */
    newProject: Schema.NullOr(Schema.Struct({ name: Schema.String, error: Schema.NullOr(Schema.String) }))
  }),
  message: AppMessage,
  queries: {
    me: { query: GetMe, args: () => ({}) },
    projects: { query: ListProjects, args: () => ({}) }
  }
}).make({
  init: ($) => ({ route: $.props.route, newProject: null }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
    RequestedNewProject: ($) => $.evolve({ newProject: { name: "", error: null } }),
    RequestedCloseNewProject: ($) => $.evolve({ newProject: null }),
    ChangedNewProject: ($, { name }) => ($.model.newProject === null ? $.model : $.evolve({ newProject: { name, error: null } })),
    SubmittedNewProject: ($) => {
      const draft = $.model.newProject
      if (draft === null) return $.model
      const project = draft.name.trim()
      if (!PROJECT_RE.test(project)) {
        return $.evolve({ newProject: { ...draft, error: "Lowercase letters, digits, dots, dashes and underscores." } })
      }
      // A project exists once it has a secret, so open its (empty) page to add the first one.
      return $.evolve({ newProject: null }).run(AppNavigation.Project.push({ params: { project } }).pipe(Command.asNoop))
    },
    PressedLogout: ($) =>
      $.run(
        Logout.make({}).pipe(
          Command.match({ onSuccess: () => AppMessage.LoggedOut(), onFailure: () => AppMessage.LoggedOut() })
        )
      ),
    LoggedOut: ($) => $.run(ReloadHome.make({}).pipe(Command.asNoop))
  },
  subscriptions: ({ model }) => [Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route }))],
  head: () => [Head.titleTemplate((title) => `${title} · vault`), HtmlHead.lang("en")],
  view: (h, model) =>
    AsyncResult.match(h.queries.me, {
      onInitial: () => ShellSkeleton(h),
      onFailure: ({ cause }) =>
        isNotLoggedIn(cause)
          ? LoginScreen(h)
          : h.div.class("grid min-h-screen place-items-center p-6").children(
            h.div.class("w-full max-w-md").children(
              EmptyState(h, { icon: "alert", tone: "error", title: "Couldn't reach vault", description: errorText(Cause.squash(cause)) })
            )
          ),
      onSuccess: ({ value: me }) =>
        ToastProvider(h, {
          view: (toasts) =>
        h.div.class("flex min-h-screen flex-col").children(
          Toaster(h, toasts),
          NewProjectDialog(h, model.newProject),
          h.header.class("flex h-13 items-center justify-between border-b px-5").children(
            h.a.attr("href", AppRoute.Index.href()).class("flex items-center gap-2 text-[15px] font-semibold tracking-tight no-underline text-foreground").children(
              Icon(h, "logo", "size-5"),
              "vault"
            ),
            h.div.class("flex items-center gap-3 text-[13px] text-muted-foreground").children(
              h.span(me.email),
              Button(h, { variant: "outline", size: "sm", loading: h.isRunning(Logout), onPress: AppMessage.PressedLogout() })
                .children(Icon(h, "logout"), "Log out")
            )
          ),
          h.div.class("flex flex-1 flex-col md:flex-row").children(
            h.nav.attr("aria-label", "Sections").class("flex flex-col gap-1 border-b p-3 md:w-56 md:border-r md:border-b-0").children(
              h.p.class("m-0 px-2 pt-1 pb-1 text-xs font-medium text-muted-foreground").children("Projects"),
              AsyncResult.match(h.queries.projects, {
                onInitial: () => [0, 1, 2].map((i) => h.div.key(String(i)).class("flex h-7 items-center px-2.5").children(Skeleton(h, `h-3 ${["w-24", "w-16", "w-20"][i]}`))),
                onFailure: () => h.p.class("m-0 px-2.5 py-1 text-xs text-destructive").children("Couldn't load projects"),
                onSuccess: ({ value }) =>
                  value.length === 0
                    ? h.p.class("m-0 px-2.5 py-1 text-xs text-muted-foreground").children("No projects yet")
                    : value.map(({ project, count }) =>
                  h.a.key(project)
                    .attr("href", AppRoute.Project.href({ params: { project } }))
                    .class(navLink(model.route._tag === "Project" && model.route.params.project === project))
                    .children(
                      Icon(h, "folder", "size-4 text-muted-foreground"),
                      h.span.class("flex-1 truncate text-left").children(project),
                      h.span.class("text-xs text-muted-foreground tabular-nums").children(String(count))
                    )
                )
              }),
              h.button
                .attr("type", "button")
                .class(navLink(false))
                .on("click", AppMessage.RequestedNewProject())
                .children(Icon(h, "folderAdd", "size-4 text-muted-foreground"), "New project"),
              h.p.class("m-0 px-2 pt-4 pb-1 text-xs font-medium text-muted-foreground").children("Access"),
              h.a.attr("href", AppRoute.Tokens.href()).class(navLink(model.route._tag === "Tokens")).children(Icon(h, "token", "size-4 text-muted-foreground"), "Tokens"),
              h.a.attr("href", AppRoute.Audit.href()).class(navLink(model.route._tag === "Audit")).children(Icon(h, "audit", "size-4 text-muted-foreground"), "Audit log")
            ),
            h.main.class("min-w-0 flex-1 p-5 md:p-8").children(
              h.div.class("mx-auto max-w-5xl").children(
                AppRoute.match(model.route, {
                  Index: () =>
                    AsyncResult.isSuccess(h.queries.projects) && h.queries.projects.value.length === 0
                      ? EmptyState(h, {
                        icon: "folderAdd",
                        title: "No projects yet",
                        description: "A project groups the secrets of one app or service. Create one to add its first secret.",
                        action: Button(h, { variant: "outline", onPress: AppMessage.RequestedNewProject() }).children(Icon(h, "add"), "New project")
                      })
                      : EmptyState(h, {
                        icon: "folder",
                        title: "Pick a project",
                        description: "Choose a project in the sidebar to see its secrets, or create a new one.",
                        action: Button(h, { variant: "outline", onPress: AppMessage.RequestedNewProject() }).children(Icon(h, "add"), "New project")
                      }),
                  Project: (route) => SecretsPage(h, { key: AppRoute.printPath(route), props: { project: route.params.project } }),
                  Tokens: (route) => TokensPage(h, { key: AppRoute.printPath(route) }),
                  Audit: (route) => AuditPage(h, { key: AppRoute.printPath(route) }),
                  NotFound: () => Muted(h, "Page not found.")
                })
              )
            )
          )
        )
        })
    })
})

const LoginScreen = (h: Html.H<typeof AppMessage.Type>) =>
  h.div.class("grid min-h-screen place-items-center p-6").children(
    h.div.class("flex w-full max-w-sm flex-col gap-5 rounded-xl border bg-card p-7 shadow-sm").children(
      h.div.class("flex flex-col gap-1.5").children(
        h.div.class("mb-2 grid size-11 place-items-center rounded-full bg-muted").children(Icon(h, "logo", "size-5")),
        h.h1.class("m-0 text-xl font-semibold tracking-tight").children("vault"),
        h.p.class("m-0 text-[13px] text-muted-foreground").children("Secrets for madsnylund.no projects. Sign in with your Google account.")
      ),
      // `rel="external"` makes the router leave this GET form alone, so the browser does a full load of /auth/login.
      h.form.attrs({ method: "get", action: "/auth/login", rel: "external" }).children(
        h.button.class(buttonVariants({ class: "w-full" })).attr("type", "submit").children(Icon(h, "google"), "Continue with Google")
      )
    )
  )

/** The signed-in layout with placeholders, shown while the session loads. */
const ShellSkeleton = (h: Html.H<typeof AppMessage.Type>) =>
  h.div.attrs({ role: "status", "aria-label": "Loading" }).class("flex min-h-screen flex-col").children(
    h.header.class("flex h-13 items-center justify-between border-b px-5").children(
      h.div.class("flex items-center gap-2").children(Skeleton(h, "size-5 rounded-md"), Skeleton(h, "h-4 w-12")),
      h.div.class("flex items-center gap-3").children(Skeleton(h, "h-3 w-36"), Skeleton(h, "h-7 w-20 rounded-sm"))
    ),
    h.div.class("flex flex-1 flex-col md:flex-row").children(
      h.nav.class("flex flex-col gap-1 border-b p-3 md:w-56 md:border-r md:border-b-0").children(
        Skeleton(h, "mx-2 mt-1 mb-2 h-3 w-16"),
        ["w-24", "w-16", "w-20", "w-24"].map((w, i) => h.div.key(String(i)).class("flex h-7 items-center gap-2 px-2.5").children(Skeleton(h, "size-4"), Skeleton(h, `h-3 ${w}`))),
        Skeleton(h, "mx-2 mt-5 mb-2 h-3 w-14"),
        ["w-14", "w-20"].map((w, i) => h.div.key(`a${i}`).class("flex h-7 items-center gap-2 px-2.5").children(Skeleton(h, "size-4"), Skeleton(h, `h-3 ${w}`)))
      ),
      h.main.class("min-w-0 flex-1 p-5 md:p-8").children(
        h.div.class("mx-auto flex max-w-5xl flex-col gap-5").children(
          h.div.class("flex flex-col gap-2").children(Skeleton(h, "h-6 w-40"), Skeleton(h, "h-3.5 w-80")),
          Skeleton(h, "h-64 w-full rounded-lg")
        )
      )
    )
  )

const NewProjectDialog = (
  h: Html.H<typeof AppMessage.Type>,
  draft: { readonly name: string; readonly error: string | null } | null
) =>
  Dialog(h, {
    props: { open: draft !== null },
    onEmit: { RequestedOpen: () => undefined, RequestedClose: () => AppMessage.RequestedCloseNewProject(), Settled: () => undefined },
    view: (dialog) =>
      h.div.children(dialog.portal(h.div)?.children(
        DialogBackdrop(h, dialog),
        DialogViewport(h, dialog).children(
          DialogPopup(h, dialog, { size: "sm" }).children(
            draft &&
              h.form.class("flex flex-col gap-4").on("submit", AppMessage.SubmittedNewProject()).children(
                DialogHeader(h).children(
                  DialogTitle(h, dialog).children("New project"),
                  DialogDescription(h, dialog).children("A project is created by its first secret. Name it, then add secrets.")
                ),
                h.label.class(labelClass).children(
                  "Project name",
                  Input(h, {
                    element: dialog.initialFocus(h.input),
                    props: { value: draft.name },
                    onUpdate: ({ value }) => AppMessage.ChangedNewProject({ name: value })
                  }).attrs({ placeholder: "swiss-alps", autocomplete: "off", spellcheck: "false" }).class(mono)
                ),
                draft.error !== null && h.p.attr("role", "alert").class("m-0 text-[13px] text-destructive").children(draft.error),
                DialogFooter(h).children(
                  Button(h, { element: dialog.close(h.button), variant: "outline" }).children("Cancel"),
                  Button(h, { props: { type: "submit" } }).children("Create")
                )
              )
          )
        )
      ))
  })
