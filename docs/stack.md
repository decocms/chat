# Technology stack

## Runtime

| Item                     | Use                                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| Cloudflare Workers       | All server code. Configuration in `wrangler.jsonc`.                                                       |
| Durable Objects (SQLite) | `Book` (room), `DocRoom` (document), `Person` (person).                                                   |
| D1, R2, KV               | Shared index, files, OAuth. See [architecture.md](architecture.md).                                       |
| Workers AI               | Speech-to-text (`@cf/openai/whisper-large-v3-turbo`). Text to speech for the deco pager (`@cf/deepgram/aura-2-en`). |
| Realtime SFU             | Voice, camera and screen share in a room's call (`src/calls.ts`). No SDK: the Worker calls its HTTPS API. |
| Email Sending            | Invites and mention emails.                                                                               |
| OpenRouter               | Text models and Jev (`MODEL_*` variables).                                                                |

## Languages and libraries

| Area              | Libraries                                                                                                                                                                                                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server            | TypeScript, Hono, zod, `@cloudflare/workers-oauth-provider`, `y-durableobjects`, Vercel AI SDK                                                                                                                                                                                                                                               |
| Browser           | Svelte 5, TypeScript, Vite, Tailwind CSS 4, bits-ui, tailwind-variants, @dnd-kit/svelte (drag to sort)                                                                                                                                                                                                                                       |
| Document editor   | CodeMirror 6, Yjs, y-codemirror.next, y-websocket (`web/features/documents/`)                                                                                                                                                                                                                                                                |
| Call              | `@sapphi-red/web-noise-suppressor` 0.4.2 (MIT): RNNoise in an AudioWorklet, takes the noise around the person out of the microphone before it goes to the call. It loads when a person joins a call with the noise suppression on (300 KB of WebAssembly).                                                                                   |
| Call              | `@mediapipe/tasks-vision` 1.2.3 (Apache 2.0): finds the person in the camera's picture for the background blur. It loads only when a person turns the blur on.                                                                                                                                                                               |
| Usage numbers     | `@decocms/blocks`, only `@decocms/blocks/analytics/client`: page views, page speed and counts with no content, to Deco Analytics (`web/features/analytics/`). It also installs `react`, which is not in the bundle. |
| Terminal          | xterm.js 5.5.0 and addon-fit 0.10.0 (licenses in `public/licenses/`)                                                                                                                                                                                                                                                                         |
| CLI terminals     | `@xterm/headless` 5.5.0 (MIT), bundled in the CLI: the screen of each agent terminal that the runner hosts itself (`cli/nativeTerminals.ts`, when there is no `hc` on PATH).
| The deco.chat app | [decocms/chat-desktop](https://github.com/decocms/chat-desktop) (Rust, eframe/egui; its own `Cargo.lock`), built and released there (its `release.yml`). Packaging there: WiX 5.0.2 (`dotnet tool`) for the `.msi`, appimagetool 1.9.1 (SHA-256 pinned) for the AppImage, `dpkg-deb` for the `.deb`. None is a dependency in `package.json`. |

## Type safety and RPC

- Write all code in TypeScript. The code is type-safe from end to end: server, wire and browser.
- All communication between the browser and the server goes through typed RPC. Do not use other kinds of requests.
  - HTTP: Hono RPC. Add the route to `src/api.ts` with a zod schema from `shared/schemas.ts`. The browser calls it through `hc<AppType>` (`web/lib/client/api.ts`).
  - WebSockets (`/ws/:id`, `/ws-me`): JSON-RPC 2.0, with a small helper in `shared/jsonRpc.ts`. Do not add an RPC library.
    - The code uses typed tagged messages (`{ t: "doc.get", epic }`). The schemas are in `shared/commands.ts`, `shared/events.ts` and `shared/person.ts`. On the wire, `method` is `t` and `params` is the other fields.
    - A command that needs an answer is a request (`id`). The server sends one response: `result`, or `error` with a reason.
    - A command without an answer, and each event that the server pushes, is a notification (no `id`).
    - Each side validates the other side's messages.
    - The CLI hub (`deco-chat listen`) connects to `/mcp?wire=jsonrpc` and gets JSON-RPC too. A CLI before 1.6.21 connects to `/mcp` and gets the old tagged JSON (`{ t, ... }`). Keep that legacy path until old CLIs are gone.
  - Document text: the Yjs protocol on `/yjs/:name`. This is the only channel to our server that is not RPC.
- Do not call `fetch` directly from the browser app.
- Usage numbers are the exception. `@decocms/blocks/analytics/client` sends them to analytics.decocms.com, another service (`web/features/analytics/`).
- Do not use `any`, and do not use a type cast to hide a type error.

## Frontend

- The browser app is Svelte 5 with shadcn-svelte components (`components.json`). The design system is a port of deco Studio (`@decocms/ui`) into `web/lib/studio/`.
- Before you make a component, look in `web/lib/studio/`, `web/lib/components/` and the feature folder. Use an existing component if possible.
- Arrange components by atomic design: atoms, then molecules, then organisms. An atom does not import a molecule. A molecule does not import an organism. The stories in `web/dev/design-system/stories/` use the same levels (`atoms-*`, `molecules-*`, `organisms-*`).
- Style components only with Tailwind CSS v4 utility classes. The classes have no prefix (`bg-card`, `md:flex`). Use `tailwind-variants` (`tv`) for variants.
- The only authored stylesheet is `web/styles/tailwind.css`. Put design tokens and `@font-face` rules there.
- Do not write other CSS: no `<style>` blocks, no CSS files, no inline `style` for design.
- Do not load external CSS. The only exception is CSS that a dependency ships (for example `@xterm/xterm/css/xterm.css`). Import it in `tailwind.css`.
- Use theme tokens for colors (`bg-background`, `text-muted-foreground`, `border-border`, …). Do not use hard-coded colors (`#hex`, `bg-[#…]`, palette colors such as `bg-red-500`). If no token has the correct meaning, add a token to `tailwind.css`, for light and dark.
- Use the built-in tokens of the theme before hard-coded values: breakpoints (`md`), spacing (`p-4`, `gap-2`), sizes (`size-8`), radius (`rounded-lg`), font sizes (`text-sm`) and shadows. Use an arbitrary value (`p-[13px]`, `text-[28px]`) only if no token can do it. If you need the same arbitrary value in two places, add a token to `tailwind.css`.
- Draw icons only with `Icon.svelte`: `<Icon icon="pencil-01" />`. The prop type is `IconName`, the Untitled UI name in kebab case.
  - All icons are in one static sprite, `web/lib/studio/icons.svg`. Vite gives it a hashed name in `dist/assets/`, so the browser caches it for one year.
  - A `<use>` to the sprite works only on the origin of the app. An icon in an iframe or an email must have its own inline SVG.
  - To add an icon, copy its path from `@untitledui/icons` into `icons.ts`. Then run `bun scripts/icon-sprite.ts`.
  - Import only the type from `icons.ts` (`import type { IconName }`). `bun run check:icons` fails on a value import.
- Give each clickable element `cursor-pointer`. Give it `cursor-not-allowed` when it is disabled.

## Screen sizes

- The app has two layouts: mobile and desktop. The theme has one breakpoint token, `md` (`--breakpoint-md: 901px` in `web/styles/tailwind.css`). The theme removes all other breakpoint tokens.
  - Mobile: width 900px or less. Use `max-md:`.
  - Desktop: width 901px or more. Use `md:`.
- Do not write a pixel breakpoint (`max-[900px]:`, `min-[901px]:`, other `max-[…]`/`min-[…]`). Do not use `sm:`, `lg:` or `xl:`.
- In TypeScript, use `MOBILE_QUERY` from `web/lib/breakpoints.ts` for `matchMedia` and `MediaQuery`. Do not write a width media query as a literal.
- To move the breakpoint, change `--breakpoint-md` and `MOBILE_QUERY` together.
- `bun run check:guidelines` fails on each of these violations.
- If a layout must change inside the desktop width, use a container query (`@container`) or an automatic grid (`grid-cols-[repeat(auto-fill,minmax(250px,1fr))]`). Do not add a breakpoint.
- When you design a new UI, design the mobile layout and the desktop layout together. Show both in the plan, and test both (390px and 1440px wide).

## Tools

- Bun 1.4.4 (pinned by `packageManager` in `package.json`). Use `bun` and `bunx`.
- TypeScript 7 (`@typescript/native`) checks the server. TypeScript 6 and `svelte-check` check the browser.
- ESLint with the Svelte team's recommended rules (`eslint-plugin-svelte`) checks the Svelte files in `web/` (`bun run check:svelte-lint`, part of `check:ci`). It has no baseline. Correct each finding. Do not turn a rule off, ignore a file or write an `eslint-disable` comment.
  - Our own rule `local/bare-rune` (`scripts/bare-rune-rule.ts`) fails on a rune name that is not called, for example `const state = $derived(x.session); const view = $derived($state);`. Svelte reads `$state` as the rune there, not as the store, and the built code throws a ReferenceError. Give the variable a name that is not the name of a rune.
- Svelte Doctor 0.4.4 (`svelte-doctor`, Apache 2.0, exact version) checks `web/` with every rule, and with knip for the dead code. It runs only in the checks. See [workflow.md](workflow.md), "Svelte Doctor".
- Tests: `bun test`, happy-dom, Playwright (Chromium), axe-core.
- Prettier formats only the files in `format:check`. Most of `src/` has its own format. Do not reformat those files.

## Rules for dependencies

1. Add a dependency only if the platform or the code cannot do it in a small amount of work.
2. Pin the exact version for browser and security code.
3. Do not add a dependency that the browser bundle does not need into the browser.
4. Record each new dependency in `agents_deliberate_decisions.md`.

## Third-party assets

| Asset                                                                                                | Source and license                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `public/fonts/studio/InterVariable*.woff2`                                                           | Inter, SIL Open Font License 1.1. Keep `Inter-LICENSE.txt`.                                                                                                                                                                                                                                                        |
| `public/fonts/studio/CommitMono-*.woff2`                                                             | Commit Mono, SIL Open Font License 1.1. Keep `CommitMono-LICENSE.txt`.                                                                                                                                                                                                                                             |
| `web/lib/studio/icons.ts`                                                                            | Untitled UI icons, MIT, from `@untitledui/icons` 0.0.23 (`d` of each path, copied, not a dependency). Names that start with `app-` are our own drawings.                                                                                                                                                           |
| `public/vendor/mediapipe/selfie_multiclass_256x256.tflite`                                           | MediaPipe selfie multiclass (float32), Apache 2.0, from https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite (2026-11-25, 16371837 bytes, SHA-256 `c6748b12…e0e0`). License in `public/licenses/`.                            |
| `web/lib/studio/icons.ts`: `microphone-off-01`, `monitor-01`, `video-recorder`, `video-recorder-off` | Untitled UI icons 0.0.23, MIT, copied as the other icons.                                                                                                                                                                                                                                                          |
| `web/features/composer/emojiData.json`                                                               | emojibase-data 18.0.0, MIT (names from Unicode CLDR), from https://cdn.jsdelivr.net/npm/emojibase-data@18.0.0/ (`en/data.json`, `pt/compact.json`, `en/shortcodes/iamcal.json`, SHA-256 in `scripts/emoji-catalog.ts`). `bun scripts/emoji-catalog.ts` writes it. Not a dependency. License in `public/licenses/`. |
| `scripts/data/font-assets.json`                                                                      | Source URL, size and SHA-256 of each font. The file names contain a digest prefix. Do not change a font without a new name.                                                                                                                                                                                        |
| `scripts/fixtures/entities/whatwg-entities.json`                                                     | WHATWG HTML named character references, from https://html.spec.whatwg.org/entities.json (2026-11-14, 145897 bytes, SHA-256 `d741d877…62e6`). Test data only. Do not reformat it. A test checks its digest.                                                                                                         |
| herdr-core (`hc`) 0.1.22 in the deco.chat app (decocms/chat-desktop)                                 | herdr-core, Apache 2.0, from https://releases.herdr.dev/core/0.1.22/. chat-desktop's `scripts/bins.ts` downloads it and checks the SHA-256 of each archive (from the release's `manifest.json`). Its LICENSE and THIRD-PARTY-NOTICES come from the same archive; the bundle has them in `licenses/herdr-core/`.    |
