import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { Component, Router } from "effect/ui"
import { BrowserHost, BrowserRouter } from "effect/ui/html"
import { VaultLayer } from "#shared/queries"
import { App } from "./App.ts"
import { AppRoute } from "./routes.ts"
import "./styles/tailwind.css"

// Every page's Queries and Commands come from one shared layer, so the root provides it once.
const Root = App.pipe(Component.provide(VaultLayer))

const Main = BrowserHost.mount(Root, Router.props(AppRoute), document.getElementById("app")!).pipe(
  Layer.provide([BrowserRouter.layer({ routes: AppRoute }), FetchHttpClient.layer])
)

Layer.launch(Main).pipe(Effect.runFork)
