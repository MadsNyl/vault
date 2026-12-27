import { ActivityIndicator, Link, Modal, SafeArea } from "@effect/ui-native/kit"
import * as Native from "@effect/ui-native/Native"
import { Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Component, Router, UiSchema } from "effect/ui"
import { PROJECT_RE } from "../../../src/shared/domain.ts"
import { ListProjects, Logout } from "../../../src/shared/queries.ts"
import { AppRoute } from "../routes.ts"
import { Session } from "../session.ts"
import { Empty, Field, inputStyle, mono, palette, PrimaryButton, rowStyle, Screen, Section, SecondaryButton, TextButton } from "../ui.ts"

const Nav = Router.navigable(AppRoute)

const ProjectsMessage = UiSchema.TaggedEnum({
  PressedNewProject: {},
  ChangedNewProject: { name: Schema.String },
  SubmittedNewProject: {},
  ClosedNewProject: {},
  PressedLogout: {},
  LoggedOut: {}
})

class ClearSession extends Command.Service<ClearSession>()("vault-native/ProjectsClearSession", { args: {}, success: Schema.Void }) {
  static readonly layer = this.toLayer(Effect.map(Session, (session) => () => session.clear))
}

export const ProjectsScreen = Native.component({
  name: "ProjectsScreen",
  props: Schema.Struct({ dark: Schema.Boolean, email: Schema.String }),
  model: Schema.Struct({
    newProject: Schema.NullOr(Schema.Struct({ name: Schema.String, error: Schema.NullOr(Schema.String) }))
  }),
  message: ProjectsMessage,
  queries: { projects: { query: ListProjects, args: () => ({}) } }
}).make({
  init: () => ({ newProject: null }),
  update: {
    PressedNewProject: ($) => $.evolve({ newProject: { name: "", error: null } }),
    ChangedNewProject: ($, { name }) => ($.model.newProject ? $.evolve({ newProject: { name, error: null } }) : $.model),
    ClosedNewProject: ($) => $.evolve({ newProject: null }),
    SubmittedNewProject: ($) => {
      const draft = $.model.newProject
      if (draft === null) return $.model
      const project = draft.name.trim()
      if (!PROJECT_RE.test(project)) {
        return $.evolve({ newProject: { ...draft, error: "Lowercase letters, digits, dots, dashes and underscores." } })
      }
      return $.evolve({ newProject: null }).run(Nav.Project.push({ params: { project } }).pipe(Command.asNoop))
    },
    // Revoke the session on the server, then forget it here; the app then shows the login screen.
    PressedLogout: ($) =>
      $.run(Logout.make({}).pipe(Command.match({ onSuccess: () => ProjectsMessage.LoggedOut(), onFailure: () => ProjectsMessage.LoggedOut() }))),
    LoggedOut: ($) => $.run(ClearSession.make({}).pipe(Command.asNoop))
  },
  view: (h, model) => {
    const c = palette(h.props.dark)
    return h.view.style({ flex: 1 }).children(
      Screen(
        h,
        c,
        { title: "Vault", action: { label: "New project", onPress: ProjectsMessage.PressedNewProject() } },
        h.scroll.style({ flex: 1 }).children(
          AsyncResult.match(h.queries.projects, {
            onInitial: () => h.view.style({ paddingVertical: 40 }).children(ActivityIndicator(h, {})),
            onFailure: () => Empty(h, c, "Couldn't load projects", "Check your connection and try again."),
            onSuccess: ({ value }) =>
              value.length === 0
                ? Empty(h, c, "No projects yet", "Create one to add its first secret.")
                : Section(
                  h,
                  c,
                  "Projects",
                  ...value.map(({ project, count }, i) =>
                    Link(h, { href: AppRoute.Project.href({ params: { project } }) })
                      .key(project)
                      .style(rowStyle(c, i === value.length - 1))
                      .children(
                        h.text.style({ flex: 1, fontSize: 16, fontFamily: mono, color: c.fg }).children(project),
                        h.text.style({ fontSize: 15, color: c.muted }).children(`${count}  ›`)
                      )
                  )
                )
          }),
          Section(
            h,
            c,
            "Access",
            Link(h, { href: AppRoute.Tokens.href() }).style(rowStyle(c, false)).children(
              h.text.style({ flex: 1, fontSize: 16, color: c.fg }).children("Tokens"),
              h.text.style({ fontSize: 15, color: c.muted }).children("›")
            ),
            Link(h, { href: AppRoute.Audit.href() }).style(rowStyle(c, true)).children(
              h.text.style({ flex: 1, fontSize: 16, color: c.fg }).children("Audit log"),
              h.text.style({ fontSize: 15, color: c.muted }).children("›")
            )
          ),
          Section(
            h,
            c,
            "Account",
            h.view.style(rowStyle(c, false)).children(
              h.text.style({ flex: 1, fontSize: 16, color: c.fg }).children(h.props.email || "Signed in"),
              h.text.style({ fontSize: 13, color: c.muted }).children("Google")
            ),
            h.view.style({ paddingHorizontal: 16, paddingVertical: 13 }).children(
              TextButton(h, c, h.isRunning(Logout) ? "Logging out…" : "Log out", ProjectsMessage.PressedLogout(), { danger: true })
            )
          )
        )
      ),
      model.newProject !== null &&
        Modal(h, { onRequestClose: ProjectsMessage.ClosedNewProject(), animationType: "slide", presentationStyle: "pageSheet" }).children(
          SafeArea(h).style({ flex: 1, backgroundColor: c.bg }).children(
            h.view.style({ padding: 20, gap: 18 }).children(
              h.text.style({ fontSize: 22, fontWeight: "700", color: c.fg }).children("New project"),
              Field(
                h,
                c,
                "Project name",
                h.input
                  .value(model.newProject.name)
                  .placeholder("swiss-alps")
                  .prop("autoCapitalize", "none")
                  .prop("autoCorrect", false)
                  .prop("autoFocus", true)
                  .style({ ...inputStyle(c), fontFamily: mono })
                  .on("input", ({ value }) => ProjectsMessage.ChangedNewProject({ name: value }))
              ),
              model.newProject.error === null
                ? h.view
                : h.text.style({ fontSize: 14, color: c.danger }).children(model.newProject.error),
              PrimaryButton(h, c, "Create", ProjectsMessage.SubmittedNewProject()),
              SecondaryButton(h, c, "Cancel", ProjectsMessage.ClosedNewProject())
            )
          )
        )
    )
  }
}).pipe(Component.provide(ClearSession.layer))
