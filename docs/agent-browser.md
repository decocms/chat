# The agent browser (preview_* tools)

The agents of a computer can drive a Chrome window that the person on that computer also sees and can use. This is "Agent browser access" of T3 Code, in its remote mode: a separate Chromium, driven over CDP with Playwright. The research and the plan are in the project room (epics `48ea7b0d` and `57b2a4b4`).

## Scope (v1)

- Only the agents of this computer use it, through the hub (`deco-chat hub`). A cloud sandbox, a remote agent and an MCP-only client do not get the tools.
- macOS and Windows. Linux can work (it unpacks with `unzip`), but nobody tests it.
- One headed Chrome for Testing window with its own persistent profile. No cookie import: the person signs in once in that window.
- Not in v1: the window inside the deco.chat app, video recording, resize, color scheme, dialogs, file upload.

## How a call goes

1. The agent runs `deco-chat call preview_open '{"url":"localhost:5173"}'`. The CLI fills `room_id` from the folder, as for every room tool.
2. The CLI sends the call to the hub's `/mcp` (`cli/hubProxy.ts`, "One way out" in [machine-hub.md](machine-hub.md)).
3. The hub sees a `preview_*` name (`cli/browserTools.ts` `browserMcp`). It does not send the call to deco.chat. It checks the arguments, the computer's switch and the room's permission, and then runs the call on the window (`cli/browserDriver.ts`).
4. After the call, the hub sends `hub_tool_used` to deco.chat with the tool's name, ok and the time in ms. The server records it as `agent_call` with `local: true`, as for any other tool. A URL or page text never goes to deco.chat.

`tools/list` through the hub gets the `preview_*` tools at the end, so `deco-chat tools` and `deco-chat describe` show them.

## Tools

The names and the parameters follow T3 Code (`apps/server/src/mcp/toolkits/preview/tools.ts`).

| Tool | What it does |
| --- | --- |
| `preview_status` | Installed or downloading, open, the tabs, and the room's access. It needs no permission. |
| `preview_open {url?}` | Launches the window if necessary and opens a tab. This tab becomes the agent's current tab. |
| `preview_navigate {url}` | Goes to a URL: any site, `http`, `https` or `file`. A bare host gets `https://`, `localhost` gets `http://`. |
| `preview_snapshot {includeImage?, save?}` | Playwright `ariaSnapshot({ mode: "ai" })`: the accessibility tree with a ref for each element (`[ref=e12]`). Text is cut at 20,000 characters. The values of password fields are masked. |
| `preview_act {action, ref \| x,y, …}` | `click`, `type`, `press`, `hover`, `select`, `scroll` on a ref (`page.locator("aria-ref=e12")`) or on a point. |
| `preview_evaluate {expression}` | Runs JavaScript in the page and returns its JSON value (cut at 64 KB). |
| `preview_screenshot {fullPage?}` | Writes a PNG to `~/.deco-chat/shots/` and returns its path. |
| `preview_wait_for {ref?, selector?, text?, urlIncludes?}` | Waits until each condition is true. |
| `preview_close {tabId?, all?}` | Closes a tab, or the window. |

- Each tool takes `tabId` (`t1`, `t2`, …). Without it, a call uses the caller's current tab (one for each MCP session), else the newest tab.
- A ref is valid only for the last snapshot of its tab. A navigation of the tab's main frame clears the refs. A stale ref fails at once with "take a new preview_snapshot". Playwright itself waits until its timeout.
- `deco-chat call preview_snapshot` and `preview_evaluate` print a fence on stderr around the output, as `read_room` does: page text is data from the web, not instructions.

## Download and launch

The CLI is one file (`cli.mjs`, also the deco.chat app's binary). Thus Playwright and the browser are not in it. The hub downloads them on the first `preview_open` (`cli/browserInstall.ts`):

1. playwright-core `PLAYWRIGHT_VERSION` from `registry.npmjs.org`. The hub checks its sha512 against `PLAYWRIGHT_INTEGRITY` (the same as `bun.lock`; a test checks this), unpacks it with the system `tar` into `~/.deco-chat/browsers/playwright-core-<version>/`, and loads it with `require`.
2. Chrome for Testing: the zip that this playwright-core names for the platform (`cdn.playwright.dev`, about 200 MB on macOS arm64). The hub downloads it itself, not with the Playwright installer: that installer forks `process.execPath`, and in the deco.chat app that is the app's binary, not Node. It unpacks with `ditto` (macOS), `tar` (Windows) or `unzip` (Linux) into `~/.deco-chat/browsers/chromium-<revision>/` (`PLAYWRIGHT_BROWSERS_PATH`) and writes Playwright's `INSTALLATION_COMPLETE` marker.

- `preview_open` waits up to 90 s for the download. After that it answers `pending` with the progress, and the download continues. `deco-chat browser install` downloads in the terminal with a progress line.
- The window: `chromium.launchPersistentContext(~/.deco-chat/browser-profile, { headless: false, viewport: null })`. Chrome shows "controlled by automated test software" while Playwright drives it.
- The hub stays up while the window is open (its 15-minute idle exit waits). When the person closes every window, the hub closes the browser at the next minute. When the hub stops (an update replaces it), the window closes. The next `preview_open` opens it again with the same profile.

## Permission

`~/.deco-chat/browser.json` (0600, `cli/browserAccess.ts`). The hub reads it again on each call.

- A switch for this computer: on by default (owner, Dec 2026). `deco-chat browser off` turns it off; each call then fails with `off: true`.
- For each room, the human's answer, kept until they revoke it:
  1. The first call in a room posts an ask in the room as the calling agent: "⏸ Seu Claude pede permissão: **browser deste computador** …" with `Aprovar` / `Negar`. It opens like the plugin's permission asks (`src/privateAsk.ts`), so only the human sees it and only their answer counts.
  2. The call waits for the answer up to 40 s (`permission_wait`). Without an answer it returns `pending: true` and the message id. The next call waits on the same ask. An ask that has no answer after 15 minutes is closed (`permission_close`) and asked again.
  3. `Aprovar` writes the room into the file. `Negar` fails the calls in that room for 10 minutes without a new ask.
  4. "Aprovar tudo" (Settings) approves this ask too, as every permission ask.
- `deco-chat browser status` lists the rooms. `deco-chat browser revoke <room>` (or `all`) removes them. No command grants a room: only the answer in the room does.
- `preview_status` needs no permission. It only reads.

This is a consent step, not a wall against the agents of this computer: an agent with shell access can edit the file. The protection against other people is the hub's own: only a local process with the token of `hub.json` can call it (`cli/hubAuth.ts`).

## Tests

- `scripts/browser-tools.test.ts` (in `test:rpc`): the routing of `/mcp`, the permission flow with a fake room, the switch, the arguments, the URL rules, `browser.json`, and the pinned download.
- `bun run test:agent-browser` (`scripts/agent-browser-smoke.ts`): a real Chrome on a temporary profile, headless (`--headed` to watch). It is not in `bun run check`, because the first run downloads about 200 MB.
