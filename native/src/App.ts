// Keep exports component-only so Fast Refresh preserves state.
import { Appearance, Stack, StackSwipe, StackTransition } from "@effect/ui-native/kit"
import * as Native from "@effect/ui-native/Native"
import { Effect, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Component, Router, Subscription, UiSchema } from "effect/ui"
import * as RouterStack from "effect/ui/RouterStack"
import { GetMe } from "../../src/shared/queries.ts"
import { AppRoute } from "./routes.ts"
import { AuditScreen } from "./screens/AuditScreen.ts"
import { LoginScreen } from "./screens/LoginScreen.ts"
import { ProjectsScreen } from "./screens/ProjectsScreen.ts"
import { SecretsScreen } from "./screens/SecretsScreen.ts"
import { TokensScreen } from "./screens/TokensScreen.ts"
import { Session } from "./session.ts"

const AppMessage = UiSchema.TaggedEnum({
  Navigated: { navigation: RouterStack.Navigation(AppRoute) },
  ChangedScheme: { dark: Schema.Boolean },
  ChangedSession: { signedIn: Schema.Boolean },
  ExpiredSession: {}
})

/** A session the server no longer accepts is dropped; the session subscription then shows the login screen. */
class ClearSession extends Command.Service<ClearSession>()("vault-native/ClearSession", { args: {}, success: Schema.Void }) {
  static readonly layer = this.toLayer(Effect.map(Session, (session) => () => session.clear))
}

export const App = Native.component({
  name: "App",
  props: Schema.Struct({ stack: RouterStack.Stack(AppRoute), signedIn: Schema.Boolean }),
  model: Schema.Struct({ stack: RouterStack.Stack(AppRoute), signedIn: Schema.Boolean, dark: Schema.Boolean }),
  message: AppMessage,
  queries: {
    // Only asked when signed in; a 401 means the stored session is gone (revoked or expired).
    me: {
      query: GetMe,
      args: ({ model }) => (model.signedIn ? {} : undefined),
      onChange: (result) =>
        AsyncResult.builder(result)
          .onErrorTag("NotLoggedIn", () => AppMessage.ExpiredSession())
          .orElse(() => undefined)
    }
  }
}).make({
  init: ($) => ({ stack: $.props.stack, signedIn: $.props.signedIn, dark: false }),
  update: {
    Navigated: ($, { navigation }) => $.evolve({ stack: RouterStack.follow(AppRoute, $.model.stack, navigation) }),
    ChangedScheme: ($, { dark }) => $.evolve({ dark }),
    ChangedSession: ($, { signedIn }) => $.evolve({ signedIn }),
    ExpiredSession: ($) => $.run(ClearSession.make({}).pipe(Command.asNoop))
  },
  subscriptions: ({ model }) => [
    RouterStack.subscription(AppRoute, model.stack, (navigation) => AppMessage.Navigated({ navigation })),
    Appearance.onChange((scheme) => AppMessage.ChangedScheme({ dark: scheme === "dark" })),
    Subscription.make(
      "session",
      Stream.unwrap(Effect.map(Session, (session) => session.changes)).pipe(
        Stream.map((token) => AppMessage.ChangedSession({ signedIn: Option.isSome(token) }))
      )
    )
  ],
  view: (h, model) => {
    const dark = model.dark
    if (!model.signedIn) return LoginScreen(h, { key: "login", props: { dark } })
    const email = AsyncResult.isSuccess(h.queries.me) ? h.queries.me.value.email : ""
    return Stack(h, {
      entries: model.stack,
      screen: (s, { route }): Native.NoTextInput<never, Router.Services> =>
        AppRoute.match(route, {
          Home: () => ProjectsScreen(s, { key: "home", props: { dark, email } }),
          Project: (r) => SecretsScreen(s, { key: `p:${r.params.project}`, props: { project: r.params.project } }),
          Tokens: () => TokensScreen(s, { key: "tokens" }),
          Audit: () => AuditScreen(s, { key: "audit" })
        }),
      transition: StackTransition.slide({ swipeBack: StackSwipe.swipeBack() })
    })
  }
}).pipe(Component.provide(ClearSession.layer))
