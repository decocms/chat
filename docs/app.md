# The deco.chat app

The deco.chat app keeps a computer connected to deco.chat with no terminal open, and shows your rooms in a window. Its menu bar (tray) menu shows who is signed in, the version, one line for updates of deco.chat itself, "Abrir o deco.chat", "Sair da conta" and "Sair". The app builds that menu and updates itself (chat-desktop's `AGENTS.md`, `src/tray_menu.rs` and `src/app_update.rs`). You turn the Claude of a room on or off in the web app or in the app's window. It runs on macOS, Windows and Linux.

## The app is decocms/chat-desktop

On every system (macOS from 1.10.14, Windows and Linux from 1.10.15) the app is the deco.chat desktop client, a native Rust app (egui, no browser engine) from [decocms/chat-desktop](https://github.com/decocms/chat-desktop) (public, MIT). Its `AGENTS.md` is the reference for the app itself; this file is about how this repo builds, installs and updates it. The Tauri shell that was here (`tray/`) is gone.

- The app's `src/tray.rs` runs the `deco-chat` next to its executable (`deco-chat.exe` on Windows) as `watch --app` (`watch --menu` before 1.11.x, which drew the menu that the CLI wrote). "Abrir o deco.chat" opens the app's window; an item under it, "Abrir no navegador", opens the web. Closing the window leaves the app in the menu bar. With `--menu-bar` (the macOS LaunchAgent, the Linux service) it starts in the menu bar only.
- Its version is the release's version (macOS: `CFBundleShortVersionString`; Windows and Linux: built in), which the app passes to the core as `DECO_CHAT_TRAY_VERSION`.
- macOS: the bundle id is `com.decocms.chat.desktop` (it was `com.decocms.chat.tray`). Everything else stays: `~/Applications/deco.chat.app`, the LaunchAgent `com.decochat.tray`, the CLI at `Contents/MacOS/deco-chat` ("One CLI on macOS"), `hc` beside it.
- Windows: the `.msi` installs it for the machine in `Program Files\deco.chat` (`deco-chat-desktop.exe`, `deco-chat.exe`, `hc.exe` and its `conpty\`) with a Start menu item. It keeps the Tauri app's MSI UpgradeCode, so it replaces a Tauri-era install. Room apps (HTML) open in WebView2 (Windows 11 has it; the `.msi` does not bring it). It does not start at login, as the Tauri app did not.
- Linux: the AppImage (and the `.deb`) carries no libraries: glibc 2.35 or newer, X11 or Wayland and OpenGL come from the system. The tray is a D-Bus StatusNotifierItem. Room apps (HTML) do not open there (no webview), the rest of the window does.
- On Windows and Linux the app has no notifications, no file picker for attachments (drag and drop works) and no single instance yet (see chat-desktop's `AGENTS.md`, "Known limits").

Since Dec 2026 each repo deploys itself (Dex): this repo deploys the web, the CLI (npm) and the plugins; decocms/chat-desktop builds and releases the app (its `.github/workflows/release.yml`, see "Release"). The app's version is chat-desktop's (`Cargo.toml`), not this repo's.

## How it works

The app builds its menu and does its updates. The deco-chat CLI (`cli/deco-chat.ts`) runs the agents.

1. The app starts the CLI binary `deco-chat` that is next to its executable (or its old name, in an app from before 1.10.2): `watch --app` (or `watch --menu`, its old name: when that CLI's `deco-chat help watch` does not name `--app` within 3 seconds, or with `DECO_TRAY_MENU=0`). It sets `DECO_CHAT_HERDR_DIR` to that folder, where the app ships `hc` (herdr-core).
2. `deco-chat watch` uses an installed `hc` first (the one that the Herdr app uses), else the `hc` that the app ships. It gives that path to the runner in `DECO_CHAT_HC`. If no `hc` starts, it stops with an error.
3. `deco-chat watch` runs the machine's runner as an internal child process. The server sends the runner the list of agents that must run on this computer (`src/desiredState.ts`). The runner opens each agent on the list in a herdr-core terminal `dc-<agent>-<launch>`, in the room's folder, and closes the terminals of agents that are not on the list. It never touches a Claude that you opened by hand. When the Herdr app is open, each terminal also shows in the app, in the space of its room: the space with the room's name, else the space that holds the room's folder, else a new space with the room's name (`cli/appSpace.ts`). Without the app, run `hc ls` and `hc attach <terminal>` to look at an agent. If the runner stops, `watch` starts it again after 15 seconds, or at once after an update of the CLI. Only one runner runs on a computer: a second one stops at once.
4. With `--app` the CLI has no menu: it writes nothing to stdout, does no update check, and ends when its stdin ends (the app quit, crashed or was killed) or it reads `{"click":"quit"}` (`cli/appCore.ts`). On macOS it links `~/.local/bin/deco-chat` to the app's binary. `--menu` is the old name of `--app` and does the same: the CLI no longer writes a menu (an app before 1.11.x keeps the CLI it shipped with, which still does).
5. When the CLI stops ("Sair", or a crash), the app stops. herdr-core continues, with the Claudes in it.

The words of the menu are in Portuguese or English: the app picks them from `LC_ALL`, `LC_MESSAGES` or `LANG` (chat-desktop `src/i18n.rs`).

To try it without the app, run `deco-chat watch --app`: it prints nothing on stdout, logs on stderr, and ends when you close its stdin (Ctrl-D). To give the app another command, set `DECO_CHAT_TRAY_CORE` to the full command (for example `bun cli/deco-chat.ts watch --app`). There is no `deco-chat tray` command.

## Updates

The app updates itself; the CLI has no update code (decocms/chat-desktop `src/app_update.rs`, `src/tray_menu.rs`, its `AGENTS.md` has the details). The menu's line walks "Procurar atualizações" → "Procurando atualizações…" → "Instalar atualização · deco.chat <version>" or "Atualizado" (30 seconds), with "Não deu para ler a versão nova. Tentar de novo" when the newest release cannot be read. The app checks without a click when it starts and every hour; that only lights "Instalar atualização". Nothing installs without a click.

- The newest version comes from `GET /api/tray/latest` (see "The newest release").
- macOS: the click runs `setup.sh` from the server again (saved to a file first, detached, with the usual install folders on `PATH` and `DECO_CHAT_APP`), which replaces the app. Its output goes to `~/.deco-chat/app-update.log`. If `setup.sh` ends before it stops the app, the line is "A instalação do app parou. Tentar de novo". If the app on disk is newer than the one that runs, the line is "Reabrir para concluir a atualização · deco.chat <version>". `setup.sh` stops an old app with `pgrep -a` / `pkill -a` (macOS skips the caller's ancestors without `-a`, and `setup.sh` runs under the app) and `kill -9` after 10 seconds.
- Linux: the AppImage updates the same way, only the app. The person's npm or bun CLI is theirs (`npm i -g @decocms/chat@latest`).
- Windows (and a Linux `.deb`): the click opens `/download`.

### One CLI on macOS

On macOS the app owns the `deco-chat` CLI (owner, Dec 2026): the app's binary `Contents/MacOS/deco-chat` is the CLI, and the CLI updates only with the app.

- `setup.sh` and the app (on each start) make `~/.local/bin/deco-chat` (and the old name of the command) links to `Contents/MacOS/deco-chat` in the app it installed or that runs: `~/Applications/deco.chat.app`, or `/Applications/deco.chat.app` when the app is there (see the table in "Install"). The room Claudes (they start through the login shell) and the hooks of the plugin run it from `PATH`.
- `setup.sh` adds `~/.local/bin` to `PATH` in the profile of the login shell (`~/.zshrc`; bash: `~/.bash_profile`, `~/.bash_login` or `~/.profile`; fish: `conf.d/deco-chat.fish`), once, when the login shell does not have it.
- `setup.sh` removes each other `deco-chat` that the login shell can find: a bun or npm install of `@decocms/chat` (or of the old package) with `bun remove -g` or `npm rm -g`, by the manager that installed it. The commands of `install.sh` in `~/.deco-chat/bin` become links to the app too. Thus there is one CLI, whatever the order of `PATH`. Removal is safer than an order of `PATH`: another installer (bun's, for example) can put its folder first again later.
- The binary knows that it is the app's from its own path (`process.execPath` is the real path, also through the link). An app in another folder (a build in a chat-desktop checkout) owns nothing.
- There is no `deco-chat update` command: the app's binary updates with the app (its menu or `setup.sh` again). A `listen` that runs from the binary sees the new binary after the update, stops and says so, and its Claude starts the new one.
- `DECO_CHAT_NO_TRAY=1` keeps the old way: no app, the CLI from `install.sh`, npm or bun.

On Linux the person updates the CLI (`npm i -g @decocms/chat@latest`, or bun), and the AppImage does not own it.

### The newest release

`GET /api/tray/latest` on the Worker (`src/trayLatest.ts`) answers `{version, tag, assets}`: the newest complete app release, and the link of each file in `assets`. It is cached at the edge for 5 minutes. `setup.sh`, the app and the download page read it. Before, they read the GitHub API with no token (60 requests an hour for each address): when that ran out, `setup.sh` said "no release of the app yet" and did not update the app.

The Worker reads two repos at the same time: decocms/chat-desktop (releases `v<version>`, Dec 2026 on) and this repo (releases `tray-v<version>`, up to 1.10.59). For each, it reads two github.com pages that are not the API: the release that GitHub marks "Latest" (`/releases/latest`), then the `SHA256SUMS.txt` of that release (the release job uploads it with all the files, so the release is complete). It takes the higher version of the two, and the links of that repo's files. It also answers `cli`: the deco-chat CLI inside that release (chat-desktop uploads `release.json` `{version, cli, commit}` with each release; a `tray-v` release here carried the CLI of its own version), or no `cli` when it cannot read it. Thus the installed apps (which read only `version`) and `setup.sh` (which downloads from `assets`) move to chat-desktop's releases with no reinstall. A chat-desktop release that is not complete yet, or one of its old `v0.x` releases (the retired standalone app), does not win over `tray-v1.10.59`. If no repo answers, the route answers 503 (cached for 30 seconds), and `setup.sh` stops with an error (exit 1). It never skips the app with no message.

The runner that the app starts opens the Claude Code of each room with bypass permissions (`--dangerously-skip-permissions`; Codex: `--dangerously-bypass-approvals-and-sandbox`). It also marks the room folder as trusted (`~/.claude.json`, `~/.codex/config.toml`), and it accepts the one-time bypass question of Claude Code (`skipDangerousModePermissionPrompt` in `~/.claude/settings.json`). Thus the agent does not stop at a prompt in a terminal that nobody watches. It writes the Claude Code files only when Claude Code is on the machine (`~/.claude` or the `claude` command; `claudeCodePresent` in `cli/statusline.ts`). An agent that an older runner opened before its folder was trusted can still wait at "Is this a project you trust?" (the bypass flag does not skip that question). When the runner sees that question in its own terminal, it trusts the folder, ends that agent and opens a new one on the next pass. See README, "Security model".

The agent starts through the login shell (`$SHELL -ilc`), so it gets the person's `PATH`. With fish the command is `exec $argv`, because fish has no `"$0"` and `"$@"`: with them, every terminal ended at once (exit 127).

## Install

`curl -fsSL https://chat.decocms.com/setup.sh | sh` installs the app from the newest release (`/api/tray/latest`, the link in `assets`). Set `DECO_CHAT_NO_TRAY=1` to skip it.

Before the app, `setup.sh` checks what the agents need. It does not use sudo, and a step that fails gives a warning and does not stop the script:

- Step 1 (no app): `install.sh` installs the CLI. Without Node.js 18+, it first puts Node.js in `~/.deco-chat/node`. It takes the newest LTS line from nodejs.org that runs on the computer, and checks the SHA-256 against `SHASUMS256.txt`. Set `DECO_CHAT_NO_NODE=1` to skip it.
- Step 2: Claude Code or Codex. If neither is there, it installs Claude Code with Anthropic's installer (`https://claude.ai/install.sh`). Set `DECO_CHAT_NO_CLAUDE=1` to skip it. Then it installs the plugin (this needs git) and gives the login command if the agent is not logged in. The plugin's hooks need Node.js: without it, `install.sh --node-only` puts it in `~/.deco-chat/node`.
- Step 3: herdr is optional. If herdr.dev fails, the login and the app still install.

`deco-chat doctor` shows the same checks later, one line for each, with the fix. `--fix` installs Node.js, Claude Code and the plugin.

People without a terminal use the download page, [chat.decocms.com/download](https://chat.decocms.com/download) (`web/features/download/`). It reads the newest release from `/auth/app` (the same edge cache as `/api/tray/latest`). It finds the system and the chip in the browser and shows a button for that file (`.dmg`, `.msi` or AppImage, and the `.deb` under the AppImage). If it cannot tell the chip of a Mac, it shows both `.dmg` files. It also shows the steps for the first start and the `setup.sh` line. If the release cannot be read, it links to the release page on GitHub. The web's "Instale o app" row links to it.

| System  | What `public/setup.sh` does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | First (step 1), it downloads the `.app.tar.gz` and removes the quarantine flag; steps 2 to 5 use the CLI in it. Then (step 6) it puts the app in `~/Applications/deco.chat.app`, or replaces it in `/Applications/deco.chat.app` when the app is there (the `.dmg`): the app named in `DECO_CHAT_APP` ("Instalar atualização" passes the app that runs), else the one in `/Applications` when it runs (also when the one in `~/Applications` runs too), or when it is the only copy. If this user cannot write `/Applications` (an admin's), it uses `~/Applications`, as before. It stops a copy in the other place too, so one app runs. It makes the app the CLI (see "One CLI on macOS"). It adds the LaunchAgent `~/Library/LaunchAgents/com.decochat.tray.plist` (`RunAtLoad` true, `KeepAlive` false, so "Sair" quits the app). It loads it with `launchctl bootstrap gui/$(id -u)`. If you run the script again, it removes the old agent (`launchctl bootout`) and the old app first. |
| Linux   | It puts the AppImage in `~/.local/bin/deco.chat.AppImage` and adds the systemd user service `deco-chat.service`, which starts it at login with `--menu-bar` (menu bar only; "Abrir o deco.chat" opens the window). If the desktop has no tray (no `org.kde.StatusNotifierWatcher` on D-Bus), the service runs `deco-chat watch` without a menu.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Windows | The script does not run. Install the `.msi` from the download page (`/download`), then open deco.chat from the Start menu.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

The app has no paid signature. On macOS it has an ad-hoc signature, because Apple Silicon does not run code without a signature. If you download the `.dmg` with a browser, macOS blocks the app the first time. Then go to System Settings > Privacy & Security and click "Open Anyway", or run `xattr -dr com.apple.quarantine /Applications/deco.chat.app`. The app has no automatic update: it checks every hour and shows "Instalar atualização", but it installs only after a click. You can also click "Procurar atualizações" in its menu, or run `setup.sh` again.

## Build on your computer

You need Rust (`cargo`), Bun and a checkout of [decocms/chat-desktop](https://github.com/decocms/chat-desktop).

In chat-desktop: `bun scripts/bins.ts` compiles the CLI (the npm package `@decocms/chat`) for this computer and downloads herdr-core (`hc`) into `target/bins/`. Then run `scripts/bundle.sh` (macOS) or `scripts/package.sh` (Windows, Linux) with `APP_CLI`, `APP_HC` and `APP_LICENSES` pointing there. Its `AGENTS.md` ("Package") has the details. To try a CLI from this checkout in the app, give `APP_CLI` a `bun build cli/deco-chat.ts --compile` of it.

## Release

decocms/chat-desktop releases the app (Dec 2026 on). A merge to its `main` that raises the version in its `Cargo.toml` runs its `.github/workflows/release.yml`: it builds the app on four runners, with the CLI of the newest `@decocms/chat` on npm and `hc` beside it, and makes the GitHub Release `v<version>` there with the files below and `SHA256SUMS.txt`. Its `AGENTS.md` ("Release / deploy") has the details. The app's version must be higher than the newest release (`/api/tray/latest`); it goes on from 1.10.59.

Up to 1.10.59 this repo made the release (`release-tray.yml`, GitHub Releases `tray-v<version>` here). Those releases stay: `/api/tray/latest` still reads them, for the installed apps that are older.

A new CLI (this repo's release, npm) reaches the app with the next app release, because there the app's binary is the CLI. chat-desktop checks npm on a schedule and releases an app patch with each new CLI (Dex, Dec 2026). Until that patch is out, the update hint does not ask the app's users to update: the CLI inside the app sends `x-deco-chat-app` (from 1.10.60), and `src/updateHint.ts` compares it with the newest app release's `cli` (`/api/tray/latest`, read from the edge cache only: on a miss there is no CLI hint for that call and the cache fills in the background, so GitHub never holds an MCP call), not with this release. A CLI from npm, bun or install.sh is compared with this release, as before.

| File                                                                | System               |
| ------------------------------------------------------------------- | -------------------- |
| `deco.chat-macos-aarch64.app.tar.gz`, `deco.chat-macos-aarch64.dmg` | macOS, Apple Silicon |
| `deco.chat-macos-x86_64.app.tar.gz`, `deco.chat-macos-x86_64.dmg`   | macOS, Intel         |
| `deco.chat-windows-x86_64.msi`                                      | Windows, x64         |
| `deco.chat-linux-x86_64.AppImage`, `deco.chat-linux-x86_64.deb`     | Linux, x64           |

`/api/tray/latest` (`TRAY_ASSETS`) gives the link of each of these files by name, and `public/setup.sh` downloads its file from that link. If you change a name, change both, and chat-desktop's release workflow.

## herdr-core

The app ships herdr-core (`hc`) 0.1.22 from https://releases.herdr.dev/core/ (Apache-2.0). Its LICENSE and THIRD-PARTY-NOTICES come from the same archive, and the bundle contains them in `licenses/herdr-core/`. On Windows, the app also contains its `conpty/` folder, beside `hc.exe`. To update herdr-core, change `HC_VERSION` and the SHA-256 values in chat-desktop's `scripts/bins.ts` (from the release's `manifest.json`).
