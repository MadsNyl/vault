# vault

Web UI for the secrets store (`../secrets`): log in with Google, browse projects,
reveal/copy, add, edit and delete secrets, manage agent tokens, read the audit log.
Effect 4.2 full stack: `effect/ui` + [effectcn](https://www.effectcn.com) in the browser,
`HttpApi` shared between browser and Worker, and an iPhone app on `@effect/ui-native`
(Expo) in `native/`. Live at https://vault.madsnylund.no, deployed by `../infra`
(`src/projects/vault.ts`) as one Cloudflare Worker + assets.

## Layout

- `src/shared/` — host-neutral, used by both the web app and `native/`:
  `domain.ts` (schemas, errors), `api.ts` (`VaultApi`), `queries.ts` (UiHttpApi
  Queries/Commands + `VaultLayer`), `logic/` (component logic via `Component.define(...).logic`).
- `src/web/` — browser host: `main.ts`, `App.ts` (shell, routes, login), `pages/`
  (views over the shared logic), `ui/` + `lib/cn.ts` (effectcn source, ours to edit),
  `styles/` (theme tokens; theme set on `<html data-theme>` in `index.html`).
- `src/server/` — Worker: `/api/*` implements `VaultApi` by forwarding to the
  secrets service (service binding `SECRETS`) with the session token from the
  HttpOnly `vault_session` cookie; `/auth/*` runs the login through the secrets
  service's Google flow (`WEB_RETURN_URLS` there must list our callback).
  Everything else is static assets (SPA fallback).

- `native/` — iPhone app (Expo SDK 58, a workspace of this repo). Screens in
  `src/screens/` finish the shared logic with `Native.component(Logic, …)`; `session.ts`
  holds the PKCE Google login (via the secrets service, return URL `vault://auth` or
  Expo Go's `exp://…`), the Keychain token (expo-secure-store) and the bearer HTTP client.

## Conventions

- Effect UI requires `exactOptionalPropertyTypes`; keep the tsconfig strict.
- New screen: logic in `src/shared/logic/`, view in `src/web/pages/` with
  `Html.component(Logic, { message, model })` for web-only additions (e.g. clipboard).
- Values are only fetched by `RevealSecret` (a Command, never cached); every reveal is audit-logged.
- Icons: Hugeicons free set (`@hugeicons/core-free-icons`, MIT) via `Icon(h, name)` in
  `src/web/icons.ts`; add an icon by importing it there and naming it in `icons`.
- Every query view has three states: a skeleton that copies the real layout
  (`TableSkeleton` with the page's `COLS`/`HEADERS`, so nothing shifts), an
  `EmptyState` with an icon, and an error `EmptyState`. Feedback for changes is a toast.
- Add effectcn components: `bunx --bun shadcn@4.23.1 add @effectcn/<name>` (always the `@effectcn/` prefix).

```sh
bun install        # hoisted node_modules (bunfig.toml): one `effect` for web and native
bun run dev        # UI on :5173, /api and /auth proxied to the deployed Worker
bun test           # Worker tests with a fake secrets service
bun run typecheck && bun run build
cd native && bunx expo start --lan   # open in Expo Go on the phone (same Wi-Fi)
cd native && bunx tsc --noEmit -p .
```

Shared logic can't take host-only props or queries; a native screen adds its own
model fields and subscriptions (e.g. the colour scheme) instead.

Installed app: built and signed on this Mac, not EAS. `cd native && bun run iphone`
(`scripts/install-iphone.sh`) runs prebuild (generates the gitignored `ios/`), pods,
a Release `xcodebuild` with automatic signing (team `HKMDB8HRBX`, bundle
`no.madsnylund.vault`) and installs on the phone with `devicectl` (USB, or Wi-Fi once
"Connect via network" is on). The team profile expires 2027-12-27; rebuilding renews it.
Not on the App Store.
