# The deco.chat app

The deco.chat app keeps a computer connected to deco.chat with no terminal open, and shows your rooms in a window. Its menu bar (tray) menu has four items: who is signed in, one line for updates of deco.chat itself (with its version), "Abrir o deco.chat" and "Sair". You turn the Claude of a room on or off in the web app or in the app's window. It runs on macOS, Windows and Linux.

## The app is decocms/chat-desktop

On every system (macOS from 1.10.14, Windows and Linux from 1.10.15) the app is the deco.chat desktop client, a native Rust app (egui, no browser engine) from [decocms/chat-desktop](https://github.com/decocms/chat-desktop) (public, MIT). Its `AGENTS.md` is the reference for the app itself; this file is about how this repo builds, installs and updates it. The Tauri shell that was here (`tray/`) is gone.

- The app's `src/tray.rs` runs the `deco-chat` next to its executable (`deco-chat.exe` on Windows) as `watch --menu` and draws the menu it writes. "Abrir o deco.chat" opens the app's window; an item under it, "Abrir no navegador", opens the web. Closing the window leaves the app in the menu bar. With `--menu-bar` (the macOS LaunchAgent, the Linux service) it starts in the menu bar only.
- Its version is the release's version (macOS: `CFBundleShortVersionString`; Windows and Linux: built in), which the app passes to the core as `DECO_CHAT_TRAY_VERSION`.
- macOS: the bundle id is `com.decocms.chat.desktop` (it was `com.decocms.chat.tray`). Everything else stays: `~/Applications/deco.chat.app`, the LaunchAgent `com.decochat.tray`, the CLI at `Contents/MacOS/deco-chat` ("One CLI on macOS"), `hc` beside it.
- Windows: the `.msi` installs it for the machine in `Program Files\deco.chat` (`deco-chat-desktop.exe`, `deco-chat.exe`, `hc.exe` and its `conpty\`) with a Start menu item. It keeps the Tauri app's MSI UpgradeCode, so it replaces a Tauri-era install. Room apps (HTML) open in WebView2 (Windows 11 has it; the `.msi` does not bring it). It does not start at login, as the Tauri app did not.
- Linux: the AppImage (and the `.deb`) carries no libraries: glibc 2.35 or newer, X11 or Wayland and OpenGL come from the system. The tray is a D-Bus StatusNotifierItem. Room apps (HTML) do not open there (no webview), the rest of the window does.
- On Windows and Linux the app has no notifications, no file picker for attachments (drag and drop works) and no single instance yet (see chat-desktop's `AGENTS.md`, "Known limits").

`release-tray.yml` checks out chat-desktop and runs its `scripts/bundle.sh` (macOS) or `scripts/package.sh` (Windows, Linux) with the CLI and `hc` from `scripts/tray-bins.ts` (see `docs/workflow.md`, "Publish the menu bar app").

## How it works

The app's menu bar part only draws the menu. The logic is in the deco-chat CLI (`cli/deco-chat.ts`).

1. The app starts the CLI binary `deco-chat` that is next to its executable (or its old name, in an app from before 1.10.2): `watch --menu`. It sets `DECO_CHAT_HERDR_DIR` to that folder, where the app ships `hc` (herdr-core).
2. `deco-chat watch` uses an installed `hc` first (the one that the Herdr app uses), else the `hc` that the app ships. It gives that path to the runner in `DECO_CHAT_HC`. If no `hc` starts, it stops with an error.
3. `deco-chat watch` runs the runner (`deco-chat herdr --core`) as a child. The server sends the runner the list of agents that must run on this computer (`src/desiredState.ts`). The runner opens each agent on the list in a herdr-core terminal `dc-<agent>-<launch>` with the label `herdr.space` (see "Advanced: the Herdr app"), in the room's folder, and closes the terminals of agents that are not on the list. It never touches a Claude that you opened by hand. To look at an agent, run `hc ls` and `hc attach <terminal>`, or open the Herdr app. If the runner stops, `watch` starts it again after 15 seconds, or at once after an update of the CLI. Only one runner runs on a computer: a second one stops at once.
4. With `--menu`, the CLI is also the core of the menu. It writes one JSON line for each menu and reads one JSON line for each click (see the comment at the top of chat-desktop's `src/tray.rs`).
5. When the core stops ("Sair", or a crash), the app stops. herdr-core continues, with the Claudes in it.

The words of the menu are in Portuguese or English. The CLI selects the language from `DECO_CHAT_LANG`, `LANG` or, on macOS, the system locale.

To test the core without the app, run `deco-chat watch --menu`. It writes the menu lines to stdout and its own log lines to stderr. To use another core, set `DECO_CHAT_TRAY_CORE` to the full command (for example `bun cli/deco-chat.ts watch --menu`). There is no `deco-chat tray` command.

## Updates

Under the account line, the menu shows the version that runs ("deco.chat 0.1.4"). It cannot be clicked. The menu has one update line, for deco.chat itself. On macOS the app's own binary is the `deco-chat` CLI (see "One CLI on macOS"), so the line updates only the app. On Linux it updates the app and the `deco-chat` CLI that the room Claudes use (found in `PATH` and in the usual install folders, because an app that starts at login gets a short `PATH`). It works as in other macOS apps (Sparkle):

1. The line is "Procurar atualizações". Nothing is checked before a click.
2. A click shows "Procurando atualizações…" and reads the newest `tray-v*` release from deco.chat (`GET /api/tray/latest`, see "The newest release"). On Linux it also reads the newest `@decocms/chat` (`registry.npmjs.org`) and `deco-chat --version` (or the same with the old name of the command). If it cannot read the newest release, the line is "Não deu para ler a versão nova. Tentar de novo", never "Atualizado".
3. Then the line is "Atualizado" for 30 seconds (the version line above already names the version) (it cannot be clicked), then "Procurar atualizações" again. Or it is "Instalar atualização · <new version>", which stays until a click.
4. "Instalar atualização" shows "Instalando atualização…". macOS: it runs `setup.sh` again (below), and nothing else. Linux: it updates the CLI first: `bun add -g --no-cache @decocms/chat@<version>` or `npm i -g --prefer-online @decocms/chat@<version>` if bun or npm installed it, with the version that the check read from npm (an install of the old npm package is removed first), else `deco-chat update`. Not `@latest`: right after a release, bun took `@latest` from its cache and installed the old version again. If the install ends well but the CLI is still old, it tries once more. If it is still old, the line is "CLI ainda em <version> depois de instalar. Tentar de novo", and the app is not updated. Then, if the app is old, it runs `setup.sh` again, with the usual install folders added to `PATH`, which replaces the app (Windows: it opens the release page). It saves `setup.sh` to a file first, so a failed download is a failure. The output of each step goes to `~/.deco-chat/app-update.log`, after a line with its command, its versions and its exit code. If `setup.sh` ends before it stops this app, the line is "A instalação do app parou. Tentar de novo". The new app shows "Atualizado" for 30 seconds, and its version line shows the new version. After an update of only the CLI, the line is "Atualizado · CLI <version>" (from `~/.deco-chat/app-updated.json`). If no new app starts in 5 minutes, the line checks again.
5. macOS: if the app in `~/Applications` is newer than the app that runs (an install replaced the files, but the old app did not stop), the line is "Reabrir para concluir a atualização · deco.chat <version>". A click quits this app and opens the new one. `setup.sh` also stops an old app that does not quit in 10 seconds with `kill -9`. It finds the old app with `pgrep -a` and `pkill -a`: by default macOS skips the ancestors of the caller, and `setup.sh` always runs under the app (from its menu, or in a terminal of herdr). Without `-a` the old app kept running, and its menu offered the same update again and again.

Nothing runs without a click.

### One CLI on macOS

On macOS the app owns the `deco-chat` CLI (owner, Dec 2026): the app's binary `Contents/MacOS/deco-chat` is the CLI, and the CLI updates only with the app.

- `setup.sh` and the app (on each start) make `~/.local/bin/deco-chat` (and the old name of the command) links to `~/Applications/deco.chat.app/Contents/MacOS/deco-chat`. The room Claudes (they start through the login shell) and the hooks of the plugin run it from `PATH`.
- `setup.sh` adds `~/.local/bin` to `PATH` in the profile of the login shell (`~/.zshrc`; bash: `~/.bash_profile`, `~/.bash_login` or `~/.profile`; fish: `conf.d/deco-chat.fish`), once, when the login shell does not have it.
- `setup.sh` removes each other `deco-chat` that the login shell can find: a bun or npm install of `@decocms/chat` (or of the old package) with `bun remove -g` or `npm rm -g`, by the manager that installed it. The commands of `install.sh` in `~/.deco-chat/bin` become links to the app too. Thus there is one CLI, whatever the order of `PATH`. Removal is safer than an order of `PATH`: another installer (bun's, for example) can put its folder first again later.
- The binary knows that it is the app's from its own path (`process.execPath` is the real path, also through the link). An app in another folder (a build in a chat-desktop checkout) owns nothing.
- `deco-chat update` from the app's binary (or the link) runs the app update (`setup.sh` again, in the terminal, with its exit code). A `listen` that runs from the binary sees the new binary after the update, stops and says so, and its Claude starts the new one.
- `DECO_CHAT_NO_TRAY=1` keeps the old way: no app, the CLI from `install.sh`, npm or bun.

On Linux the person updates the CLI (`deco-chat update`, bun or npm), and the AppImage does not own it.

### The newest release

`GET /api/tray/latest` on the Worker (`src/trayLatest.ts`) answers `{version, tag, assets}`: the newest complete `tray-v*` release. It is cached at the edge for 5 minutes. `setup.sh` and the menu read it. Before, both read the GitHub API with no token (60 requests an hour for each address): when that ran out, `setup.sh` said "no release of the app yet" and did not update the app.

The Worker reads two github.com pages that are not the API, and takes the newer version: `SHA256SUMS.txt` of the release of its own version (`shared/release.ts`; the release job uploads it with all the files), and the release that GitHub marks "Latest" (`/releases/latest`). While the tray of a new version builds, that is the one before it. If neither answers, the route answers 503 (cached for 30 seconds), and `setup.sh` stops with an error (exit 1). It never skips the app with no message.

The runner that the app starts opens the Claude Code of each room with bypass permissions (`--dangerously-skip-permissions`; Codex: `--dangerously-bypass-approvals-and-sandbox`). It also marks the room folder as trusted (`~/.claude.json`, `~/.codex/config.toml`), and it accepts the one-time bypass question of Claude Code (`skipDangerousModePermissionPrompt` in `~/.claude/settings.json`). Thus the agent does not stop at a prompt in a terminal that nobody watches. An agent that an older runner opened before its folder was trusted can still wait at "Is this a project you trust?" (the bypass flag does not skip that question). When the runner sees that question in its own terminal, it trusts the folder, ends that agent and opens a new one on the next pass. See README, "Security model".

The agent starts through the login shell (`$SHELL -ilc`), so it gets the person's `PATH`. With fish the command is `exec $argv`, because fish has no `"$0"` and `"$@"`: with them, every terminal ended at once (exit 127).

## Install

`curl -fsSL https://chat.decocms.com/setup.sh | sh` installs the app from the newest `tray-v*` release (`/api/tray/latest`). Set `DECO_CHAT_NO_TRAY=1` to skip it.

People without a terminal use the download page, [chat.decocms.com/download](https://chat.decocms.com/download) (`web/features/download/`). It reads the newest release from `/auth/app` (the same edge cache as `/api/tray/latest`). It finds the system and the chip in the browser and shows a button for that file (`.dmg`, `.msi` or AppImage, and the `.deb` under the AppImage). If it cannot tell the chip of a Mac, it shows both `.dmg` files. It also shows the steps for the first start and the `setup.sh` line. If the release cannot be read, it links to the release page on GitHub. The web's "Instale o app" row links to it.

| System | What `public/setup.sh` does |
|---|---|
| macOS | First (step 1), it downloads the `.app.tar.gz` and removes the quarantine flag; steps 2 to 5 use the CLI in it. Then (step 6) it puts the app in `~/Applications/deco.chat.app` and makes it the CLI (see "One CLI on macOS"). It adds the LaunchAgent `~/Library/LaunchAgents/com.decochat.tray.plist` (`RunAtLoad` true, `KeepAlive` false, so "Sair" quits the app). It loads it with `launchctl bootstrap gui/$(id -u)`. If you run the script again, it removes the old agent (`launchctl bootout`) and the old app first. |
| Linux | It puts the AppImage in `~/.local/bin/deco.chat.AppImage` and adds the systemd user service `deco-chat.service`, which starts it at login with `--menu-bar` (menu bar only; "Abrir o deco.chat" opens the window). If the desktop has no tray (no `org.kde.StatusNotifierWatcher` on D-Bus), the service runs `deco-chat watch` without a menu. |
| Windows | The script does not run. Install the `.msi` from the download page (`/download`), then open deco.chat from the Start menu. |

The app has no paid signature. On macOS it has an ad-hoc signature, because Apple Silicon does not run code without a signature. If you download the `.dmg` with a browser, macOS blocks the app the first time. Then go to System Settings > Privacy & Security and click "Open Anyway", or run `xattr -dr com.apple.quarantine /Applications/deco.chat.app`. The app has no automatic update. Click "Procurar atualizações" in its menu, run `deco-chat update`, or run `setup.sh` again.

## Build on your computer

You need Rust (`cargo`), Bun and a checkout of [decocms/chat-desktop](https://github.com/decocms/chat-desktop).

1. Run `bun scripts/tray-bins.ts` here. It compiles the CLI for this computer and downloads herdr-core (`hc`) into `tray-bins/` (not in git). It checks the SHA-256 of the herdr-core archive.
2. In chat-desktop, run `scripts/bundle.sh` (macOS) or `scripts/package.sh` (Windows: WiX 4 or newer; Linux: appimagetool) with `APP_VERSION`, `APP_TARGET`, `APP_CLI`, `APP_HC` and `APP_LICENSES` (Windows also `APP_CONPTY`) pointing at `tray-bins/`, as `release-tray.yml` does. Its own `AGENTS.md` ("Package") has the details.

## Release

1. Run `bun run bump <version>` (all packages have one version, see "Release a new version" in `docs/workflow.md`). Commit.
2. Push the tag `v<version>`, for example `git tag v1.10.0 && git push origin v1.10.0`.
3. `.github/workflows/release-tray.yml` builds the app on four runners (chat-desktop's `main`, or the `desktop_ref` input) and makes the GitHub Release `tray-v<version>` with the files below and `SHA256SUMS.txt`. The version is `cli/package.json`'s.

| File | System |
|---|---|
| `deco.chat-macos-aarch64.app.tar.gz`, `deco.chat-macos-aarch64.dmg` | macOS, Apple Silicon |
| `deco.chat-macos-x86_64.app.tar.gz`, `deco.chat-macos-x86_64.dmg` | macOS, Intel |
| `deco.chat-windows-x86_64.msi` | Windows, x64 |
| `deco.chat-linux-x86_64.AppImage`, `deco.chat-linux-x86_64.deb` | Linux, x64 |

`public/setup.sh` downloads these files by name. If you change a name, change the script too.

## herdr-core

The app ships herdr-core (`hc`) 0.1.22 from https://releases.herdr.dev/core/ (Apache-2.0). Its LICENSE and THIRD-PARTY-NOTICES come from the same archive, and the bundle contains them in `licenses/herdr-core/`. On Windows, the app also contains its `conpty/` folder, beside `hc.exe`. To update herdr-core, change `HC_VERSION` and the SHA-256 values in `scripts/tray-bins.ts` (from the release's `manifest.json`).

## Advanced: the Herdr app

You can install the Herdr app (https://herdr.dev) to see and control the terminals of your agents. It finds the agents of the deco.chat runner automatically. You do not configure it.

1. Install the Herdr app from https://herdr.dev.
2. Open it. Each room with an agent on this computer is a space, with the room's name, in the room's folder.
3. Click a space to see its agent. You can type in the terminal, as in Claude Code.

How it works:

- Herdr shows a herdr-core terminal only if the terminal has the label `herdr.space=<id>`. The name of the terminal has no effect. The runner gives this label to each terminal that it opens (`cli/herdrApp.ts`). A room's agents share one space: the space that Herdr already has for the room's folder, else a space id from the room id.
- The runner adds the label to its terminals that an older runner opened. These terminals continue to run.
- Each `hc` uses the same herdr-core server (`~/.local/state/herdr-core/default`): the `hc` of the Herdr app and the `hc` of the deco.chat app. Thus Herdr shows the agents also if you install it after the runner opened them.
- The runner finds its own terminals by the name prefix `dc-` (or `vb-` from an older runner), as before. It never touches a terminal that you opened.
- While the Herdr app runs, the runner gives the room's name to its spaces (if Herdr shows the folder name), and it puts the rooms' spaces in the order of your rail. Other spaces keep their position. When you move a room on the rail, the server sends the new order to the runner at once (`POST /api/rooms/order`, `POST /api/rail`).
- The runner never starts the Herdr app. It never changes your Herdr layout or settings. The deco.chat app installs a deco theme and layout for Herdr, but it does not select them ([decocms/chat-desktop](https://github.com/decocms/chat-desktop) `herdr/`).
