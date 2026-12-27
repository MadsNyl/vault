import { Cause, Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Head, Router, UiSchema } from "effect/ui"
import { Html, HtmlHead } from "effect/ui/html"
import { Button, buttonVariants } from "#ui/button"
import { Input } from "#ui/input"
import { Toaster } from "#ui/toast"
import { ToastProvider } from "effect/ui/kit"
import { errorText, PROJECT_RE } from "#shared/domain"
import { GetMe, ListProjects, Logout } from "#shared/queries"
import { AuditPage } from "./pages/AuditPage.ts"
import { SecretsPage } from "./pages/SecretsPage.ts"
import { TokensPage } from "./pages/TokensPage.ts"
import { AppRoute } from "./routes.ts"
import { labelClass, mono, Muted, PageHeader } from "./view.ts"

const AppNavigation = Router.navigable(AppRoute)

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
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
  model: Schema.Struct({ route: AppRoute, newProject: Schema.String, newProjectError: Schema.NullOr(Schema.String) }),
  message: AppMessage,
  queries: {
    me: { query: GetMe, args: () => ({}) },
    projects: { query: ListProjects, args: () => ({}) }
  }
}).make({
  init: ($) => ({ route: $.props.route, newProject: "", newProjectError: null }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
    ChangedNewProject: ($, { name }) => $.evolve({ newProject: name, newProjectError: null }),
    SubmittedNewProject: ($) => {
      const project = $.model.newProject.trim()
      if (!PROJECT_RE.test(project)) {
        return $.evolve({ newProjectError: "Lowercase letters, digits, dots, dashes and underscores." })
      }
      return $.evolve({ newProject: "" }).run(AppNavigation.Project.push({ params: { project } }).pipe(Command.asNoop))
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
      onInitial: () => h.div.class("grid min-h-screen place-items-center").children(Muted(h, "Loading…")),
      onFailure: ({ cause }) =>
        isNotLoggedIn(cause)
          ? LoginScreen(h)
          : h.div.class("grid min-h-screen place-items-center").children(Muted(h, errorText(Cause.squash(cause)))),
      onSuccess: ({ value: me }) =>
        ToastProvider(h, {
          view: (toasts) =>
        h.div.class("flex min-h-screen flex-col").children(
          Toaster(h, toasts),
          h.header.class("flex h-13 items-center justify-between border-b px-5").children(
            h.a.attr("href", AppRoute.Index.href()).class("text-[15px] font-semibold tracking-tight no-underline text-foreground").children(
              "vault"
            ),
            h.div.class("flex items-center gap-3 text-[13px] text-muted-foreground").children(
              h.span(me.email),
              Button(h, { variant: "outline", size: "sm", loading: h.isRunning(Logout), onPress: AppMessage.PressedLogout() })
                .children("Log out")
            )
          ),
          h.div.class("flex flex-1 flex-col md:flex-row").children(
            h.nav.attr("aria-label", "Sections").class("flex flex-col gap-1 border-b p-3 md:w-56 md:border-r md:border-b-0").children(
              h.p.class("m-0 px-2 pt-1 pb-1 text-xs font-medium text-muted-foreground").children("Projects"),
              AsyncResult.isSuccess(h.queries.projects)
                ? h.queries.projects.value.map(({ project, count }) =>
                  h.a.key(project)
                    .attr("href", AppRoute.Project.href({ params: { project } }))
                    .class(navLink(model.route._tag === "Project" && model.route.params.project === project))
                    .children(h.span.class("flex-1 text-left").children(project), h.span.class("text-xs text-muted-foreground").children(String(count)))
                )
                : null,
              h.a.attr("href", AppRoute.Index.href()).class(navLink(model.route._tag === "Index")).children("+ New project"),
              h.p.class("m-0 px-2 pt-4 pb-1 text-xs font-medium text-muted-foreground").children("Access"),
              h.a.attr("href", AppRoute.Tokens.href()).class(navLink(model.route._tag === "Tokens")).children("Tokens"),
              h.a.attr("href", AppRoute.Audit.href()).class(navLink(model.route._tag === "Audit")).children("Audit log")
            ),
            h.main.class("min-w-0 flex-1 p-5 md:p-8").children(
              h.div.class("mx-auto max-w-5xl").children(
                AppRoute.match(model.route, {
                  Index: () =>
                    h.section.class("flex max-w-md flex-col gap-5").children(
                      PageHeader(h, "New project", "A project is created by its first secret. Name it, then add secrets."),
                      h.form.class("flex flex-col gap-3").on("submit", AppMessage.SubmittedNewProject()).children(
                        h.label.class(labelClass).children(
                          "Project name",
                          Input(h, {
                            props: { value: model.newProject },
                            onUpdate: ({ value }) => AppMessage.ChangedNewProject({ name: value })
                          }).attrs({ placeholder: "swiss-alps", autocomplete: "off" }).class(mono)
                        ),
                        model.newProjectError !== null &&
                          h.p.attr("role", "alert").class("m-0 text-[13px] text-destructive").children(model.newProjectError),
                        h.div.children(Button(h, { props: { type: "submit" } }).children("Open project"))
                      )
                    ),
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
        h.h1.class("m-0 text-xl font-semibold tracking-tight").children("vault"),
        h.p.class("m-0 text-[13px] text-muted-foreground").children("Secrets for madsnylund.no projects. Sign in with your Google account.")
      ),
      // `rel="external"` makes the router leave this GET form alone, so the browser does a full load of /auth/login.
      h.form.attrs({ method: "get", action: "/auth/login", rel: "external" }).children(
        h.button.class(buttonVariants({ class: "w-full" })).attr("type", "submit").children("Continue with Google")
      )
    )
  )
