#!/bin/sh
# deco.chat CLI installer: curl -fsSL https://chat.decocms.com/install.sh | sh
# Puts the CLI in ~/.deco-chat and the command `deco-chat` in ~/.deco-chat/bin (linked into ~/.local/bin when it is on
# PATH).
set -e
ORIGIN="${DECO_CHAT_ORIGIN:-https://chat.decocms.com}"
DIR="${DECO_CHAT_HOME:-$HOME/.deco-chat}"
# The runtime's absolute path: the shim also runs from the deco.chat app and launchd, whose PATH has no nvm, fnm, volta
# or Homebrew (a bare `node` there was "exec: node: not found", Dec 2026). The shim falls back to PATH only when that
# file is gone (an nvm version removed).
RUN=$(command -v node || command -v bun || true)
case "$RUN" in /*) ;; *)
  echo "deco.chat needs Node.js 18+ or Bun. Install one (https://bun.com) and run this again." >&2; exit 1;; esac
mkdir -p "$DIR/bin"
curl -fsSL "$ORIGIN/cli.mjs" -o "$DIR/cli.mjs"
# On macOS bin/deco-chat can be a link to the deco.chat app's own binary: write a new file, never through the link (it
# replaced the app's CLI with this shim, Dec 2026).
rm -f "$DIR/bin/deco-chat"
cat > "$DIR/bin/deco-chat" <<SH
#!/bin/sh
R="$RUN"; [ -x "\$R" ] || R=$(basename "$RUN")
exec "\$R" "$DIR/cli.mjs" "\$@"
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
