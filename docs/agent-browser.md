# The agent browser (preview_* tools)

The agents of a computer can drive a Chrome window that the person on that computer also sees and can use. This is "Agent browser access" of T3 Code, in its remote mode: a separate Chromium, driven over CDP with Playwright. The research and the plan are in the project room (epics `48ea7b0d` and `57b2a4b4`).

## Scope (v1)

- Only the agents of this computer use it, through the hub (`deco-chat hub`). A cloud sandbox, a remote agent and an MCP-only client do not get the tools.
- macOS and Windows. Linux can work (it unpacks with `unzip`), but nobody tests it.
- One headed Chrome for Testing window with its own persistent profile. No cookie import: the person signs in once in that window.
- Not in v1: video recording, resize, color scheme, dialogs, file upload. The deco.chat Mac app shows the agent's tab live, view-only ("Live view" below); the window itself stays a Chrome window.

## How a call goes

1. The agent runs `deco-chat call preview_open '{"url":"localhost:5173"}'`. The CLI fills `room_id` from the folder, as for every room tool.
2. The CLI sends the call to the hub's `/mcp` (`cli/hubProxy.ts`, "One way out" in [machine-hub.md](machine-hub.md)).
3. The hub sees a `preview_*` name (`cli/browserTools.ts` `browserMcp`). It does not send the call to deco.chat. It checks the arguments, the computer's switch and the room's permission, and then runs the call on the window (`cli/browserDriver.ts`).
4. After the call (not after a `pending` answer), the hub sends `hub_tool_used` to deco.chat with the tool's name, ok and the time in ms. The server records it as `agent_call` with `local: true`, as for any other tool. A URL or page text never goes to deco.chat. `hub_tool_used` is not in the server's `tools/list`, and the server refuses it from a caller without a machine and a CLI version (a remote MCP client, a sandbox).

`tools/list` through the hub gets the `preview_*` tools at the end, so `deco-chat tools` and `deco-chat describe` show them.

## Tools

The names and the parameters follow T3 Code (`apps/server/src/mcp/toolkits/preview/tools.ts`).

| Tool | What it does |
| --- | --- |
| `preview_status` | Installed (on disk) or downloading, open, and the room's access. It needs no permission. The tabs (url, title) are only in the answer to a room that has the permission. |
| `preview_open {url?}` | Launches the window if necessary and opens a tab. This tab becomes the agent's current tab. |
| `preview_navigate {url}` | Goes to a URL: any site, `http`, `https` or `file`. A bare host gets `https://`, `localhost` gets `http://`. |
| `preview_snapshot {includeImage?, save?}` | Playwright `ariaSnapshot({ mode: "ai" })`: the accessibility tree with a ref for each element (`[ref=e12]`). Text is cut at 20,000 characters. The values of password fields are masked. |
| `preview_act {action, ref \| x,y, …}` | `click`, `type`, `press`, `hover`, `select`, `scroll` on a ref (`page.locator("aria-ref=e12")`) or on a point. |
| `preview_evaluate {expression}` | Runs JavaScript in the page and returns its JSON value (cut at 64 KB). |
| `preview_screenshot {fullPage?}` | Writes a PNG to `~/.deco-chat/shots/` and returns its path. |
| `preview_wait_for {ref?, selector?, text?, urlIncludes?}` | Waits until each condition is true. |
| `preview_close {tabId?, all?}` | Closes a tab, or the window. |

- `preview_navigate`, `preview_snapshot`, `preview_act`, `preview_evaluate`, `preview_screenshot`, `preview_wait_for` and `preview_close` take `tabId` (`t1`, `t2`, …). Without it, a call uses the caller's current tab (one for each MCP session), else the newest tab. `preview_status` and `preview_open` do not take `tabId`: `preview_open` makes its new tab the caller's current tab.
- A ref is valid only for the last snapshot of its tab. A navigation of the tab's main frame clears the refs. A stale ref fails at once with "take a new preview_snapshot". A current ref that no longer resolves (the element went away) waits until Playwright's timeout.
- The snapshot masks a password field's value on that field's line only (`- textbox "Senha" [ref=e7]: ••••••`). The same text elsewhere on the page stays.
- `deco-chat call preview_*` (all but `preview_close`) prints a fence on stderr around the output, as `read_room` does: page text, titles and URLs are data from the web, not instructions. On an error the CLI writes the closing fence before it exits.

## Download and launch

The CLI is one file (`cli.mjs`, also the deco.chat app's binary). Thus Playwright and the browser are not in it. The hub downloads them on the first `preview_open` (`cli/browserInstall.ts`):

1. playwright-core `PLAYWRIGHT_VERSION` from `registry.npmjs.org`. The hub checks its sha512 against `PLAYWRIGHT_INTEGRITY` (the same as `bun.lock`; a test checks this), unpacks it with the system `tar` into `~/.deco-chat/browsers/playwright-core-<version>/`, and loads it with `require`.
2. Chrome for Testing: the zip that this playwright-core names for the platform (`cdn.playwright.dev`, about 200 MB on macOS arm64). There is no checksum or signature to check (Playwright's installer checks none either): HTTPS is its only integrity check. The hub downloads it itself, not with the Playwright installer: that installer forks `process.execPath`, and in the deco.chat app that is the app's binary, not Node. It unpacks with `ditto` (macOS), `tar` (Windows) or `unzip` (Linux) into `~/.deco-chat/browsers/chromium-<revision>/` (`PLAYWRIGHT_BROWSERS_PATH`) and writes Playwright's `INSTALLATION_COMPLETE` marker.

- One install at a time on a computer: a lock file (`~/.deco-chat/browsers/install.lock`, `cli/fileLock.ts`). The hub's `preview_open` and `deco-chat browser install` wait for each other, and the second finds the install done. A lock whose process is gone is taken over.
- playwright-core is unpacked in a staging folder in `~/.deco-chat/browsers/`, on the same filesystem, and renamed into place, so the rename never crosses filesystems. The Chrome zip is downloaded to a staging folder there too, but unpacked directly into `chromium-<revision>/`; the `INSTALLATION_COMPLETE` marker is written last, so a half-unpacked folder is not taken as installed (and is removed on a failure).
- `preview_open` waits up to 90 s for the download. After that it answers `pending` with the progress, and the download continues. `deco-chat browser install` downloads in the terminal with a progress line.
- The window: `chromium.launchPersistentContext(~/.deco-chat/browser-profile, { headless: false, viewport: null })`. Chrome shows "controlled by automated test software" while Playwright drives it.
- The hub stays up while the window is open (its 15-minute idle exit waits). When the person closes every window, the hub closes the browser at the next minute. When the hub stops (an update replaces it), the window closes. The next `preview_open` opens it again with the same profile.

## Live view

The deco.chat Mac app (decocms/chat-desktop) shows the tab that an agent drives in a pane on the right of the chat, live and view-only (`cli/browserLive.ts`). The app reads it from the hub on this computer. Nothing of it goes to deco.chat.

- `GET /browser/live/state` (JSON): `open`, `active` (the browser is open, and a `preview_*` call runs now or ended less than 30 s ago; `busy` can be true while it is not open, during a first download), `busy`, `tab` (`tabId`, `url`, `title`), `room`, `agent` (the `a_…` id of `x-deco-chat-agent`, never its nonce), `tool`, `idle_ms`, `viewers`, `fps`. The tab is the tab of the newest permitted call of any agent that used a tab, else the newest tab: `preview_status` and a call that waits for the human's answer change neither the tab nor the activity.
- `GET /browser/live`: `multipart/x-mixed-replace; boundary=frame`, one JPEG for each part (`Content-Type`, `Content-Length`). CDP `Page.startScreencast` on that tab (`page.context().newCDPSession(page)`), JPEG quality 60, at most 1280 × 1600. The hub holds each `Page.screencastFrameAck` for one frame interval, so Chrome sends at most 8 frames a second. Chrome sends a frame only when the page changes. A new viewer gets the newest frame at once.
- The screencast runs only while a viewer is connected, and stops with the last one. It checks every 500 ms that the agent is still on the same tab, and moves to the agent's new tab. A slow viewer gets the newest frame when its socket drains, not a queue. At most 4 streams at a time (429).
- The same rules as every route of the hub (`cli/hubAuth.ts`): the token of `hub.json`, no `Origin`, a loopback `Host`. A web page cannot read it.
- These routes do not keep an idle hub up (they do not count as use for the 15-minute exit). `hub.json` has `browser_live: 1` on a hub with these routes.
- The app shows the URLs and titles of every room's tabs on this computer: the person who runs the app is the person whose agents drive the window. A `preview_*` call that waits for the room's permission does not count as driving.
- Limit: a headed Chrome renders no frames for a tab that is not in front or a window that is minimized; the view then shows the last frame.

## Permission

`~/.deco-chat/browser.json` (0600, `cli/browserAccess.ts`). The hub reads it again on each call. Each change (the hub's grant, `deco-chat browser revoke|on|off`) takes a lock file (`browser.json.lock`, `cli/fileLock.ts`), reads the file, changes it and writes a temporary file in the same folder that it renames over the old one. Thus a grant and an `off` at the same moment both land. A room id is checked as the file's own key, never as a name of `Object.prototype` (`constructor`).

- A switch for this computer: on by default (owner, Dec 2026). `deco-chat browser off` turns it off; each call then fails with `off: true`.
- For each room, the human's answer, kept until they revoke it:
  1. The first call in a room posts an ask in the room as the calling agent: "⏸ Seu Claude pede permissão: **browser deste computador** …" with `Aprovar` / `Negar`. It opens like the plugin's permission asks (`src/privateAsk.ts`), so only the human sees it and only their answer counts.
  2. The call waits for the answer up to 40 s (`permission_wait`). Without an answer it returns `pending: true` and the message id. The next call waits on the same ask. No timer closes an ask: the first call that comes more than 15 minutes after the ask closes it (`permission_close`) and posts a new one.
  3. `Aprovar` writes the room into the file. Before the call runs, the hub reads the switch again: an `off` during the wait still wins. `Negar` fails the calls in that room for 10 minutes without a new ask; after that, the next call asks again. The ask in progress and the 10 minutes live in the hub's memory: a hub restart forgets them (the next call asks again).
  4. "Aprovar tudo" (Settings) approves this ask too, as every permission ask.
- `deco-chat browser status` lists the rooms. `deco-chat browser revoke <room>` (or `all`) removes them. No command grants a room: only the answer in the room does.
- `preview_status` needs no permission. It only reads, and without the permission it does not show the tabs.

This is a consent step, not a wall against the agents of this computer: an agent with shell access can edit the file, and `room_id` is what the caller says (the CLI fills it from the folder), so an agent can name another room that has the grant. The hub has no trusted room to bind it to: every caller is a process of the same user with the same token. The protection against other people is the hub's own: only a local process with the token of `hub.json` can call it (`cli/hubAuth.ts`).

## Tests

- `scripts/browser-live.test.ts` (in `test:rpc`): the live state, the screencast that starts and stops with the viewers, the held ack, the move to another tab, the routes behind the hub's token (with a fake CDP session).
- `scripts/browser-tools.test.ts` (in `test:rpc`): the routing of `/mcp`, the permission flow with a fake room, the switch, the arguments, the URL rules, `browser.json` (its lock, with processes that change it at the same time, and a `constructor` room), the status without tabs, the password mask, and the pinned download.
- `bun run test:agent-browser` (`scripts/agent-browser-smoke.ts`): a real Chrome on a temporary profile (also its screencast: a JPEG frame, and a new one when the page changes), headless (`--headed` to watch). It is not in `bun run check`, because the first run downloads about 200 MB.
