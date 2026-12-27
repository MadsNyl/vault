import { Schema } from "effect"
import { Route } from "effect/ui"

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Project: Route.make("/p/:project", { params: { project: Schema.String } }),
  Tokens: Route.make("/tokens"),
  Audit: Route.make("/audit")
})
