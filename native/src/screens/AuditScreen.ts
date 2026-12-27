import { ActivityIndicator, Appearance } from "@effect/ui-native/kit"
import * as Native from "@effect/ui-native/Native"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Router, UiSchema } from "effect/ui"
import { formatTime } from "../../../src/shared/domain.ts"
import { AuditLogic, AuditMessage, filterAudit } from "../../../src/shared/logic/audit.ts"
import { Empty, inputStyle, mono, palette, rowStyle, Screen, Section } from "../ui.ts"

const NativeMessage = UiSchema.TaggedEnum({ ChangedScheme: { dark: Schema.Boolean }, PressedBack: {} })

export const AuditScreen = Native.component(AuditLogic, {
  message: NativeMessage,
  model: Schema.Struct({ dark: Schema.Boolean })
}).make({
  init: () => ({ dark: false }),
  subscriptions: () => [Appearance.onChange((scheme) => NativeMessage.ChangedScheme({ dark: scheme === "dark" }))],
  update: {
    ChangedScheme: ($, { dark }) => $.evolve({ dark }),
    PressedBack: ($) => $.run(Router.Back.make({}).pipe(Command.asNoop))
  },
  view: (h, model) => {
    const c = palette(model.dark)
    return Screen(
      h,
      c,
      { title: "Audit log", back: { label: "Vault", onPress: NativeMessage.PressedBack() } },
      h.view.style({ paddingHorizontal: 16, paddingBottom: 12 }).children(
        h.input
          .value(model.filter)
          .placeholder("Filter by who, action or secret")
          .prop("autoCapitalize", "none")
          .prop("autoCorrect", false)
          .prop("clearButtonMode", "while-editing")
          .style(inputStyle(c))
          .on("input", ({ value }) => AuditMessage.ChangedFilter({ text: value }))
      ),
      h.scroll.style({ flex: 1 }).children(
        AsyncResult.match(h.queries.audit, {
          onInitial: () => h.view.style({ paddingVertical: 40 }).children(ActivityIndicator(h, {})),
          onFailure: () => Empty(h, c, "Couldn't load the audit log", "Check your connection and try again."),
          onSuccess: ({ value }) => {
            const entries = filterAudit(value, model.filter)
            if (value.length === 0) return Empty(h, c, "Nothing logged yet", "Reads, writes, logins and token changes show up here.")
            if (entries.length === 0) return Empty(h, c, `Nothing matches "${model.filter.trim()}"`, "Try part of an email, an action or a project.")
            return Section(
              h,
              c,
              null,
              ...entries.map((e, i) =>
                h.view
                  .key(`${e.at}-${i}`)
                  .style({ ...rowStyle(c, i === entries.length - 1), flexDirection: "column", alignItems: "stretch", gap: 3 })
                  .children(
                    h.view.style({ flexDirection: "row", justifyContent: "space-between", gap: 8 }).children(
                      h.text.style({ fontSize: 15, fontWeight: "600", fontFamily: mono, color: c.fg }).children(e.action),
                      h.text.style({ fontSize: 12, color: c.muted }).children(formatTime(e.at))
                    ),
                    e.project === null
                      ? h.view
                      : h.text.style({ fontSize: 14, fontFamily: mono, color: c.fg }).children(`${e.project}/${e.name ?? "*"}`),
                    h.text.style({ fontSize: 13, color: c.muted }).prop("numberOfLines", 1).children(e.actor)
                  )
              )
            )
          }
        })
      )
    )
  }
})
