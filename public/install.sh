#!/bin/sh
# deco.chat CLI installer: curl -fsSL https://chat.decocms.com/install.sh | sh
# Puts the CLI in ~/.deco-chat and the command `deco-chat` in ~/.deco-chat/bin (linked into ~/.local/bin when it is on
# PATH). The CLI and the plugin's hooks need Node.js 18+: without one, it first puts the newest Node.js LTS in
# ~/.deco-chat/node (the official build from nodejs.org, its SHA-256 checked against that release's SHASUMS256.txt).
# No sudo: it writes only to ~/.deco-chat and ~/.local/bin. The plugin's hooks find that Node there.
# DECO_CHAT_NO_NODE=1: never download Node.js (Bun or your own Node runs the CLI, as before).
# DECO_CHAT_NODE_VERSION=v24.12.0: that Node.js release instead of the newest LTS.
# `| sh -s -- --node-only`: only the Node.js step (setup.sh and `deco-chat doctor --fix` run it so).
set -e
ORIGIN="${DECO_CHAT_ORIGIN:-https://chat.decocms.com}"
DIR="${DECO_CHAT_HOME:-$HOME/.deco-chat}"
NODE_DIR="$DIR/node"
NODE_ONLY=""
[ "${1:-}" = "--node-only" ] && NODE_ONLY=1
fail() { echo "$1" >&2; exit 1; }

# The major version of a node binary, else 0 (Node 16 installed fine, then every call said "hub did not start").
node_major() {
  M=$("$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)
  case "$M" in ''|*[!0-9]*) echo 0;; *) echo "$M";; esac
}
# The first Node.js 18+ here: on PATH, else the one this script put in ~/.deco-chat/node. "" when there is none.
NODE=""
for n in "$(command -v node 2>/dev/null || true)" "$NODE_DIR/bin/node"; do
  [ -n "$n" ] && [ -x "$n" ] || continue
  if [ "$(node_major "$n")" -ge 18 ]; then NODE="$n"; break; fi
  echo "Found Node.js $("$n" --version 2>/dev/null) at $n: deco.chat needs 18 or newer."
done

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"
  elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1"
  else openssl dgst -sha256 -r "$1"; fi | cut -d' ' -f1
}
# nodejs.org's name for this computer (darwin-arm64, linux-x64, linux-x64-musl…), else nothing.
node_platform() {
  case "$(uname -s)" in Darwin) os=darwin;; Linux) os=linux;; *) return 1;; esac
  case "$(uname -m)" in x86_64|amd64) arch=x64;; arm64|aarch64) arch=arm64;; *) return 1;; esac
  # An x64 shell on an Apple chip (Rosetta): the native build.
  [ "$os$arch" = darwinx64 ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null)" = 1 ] && arch=arm64
  if [ "$os" = linux ] && ls /lib/ld-musl-* >/dev/null 2>&1; then arch="$arch-musl"; fi
  echo "$os-$arch"
}
# One Node.js release into $TMP, its SHA-256 checked against the release's SHASUMS256.txt (a mismatch stops it all).
# Returns 1 when it does not run here: nodejs.org's Linux builds of Node.js 26 need libatomic.so.1, which slim
# systems lack (the 24 and 22 builds do not).
try_node() {
  FILE="node-$1-$PLAT.tar.gz"
  echo "Downloading Node.js $1 ($PLAT) from nodejs.org"
  curl -fsSL "https://nodejs.org/dist/$1/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt" || fail "Couldn't download SHASUMS256.txt of Node.js $1."
  WANT=$(awk -v f="$FILE" '$2 == f { print $1 }' "$TMP/SHASUMS256.txt")
  [ -n "$WANT" ] || { echo "nodejs.org has no $FILE."; return 1; }
  curl -fsSL "https://nodejs.org/dist/$1/$FILE" -o "$TMP/$FILE" || fail "Couldn't download $FILE."
  [ "$(sha256 "$TMP/$FILE")" = "$WANT" ] || fail "The SHA-256 of $FILE is not the one in SHASUMS256.txt. Nothing was installed."
  echo "ok: SHA-256 of $FILE matches SHASUMS256.txt"
  tar -xzf "$TMP/$FILE" -C "$TMP"
  rm -f "$TMP/$FILE"
  ERR=$("$TMP/node-$1-$PLAT/bin/node" --version 2>&1 >/dev/null) && return 0
  echo "Node.js $1 doesn't run on this computer: $(printf '%s\n' "$ERR" | head -n 1 | sed 's|^.*/bin/node: ||')"
  return 1
}
# Puts Node.js in ~/.deco-chat/node: the newest LTS line that runs here (nodejs.org/dist/index.json lists newest first;
# 22 and up, the first with WebSocket), or DECO_CHAT_NODE_VERSION.
install_node() {
  PLAT=$(node_platform) || fail "nodejs.org has no Node.js for $(uname -s) $(uname -m). Install Node.js 18+ (https://nodejs.org), then run this again."
  VERSIONS="${DECO_CHAT_NODE_VERSION:-}"
  if [ -z "$VERSIONS" ]; then
    INDEX=$(curl -fsSL https://nodejs.org/dist/index.json) || fail "Couldn't reach nodejs.org. Install Node.js 18+ (https://nodejs.org), then run this again."
    # The newest release of each LTS line, newest line first.
    VERSIONS=$(printf '%s\n' "$INDEX" | sed -n 's/.*"version":"\(v[0-9][0-9.]*\)".*"lts":"[^"]*".*/\1/p' |
      awk -F. '!seen[$1]++ && substr($1, 2) + 0 >= 22' | head -n 3)
  fi
  [ -n "$VERSIONS" ] || fail "Couldn't read the Node.js LTS releases from nodejs.org. Install Node.js 18+ (https://nodejs.org), then run this again."
  mkdir -p "$DIR"
  TMP=$(mktemp -d "$DIR/node-download.XXXXXX")
  trap 'rm -rf "$TMP"' EXIT
  for V in $VERSIONS; do
    if try_node "$V"; then
      rm -rf "$NODE_DIR"
      mv "$TMP/node-$V-$PLAT" "$NODE_DIR"
      NODE="$NODE_DIR/bin/node"
      echo "ok: Node.js $("$NODE" --version) at $NODE (no sudo)"
      return 0
    fi
    rm -rf "$TMP/node-$V-$PLAT"
  done
  fail "No Node.js from nodejs.org runs on this computer, so nothing was installed. Install Node.js 18+ with your system's package manager, then run this again."
}

RUN=""
if [ -n "$NODE" ]; then
  echo "ok: Node.js $("$NODE" --version) at $NODE"
  # A Node on PATH runs by name, as before (a version manager can change it); ours by its path.
  if [ "$NODE" = "$NODE_DIR/bin/node" ]; then RUN="$NODE"; else RUN=node; fi
elif [ -n "${DECO_CHAT_NO_NODE:-}" ]; then
  [ -z "$NODE_ONLY" ] && command -v bun >/dev/null 2>&1 && RUN=bun
  [ -n "$RUN" ] || fail "deco.chat needs Node.js 18+ (or Bun for the CLI alone), and DECO_CHAT_NO_NODE is set: nothing was downloaded. Install Node.js (https://nodejs.org), then run this again."
  echo "No Node.js 18+ here, and DECO_CHAT_NO_NODE is set: Bun runs the CLI (the plugin's hooks need Node.js)."
else
  echo "No Node.js 18+ here: deco.chat installs its own."
  install_node
  RUN="$NODE"
fi
[ -n "$NODE_ONLY" ] && exit 0

mkdir -p "$DIR/bin"
curl -fsSL "$ORIGIN/cli.mjs" -o "$DIR/cli.mjs"
cat > "$DIR/bin/deco-chat" <<SH
#!/bin/sh
exec "$RUN" "$DIR/cli.mjs" "\$@"
SH
chmod +x "$DIR/bin/deco-chat"
case ":$PATH:" in
  *":$HOME/.local/bin:"*) mkdir -p "$HOME/.local/bin"
    ln -sf "$DIR/bin/deco-chat" "$HOME/.local/bin/deco-chat"
    echo "deco.chat installed: $(command -v deco-chat || echo "$HOME/.local/bin/deco-chat")";;
  *) echo "deco.chat installed at $DIR/bin/deco-chat (add $DIR/bin to your PATH, or call it by that path)";;
esac
"$DIR/bin/deco-chat" --version >/dev/null 2>&1 || true
echo "Next: deco-chat login"
echo "To check this computer (Node.js, git, Claude Code, Codex, the plugin): deco-chat doctor"
