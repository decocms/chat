# Folder map

If you add, move or delete a top-level folder, update this file in the same commit.

## Server

| Folder                  | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/`                  | The Worker and its Durable Objects. `index.ts` (routes, D1 schema), `book.ts` (room), `docroom.ts` (document), `person.ts` (person), `agent.ts` (agent tools at `/mcp`), `api.ts` (typed API routes), `auth.ts` and `connect.ts` (sign-in and OAuth). One file for each other subsystem, named after it.                                                                                                                                                                                                                                                                                                                         |
| `shared/`               | Code that the server and the browser both use: zod schemas, wire types, commands, events. No backend imports. `shared/replica/` is the room replica that the browser and the CLI share. `shared/state/` is the pure part of the state module: the facts and the reads of the lists and the badges (see [architecture.md](architecture.md), "The state module"). `shared/refs/` is who a message mentions: the only place with a mention regex (`parse.ts`) and the agent labels and full forms (`format.ts`), the name-collision checks (`collide.ts`); `bun scripts/mention-regex-check.ts` fails on a mention regex elsewhere. |
| `packages/server-only/` | The `server-only` marker. The browser build stops if a module imports it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## Browser

| Folder                               | Contents                                                                                                                                                                                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web/`                               | The browser app. `index.html` is the one shell (the app and the sign-in pages). It loads `main.ts`.                                                                                                                                                                               |
| `web/app/`                           | Code that all features use: the room store and connection, the transport, the panel and sidebar types.                                                                                                                                                                            |
| `web/features/`                      | One folder for each feature of the app (chat, documents, apps, agents, home, …). `web/features/state/` is the state module: the account's copy, the store and the intents (every read of the app goes through its `read` and `readRoom`, and every red number reads its `badge`). |
| `web/lib/studio/`                    | Design-system components, ported from deco Studio.                                                                                                                                                                                                                                |
| `web/lib/components/`, `web/lib/ui/` | Shared app components.                                                                                                                                                                                                                                                            |
| `web/lib/client/`                    | The typed API client (`hc<AppType>`).                                                                                                                                                                                                                                             |
| `web/build/`                         | Vite plugins: client boundary, chunk diagnostics, lazy chunk list, development proxy.                                                                                                                                                                                             |
| `web/styles/`                        | `tailwind.css`, the only authored stylesheet of the app.                                                                                                                                                                                                                          |
| `web/dev/`                           | Development pages: the component gallery (`gallery.html`, not in `dist/`; `bun run build:gallery` builds it into `dist-gallery/` for the browser tests) and the design-system stories (`design-system.html`).                                                                     |
| `web/app-document/`                  | The host for app documents.                                                                                                                                                                                                                                                       |
| `web/service-worker/`                | Web push code. Builds to `dist/sw.js`.                                                                                                                                                                                                                                            |
| `mcp-app/`                           | The admin MCP app UI. Builds to `dist-mcp/`.                                                                                                                                                                                                                                      |

### Browser features

| Folder | Contents |
|---|---|
| `web/features/account/` | Manages account preferences, sign-out, and device locks. |
| `web/features/agents/` | Shows agent status and provides room controls for setup, permissions, and agent selection. |
| `web/features/app-navigation/` | Draws the room rail, Inbox links, search dialog, and account menu. |
| `web/features/application/` | Runs the app shell and coordinates rooms, the Inbox, and personal updates. |
| `web/features/apps/` | Lists room apps, hosts their frames, and connects app tools to the browser. |
| `web/features/auth/` | Shows sign-in, access, and consent pages and handles their navigation. |
| `web/features/call/` | Starts and joins calls, manages media, and shows call controls. |
| `web/features/chat/` | Draws messages, attachments, reactions, and call notices and handles message edits. |
| `web/features/chat-interactive/` | Draws interactive message cards, charts, choices, and permission requests. |
| `web/features/chat-viewport/` | Controls the visible message window, scroll position, and jumps to messages. |
| `web/features/composer/` | Edits and sends messages with drafts, attachments, emoji, polls, and dictation. |
| `web/features/decisions/` | Shows the decisions recorded in a room. |
| `web/features/deferred-view/` | Loads views on demand and handles load failures after an app update. |
| `web/features/documents/` | Shows room documents, diagrams, and embedded apps and manages document sessions. |
| `web/features/download/` | Detects the device platform and shows the installer options. |
| `web/features/file-viewer/` | Opens room files and provides version, source, and zoom controls. |
| `web/features/files/` | Lists room files and filters them by type and folder. |
| `web/features/forward/` | Lets people select messages and send them to another conversation. |
| `web/features/home/` | Shows conversations and room previews and tracks live updates for the home view. |
| `web/features/hooks/` | Lists room bots, manages incoming webhooks, and shows bot labels and images. |
| `web/features/link-preview/` | Loads and shows previews for posts from X. |
| `web/features/navigation/` | Saves recent rooms and threads for the sidebar and search dialog. |
| `web/features/notifications/` | Manages device alerts, sounds, and unread indicators on the app badge and tab. |
| `web/features/onboarding/` | Guides new users through profile setup, room selection, and the app tour. |
| `web/features/optimistic/` | Classifies command results and tracks local changes until the server confirms them. |
| `web/features/people/` | Lists room members and manages invitations and company access. |
| `web/features/pins/` | Shows pinned room items and opens their previews. |
| `web/features/profile/` | Shows people and agent profiles, with profile settings and agent status cards. |
| `web/features/pwa/` | Registers the service worker and manages app installation and device notification setup. |
| `web/features/reminders/` | Lists room reminders and manages their schedules and enabled state. |
| `web/features/rich-text/` | Renders Markdown, code, links, mentions, and room file references. |
| `web/features/room-cache/` | Stores room snapshots in IndexedDB so a room can open from local data. |
| `web/features/room-layout/` | Positions room panes and manages resizing, focus, and layout history. |
| `web/features/room-scope/` | Creates feature sessions for one room connection and closes them when the room changes. |
| `web/features/room-shell/` | Assembles the room header, conversation, side panes, and phone navigation. |
| `web/features/room-sidebar/` | Shows the thread list, room actions, and agent presence beside the conversation. |
| `web/features/rooms/` | Manages room list updates, avatars, and badges for unread items and calls. |
| `web/features/root-room/` | Opens and resumes room sessions, fetches message pages, and tracks typing indicators. |
| `web/features/rum/` | Collects browser errors, Web Vitals, navigation timings, and signs of unclean exits. |
| `web/features/sandboxes/` | Manages cloud agents, setup logs, credentials, and terminal sessions. |
| `web/features/tasks/` | Shows room and thread tasks and provides controls to change their status. |
| `web/features/user-center/` | Shows agent requests and account notices and lets people answer permission requests. |
| `web/features/waits/` | Calculates unread and action badges and tracks local changes when people mark items done. |
| `web/features/ws-me-dataflow/` | Selects the personal WebSocket data path and handles fallback to the room connection. |

## Public files

| Folder                                                | Contents                                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `public/`                                             | Static files. The build copies them into `dist/`, which the Worker serves.          |
| `public/pt/`, `public/en/`                            | Public pages in each language. Some are generated (see [workflow.md](workflow.md)). |
| `public/fonts/`, `public/vendor/`, `public/licenses/` | Third-party files and their licenses.                                               |
| `public/llms.txt`                                     | Setup instructions for any agent. Keep it the same as the tools and the plugin.     |

## Tools and clients

| Folder            | Contents                                                                                                                                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `recorder/`       | The call recorder: a Worker of its own (`src/index.ts`) and its container (`container/`), a browser that joins a call and sends the recording to Grain.                                                                                       |
| `cli/`            | The `deco-chat` CLI (`deco-chat.ts`), its room replicas on disk (`replicaStore.ts`), and its npm package.                                                                                                                                     |
| `claude-plugin/`  | The Claude Code plugin `deco-chat`: hooks, the `deco-chat` skill, the `/deco-chat:setup` and `/deco-chat:listen` commands.                                                                                                                    |
| `herdr-plugin/`   | The herdr plugin. It opens one Claude Code for each room.                                                                                                                                                                                     |
| `.claude-plugin/` | The plugin marketplace file.                                                                                                                                                                                                                  |
| `og/`             | HTML that makes `public/og.png`, `public/og-download.png` (`download.html`; with `?lang=en` the `-en` file), the icons (`icon.html` with the lime square, `icon-splash.html` without it, for the Android splash) and `public/email-logo.png`. |

## Documents

| Folder  | Contents                                                                                                                                                                                                                   |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/` | Architecture, stack, workflow, design (layout) rules, writing rules, this map, `agents_deliberate_decisions.md` (the log of agent decisions for human review), and `machine-hub.md` (a proposal for machines and the hub). |

## Scripts and tests

| Folder              | Contents                                                                                                                                                                                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/`          | Checks, tests, benchmarks and generators. `*.test.ts` = `bun test`. `*-check.ts` = a check against local development. `*-browser.ts` = a Playwright test.                                                                                                            |
| `scripts/evidence/` | The before-and-after check of the web app: two builds, the same scripts, one report (see [evidence.md](evidence.md)). Only GitHub CI runs it.                                                                                                                        |
| `scripts/data/`     | Data files that checks and browser tests read: font digests (`font-assets.json`), Studio design tokens and reference (`studio-*.json`), and the findings that Svelte Doctor still has in `web/` (`svelte-doctor/`, see [workflow.md](workflow.md), "Svelte Doctor"). |
| `scripts/fixtures/` | Test data.                                                                                                                                                                                                                                                           |
| `.github/`          | CI workflows and the shared setup action.                                                                                                                                                                                                                            |

## Root files

| File             | Contents                                           |
| ---------------- | -------------------------------------------------- |
| `AGENTS.md`      | Global rules for agents.                           |
| `README.md`      | The project for humans, and the security model.    |
| `wrangler.jsonc` | Worker configuration: bindings, variables, routes. |
