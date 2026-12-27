import { Image, SafeArea } from "@effect/ui-native/kit"
import * as Native from "@effect/ui-native/Native"
import { Effect, Schema } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import icon from "../../assets/icon.png"
import { logIn, Session } from "../session.ts"
import { palette, PrimaryButton } from "../ui.ts"

const LoginMessage = UiSchema.TaggedEnum({
  PressedLogin: {},
  Finished: { error: Schema.NullOr(Schema.String) }
})

/** Runs the in-app Google login; a success saves the session, which swaps this screen for the app. */
class LogIn extends Command.Service<LogIn>()("vault-native/LogIn", { args: {}, success: LoginMessage }) {
  static readonly layer = this.toLayer(Effect.gen(function*() {
    const session = yield* Session
    return () =>
      logIn.pipe(
        Effect.provideService(Session, session),
        Effect.map((r) => LoginMessage.Finished({ error: r._tag === "Failed" ? r.reason : null }))
      )
  }))
}

export const LoginScreen = Native.component({
  name: "LoginScreen",
  props: Schema.Struct({ dark: Schema.Boolean }),
  model: Schema.Struct({ error: Schema.NullOr(Schema.String) }),
  message: LoginMessage
}).make({
  init: () => ({ error: null }),
  update: {
    PressedLogin: ($) => $.evolve({ error: null }).run(LogIn.make({})),
    Finished: ($, { error }) => $.evolve({ error })
  },
  view: (h, model) => {
    const c = palette(h.props.dark)
    return SafeArea(h).style({ flex: 1, backgroundColor: c.bg }).children(
      h.view.style({ flex: 1, justifyContent: "center", paddingHorizontal: 28, gap: 28 }).children(
        h.view.style({ alignItems: "center", gap: 14 }).children(
          Image(h, { source: icon }).style({ width: 72, height: 72, borderRadius: 18 }),
          h.text.style({ fontSize: 30, fontWeight: "700", color: c.fg, letterSpacing: -0.5 }).children("Vault"),
          h.text.style({ fontSize: 16, color: c.muted, textAlign: "center" }).children(
            "Secrets for madsnylund.no projects. Sign in with your Google account."
          )
        ),
        PrimaryButton(h, c, "Continue with Google", LoginMessage.PressedLogin(), h.isRunning(LogIn)),
        model.error === null
          ? h.view
          : h.text.style({ fontSize: 14, color: c.danger, textAlign: "center" }).children(model.error)
      )
    )
  }
}).pipe(Component.provide(LogIn.layer))
