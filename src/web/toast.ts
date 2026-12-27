import { ToastProvider } from "effect/ui/kit"

// Web-only feedback. Pages answer the shared logic's success/failure messages
// with `$.send(ToastProvider, notify(...))`; the App draws the stack.

type Kind = "success" | "error" | "info"

/** Posts a toast. Reusing an `id` replaces the toast with that id. */
export const notify = (id: string, kind: Kind, title: string, description?: string) =>
  ({
    _tag: "RequestedAdd",
    toast: {
      id,
      title,
      type: kind,
      ...(description === undefined ? {} : { description }),
      ...(kind === "error" ? { timeout: 8000, priority: "high" as const } : {})
    }
  }) as const

export { ToastProvider }
