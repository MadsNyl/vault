// The app mounts without React: `NativeApp.register` replaces Expo's `registerRootComponent`.
import "@effect/ui-native/networking"
import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { Effect, Layer, Option } from "effect"
import { Component } from "effect/ui"
import * as RouterStack from "effect/ui/RouterStack"
import { VaultLayer } from "../../src/shared/queries.ts"
import { App } from "./App.ts"
import { AppRoute } from "./routes.ts"
import { AuthedHttpClient, Session } from "./session.ts"

const props = Effect.gen(function*() {
  const { stack } = yield* RouterStack.props(AppRoute)
  const session = yield* Session
  return { stack, signedIn: Option.isSome(yield* session.current) }
})

// The shared Queries and Commands (../../src/shared), over an HTTP client that sends the session token.
const Root = App.pipe(Component.provide(VaultLayer.pipe(Layer.provide(AuthedHttpClient))))

NativeApp.register(
  NativeApp.mount(Root, props).pipe(
    Layer.provide(NativeRouter.layer({ routes: AppRoute, prefixes: ["vault://"] })),
    Layer.provideMerge(Session.layer)
  )
)
