#!/bin/sh
# "This computer" in one line: curl -fsSL https://chat.decocms.com/setup.sh | sh
# Everything a computer needs so "✻ Ligar Claude" in a room opens a Claude Code here, each step skipped when it's done:
# the deco-chat CLI, the deco-chat plugin in Claude Code, herdr (herdr.dev), the login, and the deco.chat menu bar app
# (decocms/chat-desktop, docs/app.md; it ships herdr-core, runs `deco-chat watch`, and starts at login). The runner opens each agent
# in a herdr-core terminal with no window (owner, Dec 2026: herdr-core only; the old herdr plugin is removed).
# DECO_CHAT_NO_TRAY=1 skips the app (VIBEBOOK_NO_TRAY=1, the old name, too).
# macOS (Dec 2026): the app is the deco.chat desktop client (decocms/chat-desktop, a native window for the rooms) and
# the menu bar app in one; same release files, same ~/Applications/deco.chat.app. At login it starts in the menu bar only.
# macOS with the app (Dec 2026): the app's own binary is the deco-chat CLI. ~/.local/bin/deco-chat links to it, a bun
# or npm install of the CLI is removed, and the CLI updates only with the app (the menu, or setup.sh again).
set -e
ORIGIN="${DECO_CHAT_ORIGIN:-${VIBEBOOK_ORIGIN:-https://chat.decocms.com}}"
# The repo of the app's releases when the server gives no link for a file (it always does since Dec 2026: the app is
# released by decocms/chat-desktop, v<version>; up to 1.10.59 by this repo, tray-v<version>). The server's link wins:
# only it knows which repo has that tag.
TRAY_REPO="${DECO_CHAT_TRAY_REPO:-${VIBEBOOK_TRAY_REPO:-}}"
LOCAL="$HOME/.local/bin"
PATH_BEFORE="$PATH"
export PATH="$HOME/.deco-chat/bin:$HOME/.vibebook/bin:$LOCAL:$PATH"
# The CLI command: deco-chat, or its old name vibebook (a CLI from before 1.8.1 has only that one). On macOS with the
# app: the app's binary, through its link.
# app: the app's binary (the new app's, unpacked in step 1, until step 6 puts it in place and links it).
APP_CLI=""
vb() { if [ -n "$APP_CLI" ]; then echo "$APP_CLI"; else command -v deco-chat 2>/dev/null || command -v vibebook 2>/dev/null; fi; }
step() { printf '\n\033[1m%s\033[0m\n' "$1"; }
fail() { printf '\n\033[31m%s\033[0m\n' "$1" >&2; exit 1; }

# Before 1.7.0 the CLI talks to vibebook.dev, which is gone: every call gives "unreachable (410)", and its own
# `vibebook update` can't reach a server to update from (Pedro, tray beta). An older one is replaced, not kept.
MIN_CLI=1.7.0
# True when version $1 is older than $2 (x.y.z).
older() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" = "$1" ]; }
cli_version() { "$(vb)" --version 2>/dev/null | head -1 | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' || echo 0.0.0; }

# The app for this computer, if there is one: the file name after deco.chat- in a release.
ASSET=""
if [ -z "${DECO_CHAT_NO_TRAY:-${VIBEBOOK_NO_TRAY:-}}" ]; then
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
    for name in deco-chat vibebook; do
      f="$d/$name"
      [ -e "$f" ] || [ -L "$f" ] || continue
      t=$(readlink "$f" 2>/dev/null || true)
      [ "$t" != "$APP_BIN" ] || continue
      case "$t" in
        *node_modules/@decocms/chat/*) pkg=@decocms/chat;;
        *node_modules/vibebook.dev/*) pkg=vibebook.dev;;
        *) pkg="";;
      esac
      if [ -n "$pkg" ]; then
        case "$d" in
          *.bun*) set -- "$(command -v bun || echo "$HOME/.bun/bin/bun")" remove -g "$pkg";;
          *) set -- "$(command -v npm || echo npm)" rm -g "$pkg";;
        esac
        if "$@" >/dev/null 2>&1; then echo "removed $pkg ($*): the app's deco-chat is the CLI now"
        else echo "warning: couldn't remove $f. Run: $*"; fi
      elif [ "$d" = "$HOME/.deco-chat/bin" ] || [ "$d" = "$HOME/.vibebook/bin" ]; then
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
    # The npm package is @decocms/chat; the old one (vibebook.dev) is removed first, as both own the vibebook command.
    if command -v npm >/dev/null 2>&1 && npm ls -g vibebook.dev >/dev/null 2>&1; then
      { npm rm -g vibebook.dev && npm i -g @decocms/chat@latest; } >/dev/null 2>&1 || fail "Couldn't update deco-chat. Run: npm rm -g vibebook.dev && npm i -g @decocms/chat"
    elif command -v npm >/dev/null 2>&1 && npm ls -g @decocms/chat >/dev/null 2>&1; then
      npm i -g @decocms/chat@latest >/dev/null 2>&1 || fail "Couldn't update deco-chat. Run: npm i -g @decocms/chat@latest"
    else curl -fsSL "$ORIGIN/install.sh" | sh; fi
    hash -r 2>/dev/null || true
    V=$(cli_version)
    older "$V" "$MIN_CLI" && fail "deco-chat at $(vb) is still $V. Remove it, then run this line again."
  fi
  echo "ok: $(vb) $V"
else step "1/6 deco-chat CLI"; curl -fsSL "$ORIGIN/install.sh" | sh; fi

step "2/6 deco-chat in Claude Code"
command -v claude >/dev/null 2>&1 || fail "Claude Code not found. Install it (https://claude.com/claude-code), then run this line again."
claude plugin marketplace add decocms/chat >/dev/null 2>&1 || true
# The marketplace is deco-chat. Claude Code keeps one name for each source, so a machine that added the repo before
# Nov 2026 keeps its old name, and its plugin stays deco-chat@<that name>. Renaming it would remove the plugin first.
CLAUDE_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
MK=deco-chat
grep -qs '"deco-chat": *{' "$CLAUDE_DIR/plugins/known_marketplaces.json" || ! grep -qs '"vibebook": *{' "$CLAUDE_DIR/plugins/known_marketplaces.json" || MK=vibebook
claude plugin marketplace update "$MK" >/dev/null 2>&1 || true
claude plugin install "deco-chat@$MK" >/dev/null 2>&1 || fail "Couldn't install the deco-chat plugin. Run: claude plugin install deco-chat@$MK"
# The old plugin (vibebook@<marketplace>) becomes its stub: commands that point to deco-chat and no room hooks.
claude plugin list 2>/dev/null | grep -q "vibebook@$MK" && { claude plugin update "vibebook@$MK" >/dev/null 2>&1 || true; }
echo "ok"

step "3/6 herdr (where your Claudes open, herdr.dev)"
if command -v herdr >/dev/null 2>&1; then echo "ok: $(command -v herdr)"
else curl -fsSL https://herdr.dev/install.sh | sh; command -v herdr >/dev/null 2>&1 || fail "herdr didn't install. See https://herdr.dev"; fi

step "4/6 herdr-core (the terminals your agents run in)"
# The deco.chat plugin in herdr ran a second kind of runner in a herdr tab. Since 1.10.10 only `deco-chat watch` (the
# app, or deco-chat.service) runs the runner, in herdr-core: the plugin (and its old id) is removed.
for p in deco-chat vibebook; do
  if herdr plugin list --plugin "$p" 2>/dev/null | grep -q "^- $p "; then herdr plugin uninstall "$p" >/dev/null 2>&1 || true; fi
done
if command -v hc >/dev/null 2>&1; then echo "ok: $(command -v hc)"
else echo "the deco.chat app ships herdr-core (hc). Without the app, install herdr-core from https://herdr.dev"; fi

step "5/6 Connect this computer"
# The CLI moved its folder to ~/.deco-chat (step 1 ran it once, which moves an old ~/.vibebook).
CLI_HOME="${DECO_CHAT_HOME:-${VIBEBOOK_HOME:-}}"
[ -n "$CLI_HOME" ] || { CLI_HOME="$HOME/.deco-chat"; [ -e "$CLI_HOME" ] || [ ! -d "$HOME/.vibebook" ] || CLI_HOME="$HOME/.vibebook"; }
SESSION="$CLI_HOME/session.json"
# A session made for another server (vibebook.dev, before CLI 1.7.0) is no connection here: set aside, log in again.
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
  # The app's binary is the CLI: ~/.local/bin/deco-chat (and the old name) link to it, ~/.local/bin is on the login
  # shell's PATH, and no other deco-chat comes first. The app links them again on each start.
  mkdir -p "$LOCAL"
  for name in deco-chat vibebook; do ln -sfn "$APP_BIN" "$LOCAL/$name"; done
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
Environment=PATH=$HOME/.deco-chat/bin:$HOME/.vibebook/bin:$LOCAL:/usr/local/bin:/usr/bin:/bin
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
if [ -n "${DECO_CHAT_NO_TRAY:-${VIBEBOOK_NO_TRAY:-}}" ]; then echo "skipped (DECO_CHAT_NO_TRAY)"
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
