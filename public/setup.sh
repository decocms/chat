#!/bin/sh
# "This computer" in one line: curl -fsSL https://chat.decocms.com/setup.sh | sh
# Everything a computer needs so "✻ Ligar Claude" in a room opens a Claude Code here, each step skipped when it's done:
# the deco-chat CLI, the deco-chat plugin in Claude Code, herdr (herdr.dev), the login, and the deco.chat menu bar app
# (decocms/chat-desktop, docs/app.md; it ships herdr-core, runs `deco-chat watch`, and starts at login). The runner opens each agent
# in a herdr-core terminal with no window (owner, Dec 2026: herdr-core only; the old herdr plugin is removed).
# DECO_CHAT_NO_TRAY=1 skips the app.
# No sudo anywhere. Claude Code, Codex or OpenCode: when none is here, step 2 installs Claude Code with Anthropic's own installer
# (https://claude.ai/install.sh, into ~/.local/bin); DECO_CHAT_NO_CLAUDE=1 skips that. The plugin's hooks need Node.js
# 18+: install.sh puts one in ~/.deco-chat/node when there is none (DECO_CHAT_NO_NODE=1 skips that). The agent's own
# login stays with the person: step 2 only says the command. `deco-chat doctor` checks all of it later.
# macOS (Dec 2026): the app is the deco.chat desktop client (decocms/chat-desktop, a native window for the rooms) and
# the menu bar app in one; same release files, same ~/Applications/deco.chat.app. At login it starts in the menu bar only.
# macOS with the app (Dec 2026): the app's own binary is the deco-chat CLI. ~/.local/bin/deco-chat links to it, a bun
# or npm install of the CLI is removed, and the CLI updates only with the app (the menu, or setup.sh again).
set -e
ORIGIN="${DECO_CHAT_ORIGIN:-https://chat.decocms.com}"
# The repo of the app's releases when the server gives no link for a file (it always does since Dec 2026: the app is
# released by decocms/chat-desktop, v<version>; up to 1.10.59 by this repo, tray-v<version>). The server's link wins:
# only it knows which repo has that tag.
TRAY_REPO="${DECO_CHAT_TRAY_REPO:-}"
LOCAL="$HOME/.local/bin"
PATH_BEFORE="$PATH"
export PATH="$HOME/.deco-chat/bin:$LOCAL:$PATH"
# The CLI command: deco-chat. On macOS with the
# app: the app's binary (the new app's, unpacked in step 1, until step 6 puts it in place and links it).
APP_CLI=""
vb() { if [ -n "$APP_CLI" ]; then echo "$APP_CLI"; else command -v deco-chat 2>/dev/null; fi; }
step() { printf '\n\033[1m%s\033[0m\n' "$1"; }
fail() { printf '\n\033[31m%s\033[0m\n' "$1" >&2; exit 1; }

# Before 1.7.0 the CLI talks to the old server, which is gone: every call gives "unreachable (410)", and its own
# update can't reach a server to update from (Pedro, tray beta). An older one is replaced, not kept.
MIN_CLI=1.7.0
# True when version $1 is older than $2 (x.y.z).
older() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" = "$1" ]; }
cli_version() { "$(vb)" --version 2>/dev/null | head -1 | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' || echo 0.0.0; }

# The app for this computer, if there is one: the file name after deco.chat- in a release.
ASSET=""
if [ -z "${DECO_CHAT_NO_TRAY:-}" ]; then
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) ASSET=macos-aarch64.app.tar.gz;;
    Darwin-x86_64) ASSET=macos-x86_64.app.tar.gz;;
    Linux-x86_64|Linux-amd64) ASSET=linux-x86_64.AppImage;;
  esac
fi
MAC_APP=""
case "$ASSET" in macos-*) MAC_APP=1;; esac

# The newest release of the app, from the server ($ORIGIN/api/tray/latest, src/trayLatest.ts). GitHub's API allows 60
# requests an hour with no token: when it ran out, this script said "no release of the app yet" and updated nothing.
# No version: stop here, with an error. Never a silent skip.
# The file's link is the server's (`assets`): the server knows which repo released that version (decocms/chat-desktop's
# v<version>, or this repo's old tray-v<version>). Without a link (an older server): this repo's tray-v release, as before.
TAG=""
tray_latest() {
  J=$(curl -fsSL "$ORIGIN/api/tray/latest" 2>/dev/null) || J=""
  TAG=$(printf '%s' "$J" | sed -n 's/.*"tag": *"\(\(tray-\)\{0,1\}v[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)".*/\1/p' | head -1)
  [ -n "$TAG" ] || fail "Couldn't read the newest version of the deco.chat app from $ORIGIN/api/tray/latest. The app was not installed or updated. Run this line again in a few minutes."
  VERSION=${TAG#tray-}; VERSION=${VERSION#v}
  KEY=$(printf '%s' "$ASSET" | sed 's/\./\\./g')
  URL=$(printf '%s' "$J" | sed -n "s|.*\"$KEY\": *\"\(https://github\.com/[^\"]*/deco\.chat-$KEY\)\".*|\1|p" | head -1)
  [ -n "$URL" ] || URL="https://github.com/${TRAY_REPO:-decocms/chat}/releases/download/$TAG/deco.chat-$ASSET"
}

# macOS: the PATH of a login shell, as the room Claudes get it ($SHELL -ilc, docs/app.md).
login_path() {
  case "$(basename "${SHELL:-/bin/zsh}")" in
    fish) "$SHELL" -ilc 'printf "\n__deco_path=%s\n" (string join : $PATH)';;
    *) "${SHELL:-/bin/zsh}" -ilc 'printf "\n__deco_path=%s\n" "$PATH"';;
  esac </dev/null 2>/dev/null | sed -n 's/^__deco_path=//p' | tail -1
}
# Adds ~/.local/bin to PATH in the login shell's profile, once, when the login shell does not have it.
local_on_path() {
  case ":$(login_path):" in *":$LOCAL:"*) return 0;; esac
  LINE='export PATH="$HOME/.local/bin:$PATH"'
  case "$(basename "${SHELL:-/bin/zsh}")" in
    zsh) RC="${ZDOTDIR:-$HOME}/.zshrc";;
    # bash reads the first of these three that exists.
    bash) RC="$HOME/.profile"
      if [ -f "$HOME/.bash_profile" ]; then RC="$HOME/.bash_profile"; elif [ -f "$HOME/.bash_login" ]; then RC="$HOME/.bash_login"; fi;;
    fish) RC="${XDG_CONFIG_HOME:-$HOME/.config}/fish/conf.d/deco-chat.fish"; mkdir -p "$(dirname "$RC")"
      LINE='fish_add_path -g $HOME/.local/bin';;
    *) RC="$HOME/.profile";;
  esac
  if grep -qs '# deco.chat: the deco-chat CLI' "$RC"; then return 0; fi
  printf '\n# deco.chat: the deco-chat CLI (a link to the deco.chat app)\n%s\n' "$LINE" >> "$RC"
  echo "added $LOCAL to PATH in $RC"
}
# One CLI: every other deco-chat that a login shell (or this script) could find is removed. A bun or npm install of the
# CLI: `bun remove -g` or `npm rm -g`, by the manager that installed it. install.sh's commands: links to the app. Only
# on macOS with the app: on Linux and Windows the person's own CLI stays.
one_cli() {
  printf '%s:%s\n' "$(login_path)" "$PATH" | tr ':' '\n' | while read -r d; do
    [ -n "$d" ] && [ "$d" != "$LOCAL" ] || continue
    for name in deco-chat; do
      f="$d/$name"
      [ -e "$f" ] || [ -L "$f" ] || continue
      t=$(readlink "$f" 2>/dev/null || true)
      [ "$t" != "$APP_BIN" ] || continue
      case "$t" in
        *node_modules/@decocms/chat/*) pkg=@decocms/chat;;
        *) pkg="";;
      esac
      if [ -n "$pkg" ]; then
        case "$d" in
          *.bun*) set -- "$(command -v bun || echo "$HOME/.bun/bin/bun")" remove -g "$pkg";;
          *) set -- "$(command -v npm || echo npm)" rm -g "$pkg";;
        esac
        if "$@" >/dev/null 2>&1; then echo "removed $pkg ($*): the app's deco-chat is the CLI now"
        else echo "warning: couldn't remove $f. Run: $*"; fi
      elif [ "$d" = "$HOME/.deco-chat/bin" ]; then
        ln -sf "$APP_BIN" "$f" && echo "linked $f to the app"
      else echo "warning: $f is another deco-chat, and it can come before the app's on PATH. Remove it."
      fi
    done
  done || true
  hash -r 2>/dev/null || true
}

# macOS: the new app, unpacked here; step 6 stops the old one and puts this one in its place. That place is where the
# app already is: ~/Applications (this script), or /Applications (the .dmg from the download page). "Instalar
# atualização" names the app that runs in DECO_CHAT_APP. Before, an app in /Applications got a second copy in
# ~/Applications: two icons in the Dock, the old app kept running and offered the same update again (Thales, 2026-12-03).
# Without DECO_CHAT_APP (an older app's menu runs this script too): the one in /Applications when it runs (also when the
# other runs too: the .dmg copy is the one people open), or when it is the only one. DECO_CHAT_SYS_APPS stands for
# /Applications in tests.
# pgrep and pkill -f read a regular expression: the dots in deco.chat.app would match deco-chat.app too.
re() { printf '%s' "$1" | sed 's/[][\\.*^$+?(){}|]/\\&/g'; }
HOME_APP="$HOME/Applications/deco.chat.app"
SYS_APP="${DECO_CHAT_SYS_APPS:-/Applications}/deco.chat.app"
APP="$HOME_APP"
case "${DECO_CHAT_APP:-}" in
  "$HOME_APP"|"$SYS_APP") APP="$DECO_CHAT_APP";;
  *)
    if pgrep -a -f "$(re "$SYS_APP")/Contents/MacOS/" >/dev/null 2>&1; then APP="$SYS_APP"
    elif [ ! -d "$HOME_APP" ] && [ -d "$SYS_APP" ]; then APP="$SYS_APP"; fi;;
esac
# A folder this user cannot write (an admin's /Applications): ~/Applications, as before.
[ "$APP" = "$HOME_APP" ] || [ -w "$(dirname "$APP")" ] || APP="$HOME_APP"
APP_BIN="$APP/Contents/MacOS/deco-chat"
APP_TMP=""
tray_mac_fetch() {
  APP_TMP=$(mktemp -d)
  # curl does not set the quarantine flag; xattr still clears it, in case.
  curl -fsSL "$1" -o "$APP_TMP/app.tar.gz" || fail "Couldn't download the deco.chat app ($1). Run this line again."
  tar -xzf "$APP_TMP/app.tar.gz" -C "$APP_TMP" || fail "Couldn't unpack the deco.chat app. Run this line again."
  xattr -dr com.apple.quarantine "$APP_TMP/deco.chat.app" 2>/dev/null || true
  [ -x "$APP_TMP/deco.chat.app/Contents/MacOS/deco-chat" ] || fail "The deco.chat app ($1) has no deco-chat CLI inside. Run this line again."
  APP_CLI="$APP_TMP/deco.chat.app/Contents/MacOS/deco-chat"
}

if [ -n "$MAC_APP" ]; then
  step "1/6 deco.chat app and its deco-chat CLI"
  tray_latest
  tray_mac_fetch "$URL"
  echo "ok: deco.chat $VERSION (its deco-chat is the CLI on this Mac)"
elif [ -n "$(vb)" ]; then
  step "1/6 deco-chat CLI"
  V=$(cli_version)
  if older "$V" "$MIN_CLI"; then
    echo "deco-chat $V at $(vb) is too old (it talks to the old server, which is gone): updating"
    # Installed with npm: update it there, so the old one doesn't stay first in PATH. Else the standalone install.
    if command -v npm >/dev/null 2>&1 && npm ls -g @decocms/chat >/dev/null 2>&1; then
      npm i -g @decocms/chat@latest >/dev/null 2>&1 || fail "Couldn't update deco-chat. Run: npm i -g @decocms/chat@latest"
    else curl -fsSL "$ORIGIN/install.sh" | sh; fi
    hash -r 2>/dev/null || true
    V=$(cli_version)
    older "$V" "$MIN_CLI" && fail "deco-chat at $(vb) is still $V. Remove it, then run this line again."
  fi
  echo "ok: $(vb) $V"
else step "1/6 deco-chat CLI"; curl -fsSL "$ORIGIN/install.sh" | sh; fi

step "2/6 Your agent (Claude Code, Codex or OpenCode) and deco-chat in it"
CLI_HOME="${DECO_CHAT_HOME:-$HOME/.deco-chat}"
claude_plugin() {
  claude plugin marketplace add decocms/chat >/dev/null 2>&1 || true
  # Claude Code keeps one name for each source: a computer that added decocms/chat under its old name keeps that name,
  # so the `add` above does nothing and there is no marketplace called deco-chat. MK = the name decocms/chat has here
  # (Claude Code's list, else its known_marketplaces.json), else deco-chat. Renaming it would remove the plugin first.
  CLAUDE_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
  MK=$({ claude plugin marketplace list --json 2>/dev/null; cat "$CLAUDE_DIR/plugins/known_marketplaces.json" 2>/dev/null; } | tr -d ' \n' |
    sed -n 's/.*{"name":"\([^"]*\)","source":"github","repo":"decocms\/chat".*/\1/p; s/.*"\([^"]*\)":{"source":{"source":"github","repo":"decocms\/chat".*/\1/p' | head -1)
  [ -n "$MK" ] || MK=deco-chat
  claude plugin marketplace update "$MK" >/dev/null 2>&1 || true
  # A plugin step that fails never stops the rest (the app's update, Gui 2026-12-07: "Nova versão" ended here).
  if claude plugin install "deco-chat@$MK" >/dev/null 2>&1; then echo "ok: deco-chat@$MK"
  elif claude plugin list 2>/dev/null | grep -q "deco-chat@$MK"; then echo "ok: deco-chat@$MK (already installed; its update failed)"
  else echo "warning: couldn't install the deco-chat plugin. Run: claude plugin install deco-chat@$MK"; fi
}
# The login is the person's: only say the command. `claude auth status` prints JSON with "loggedIn".
claude_login() {
  case "$(claude auth status </dev/null 2>/dev/null | tr -d ' \n')" in
    *'"loggedIn":true'*) echo "ok: Claude Code is logged in";;
    *'"loggedIn":false'*) echo "Claude Code is not logged in. Run this once in a terminal: claude auth login";;
    *) echo "warning: couldn't read the Claude Code login (claude auth status). If Claude asks you to log in, run: claude auth login";;
  esac
}
# Codex 0.172+ (codex queue, plugin list --json), its deco-chat plugin from the same marketplace, and its login.
# </dev/null: this script is the stdin of `curl … | sh`, and a command that reads stdin would eat the rest of it.
codex_setup() {
  CV=$(codex --version </dev/null 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1)
  if older "${CV:-0.0.0}" 0.172.0; then echo "warning: Codex ${CV:-(unknown version)} is too old: deco.chat needs 0.172 or newer. Update Codex, then run this line again."
  else echo "ok: Codex $CV"; fi
  if ! git_ok; then echo "$NO_GIT"
  else
    codex plugin marketplace add decocms/chat </dev/null >/dev/null 2>&1 || true
    if codex plugin add deco-chat@deco-chat </dev/null >/dev/null 2>&1; then echo "ok: deco-chat in Codex"
    else echo "warning: couldn't add the deco-chat plugin to Codex. Run: codex plugin add deco-chat@deco-chat"; fi
  fi
  if codex login status </dev/null >/dev/null 2>&1; then echo "ok: Codex is logged in"
  else echo "Codex is not logged in. Run this once in a terminal: codex login"; fi
}
# OpenCode: the CLI writes the deco-chat skill in its config folder. No login check: it has free models without one.
opencode_setup() {
  OV=$(opencode --version </dev/null 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1)
  # The same version as MIN_OPENCODE (cli/doctor.ts).
  if older "${OV:-0.0.0}" 2.6.6; then echo "warning: OpenCode ${OV:-(unknown version)} is too old: deco.chat needs 2.6.6 or newer. Run: opencode upgrade"
  else echo "ok: OpenCode $OV"; fi
  # A CLI before 1.10.203 reads --fix=opencode-skill as a plain --fix, which runs every fixer (it can install Claude Code).
  if older "$(cli_version)" 1.10.203; then
    echo "warning: deco-chat $(cli_version) can't set up OpenCode (it needs 1.10.203 or newer). Update deco-chat, then run this line again."
    return 0
  fi
  # The doctor compares the file with this CLI's skill: a file that is there can be an older one. It exits 1 when another
  # check fails, so its report is read, not its exit code.
  case "$("$(vb)" doctor --fix=opencode-skill --json </dev/null 2>/dev/null | tr -d ' \n')" in
    *'"id":"opencode-skill","status":"ok"'*) echo "ok: deco-chat in OpenCode";;
    *) echo "warning: couldn't write the deco-chat skill for OpenCode. Run: deco-chat doctor --fix=opencode-skill";;
  esac
}
# Claude Code and Codex download the plugin's marketplace from GitHub with git. On a Mac without the Command Line Tools,
# /usr/bin/git only opens the "install the tools" dialog.
git_ok() {
  command -v git >/dev/null 2>&1 || return 1
  [ "$(uname -s)" != Darwin ] || [ "$(command -v git)" != /usr/bin/git ] || xcode-select -p >/dev/null 2>&1
}
NO_GIT="warning: the deco-chat plugin needs git (it comes from GitHub through git), and git is not here. Install git (macOS: xcode-select --install; Linux: your package manager, for example sudo apt install git), then run this line again."
# A Node.js 18+ for the plugin's hooks: on PATH, or in ~/.deco-chat/node.
node_ok() {
  for n in "$(command -v node 2>/dev/null || true)" "$CLI_HOME/node/bin/node"; do
    [ -n "$n" ] && [ -x "$n" ] || continue
    M=$("$n" -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)
    case "$M" in ''|*[!0-9]*) ;; *) [ "$M" -ge 18 ] && { echo "$n"; return 0; };; esac
  done
  return 1
}
if ! command -v claude >/dev/null 2>&1 && ! command -v codex >/dev/null 2>&1 && ! command -v opencode >/dev/null 2>&1; then
  if [ -n "${DECO_CHAT_NO_CLAUDE:-}" ]; then echo "skipped: no Claude Code, Codex or OpenCode here, and DECO_CHAT_NO_CLAUDE is set. Install one, then run this line again."
  elif ! command -v bash >/dev/null 2>&1; then echo "warning: no Claude Code, Codex or OpenCode here, and Claude Code's installer needs bash. Install Claude Code (https://code.claude.com/docs/en/setup), then run this line again."
  else
    echo "No Claude Code, Codex or OpenCode here: installing Claude Code with Anthropic's installer (https://claude.ai/install.sh, into ~/.local/bin, no sudo)"
    curl -fsSL https://claude.ai/install.sh | bash || true
    hash -r 2>/dev/null || true
    command -v claude >/dev/null 2>&1 || echo "warning: Claude Code didn't install. Run: curl -fsSL https://claude.ai/install.sh | bash"
  fi
fi
if command -v claude >/dev/null 2>&1; then echo "ok: Claude Code $(claude --version 2>/dev/null | head -n 1) at $(command -v claude)"
  if git_ok; then claude_plugin; else echo "$NO_GIT"; fi
  claude_login
fi
if command -v codex >/dev/null 2>&1; then codex_setup; fi
if command -v opencode >/dev/null 2>&1; then opencode_setup; fi
if command -v claude >/dev/null 2>&1 || command -v codex >/dev/null 2>&1; then
  if N=$(node_ok); then echo "ok: Node.js $("$N" --version) for the plugin's hooks ($N)"
  elif [ -n "${DECO_CHAT_NO_NODE:-}" ]; then echo "warning: no Node.js 18+ for the plugin's hooks, and DECO_CHAT_NO_NODE is set. Install Node.js (https://nodejs.org)."
  else
    echo "The plugin's hooks need Node.js 18+, and there is none here: installing it in $CLI_HOME/node"
    curl -fsSL "$ORIGIN/install.sh" | sh -s -- --node-only || echo "warning: Node.js didn't install. Run: deco-chat doctor --fix"
  fi
fi

step "3/6 herdr (where your Claudes open, herdr.dev)"
if command -v herdr >/dev/null 2>&1; then echo "ok: $(command -v herdr)"
# Optional: herdr.dev down must not stop the login and the app.
elif curl -fsSL https://herdr.dev/install.sh | sh && command -v herdr >/dev/null 2>&1; then echo "ok: $(command -v herdr)"
else echo "warning: herdr didn't install (https://herdr.dev). The rest goes on; to add it later: curl -fsSL https://herdr.dev/install.sh | sh"; fi

step "4/6 herdr-core (the terminals your agents run in)"
# The deco.chat plugin in herdr ran a second kind of runner in a herdr tab. Since 1.10.10 only `deco-chat watch` (the
# app, or deco-chat.service) runs the runner, in herdr-core: the plugin is removed.
for p in deco-chat; do
  if herdr plugin list --plugin "$p" 2>/dev/null | grep -q "^- $p "; then herdr plugin uninstall "$p" >/dev/null 2>&1 || true; fi
done
if command -v hc >/dev/null 2>&1; then echo "ok: $(command -v hc)"
else echo "the deco.chat app ships herdr-core (hc). Without the app, install herdr-core from https://herdr.dev"; fi

step "5/6 Connect this computer"
SESSION="$CLI_HOME/session.json"
# A session made for another server (before CLI 1.7.0) is no connection here: set aside, log in again.
if [ -f "$SESSION" ] && grep -q "\"origin\": *\"$ORIGIN\"" "$SESSION"; then echo "ok: already connected"
else
  if [ -f "$SESSION" ]; then
    mv "$SESSION" "$SESSION.old"
    echo "The saved login is for another server (kept as $SESSION.old): logging in to $ORIGIN"
  fi
  "$(vb)" login </dev/null || fail "Login didn't finish. Run: deco-chat login"
fi

# The app from the newest release (decocms/chat-desktop's .github/workflows/release.yml names the files).
TRAY=""
tray_mac() {
  PLIST="$HOME/Library/LaunchAgents/com.decochat.tray.plist"
  # Replace a running copy: stop its login item, the app, its core and its runner (not herdr: the Claudes run in it),
  # and wait until they are gone (one runner per machine).
  # -a: macOS pgrep/pkill skip their own ancestors by default, and this script always runs under the app: "Instalar
  # atualização" spawns it from the app's core, and a terminal of herdr is a child of the app too. Without -a the old
  # app was never stopped, `open` brought it back, and its menu offered the same update forever.
  launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
  # Any program in the app, matched by its folder, not its name: the app (deco-chat-desktop; deco-chat-tray, the Tauri
  # shell, before Dec 2026) and its core (deco-chat), or the old names of both. Both places: a copy in the other one
  # would keep running beside the new app (one runner per machine).
  for a in "$APP" "$HOME_APP" "$SYS_APP"; do pkill -a -f "$(re "$a")/Contents/MacOS/" 2>/dev/null || true; done
  running() { for a in "$APP" "$HOME_APP" "$SYS_APP"; do pgrep -a -f "$(re "$a")/Contents/MacOS/" >/dev/null 2>&1 && return 0; done; return 1; }
  i=0; while running && [ $i -lt 20 ]; do sleep 0.5; i=$((i + 1)); done
  # Still running after 10 s: force it. Else `open` below only brings back the old app (Gimenes #6029).
  if running; then
    for a in "$APP" "$HOME_APP" "$SYS_APP"; do pkill -9 -a -f "$(re "$a")/Contents/MacOS/" 2>/dev/null || true; done
    sleep 1
  fi
  mkdir -p "$(dirname "$APP")" "$HOME/Library/LaunchAgents"
  rm -rf "$APP"
  mv "$APP_TMP/deco.chat.app" "$APP"
  rm -rf "$APP_TMP"
  # The app's binary is the CLI: ~/.local/bin/deco-chat links to it, ~/.local/bin is on the login
  # shell's PATH, and no other deco-chat comes first. The app links them again on each start.
  mkdir -p "$LOCAL"
  ln -sfn "$APP_BIN" "$LOCAL/deco-chat"
  APP_CLI="$LOCAL/deco-chat"
  echo "linked $LOCAL/deco-chat to $APP_BIN"
  local_on_path
  one_cli
  # Opens the app at login, in the menu bar only (--menu-bar: no window, no Dock icon until you open it). KeepAlive
  # false: "Sair" in the menu really quits it.
  cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.decochat.tray</string>
  <key>ProgramArguments</key><array><string>/usr/bin/open</string><string>$APP</string><string>--args</string><string>--menu-bar</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><false/>
</dict>
</plist>
PL
  launchctl bootstrap "gui/$(id -u)" "$PLIST" || fail "Couldn't add the deco.chat app to login. Run: launchctl bootstrap gui/$(id -u) $PLIST"
  open "$APP" || fail "Couldn't open the deco.chat app. Open it from $(dirname "$APP")."
  echo "ok: $APP (opens at login)"
  TRAY=app
}
tray_linux() {
  BIN="$LOCAL/deco.chat.AppImage"
  UNITS="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
  command -v systemctl >/dev/null 2>&1 || { echo "skipped: no systemd here. Run: deco-chat watch"; return 0; }
  mkdir -p "$LOCAL" "$UNITS"
  curl -fsSL "$1" -o "$BIN.new" || fail "Couldn't download the deco.chat app ($1). Run this line again."
  chmod +x "$BIN.new"
  mv "$BIN.new" "$BIN"
  # A desktop with a tray (a StatusNotifier host) gets the app; else the service runs the same core with no menu.
  if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && busctl --user list 2>/dev/null | grep -q org.kde.StatusNotifierWatcher; then
    RUN="$BIN --menu-bar"; TARGET=graphical-session.target; TRAY=menu
  else
    RUN="$(vb) watch"; TARGET=default.target; TRAY=watch
  fi
  # Without FUSE 2 an AppImage can't mount itself: it unpacks each time instead.
  FUSE=""; ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2' || FUSE="Environment=APPIMAGE_EXTRACT_AND_RUN=1"
  cat > "$UNITS/deco-chat.service" <<UNIT
[Unit]
Description=deco.chat (menu bar app, or deco-chat watch)
After=$TARGET
PartOf=$TARGET

[Service]
ExecStart=$RUN
Environment=PATH=$HOME/.deco-chat/bin:$LOCAL:/usr/local/bin:/usr/bin:/bin
$FUSE
# Stop only the app or deco-chat watch: herdr-core keeps the Claudes.
KillMode=process
Restart=on-failure
RestartSec=30

[Install]
WantedBy=$TARGET
UNIT
  systemctl --user daemon-reload
  systemctl --user enable deco-chat.service >/dev/null 2>&1 || fail "Couldn't enable deco-chat.service. Run: systemctl --user enable --now deco-chat.service"
  systemctl --user restart deco-chat.service || fail "Couldn't start deco-chat.service. See: journalctl --user -u deco-chat"
  if [ "$TRAY" = menu ]; then echo "ok: $BIN (starts at login, deco-chat.service)"
  else echo "ok: no tray on this desktop, so deco-chat.service runs \`deco-chat watch\` (starts at login)"; fi
}

step "6/6 deco.chat app (menu bar)"
if [ -n "${DECO_CHAT_NO_TRAY:-}" ]; then echo "skipped (DECO_CHAT_NO_TRAY)"
elif [ -z "$ASSET" ]; then echo "skipped: no app for $(uname -s) $(uname -m) yet"
elif [ -n "$MAC_APP" ]; then tray_mac
else
  tray_latest
  tray_linux "$URL"
fi

if [ -n "$TRAY" ]; then
  if [ "$TRAY" = app ]; then printf '\n\033[1mDone.\033[0m The deco.chat app is open: your rooms in a window, and from the menu bar it keeps your agents running.\n'
  elif [ "$TRAY" = menu ]; then printf '\n\033[1mDone.\033[0m The deco.chat app is in the menu bar: it keeps your agents running, with no window.\n'
  else printf '\n\033[1mDone.\033[0m deco-chat.service keeps your agents running, with no window.\n'; fi
  printf 'In any room, add an agent for this computer in "Seus agents": it opens here, in the room'"'"'s folder.\n'
  printf 'To see them: hc ls (hc attach <terminal>), or the Herdr app.\n\n'
  exit 0
fi
printf '\n\033[1mDone.\033[0m Run the runner and leave it running: deco-chat watch\n'
printf 'In any room, add an agent for this computer in "Seus agents": it opens here, in the room'"'"'s folder.\n'
case ":$PATH_BEFORE:" in
  *":$LOCAL:"*) ;;
  *) printf '(add %s to your PATH first: export PATH="%s:$PATH")\n' "$LOCAL" "$LOCAL";;
esac
