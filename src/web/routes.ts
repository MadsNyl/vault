import { Schema } from "effect"
import { Route } from "effect/ui"

export const AppRoute = Route.union({
  Index: Route.make("/"),
  Project: Route.make("/p/:project", { params: { project: Schema.String } }),
  Tokens: Route.make("/tokens"),
  Audit: Route.make("/audit"),
  NotFound: Route.make("/*")
})
export type AppRoute = typeof AppRoute.Type
