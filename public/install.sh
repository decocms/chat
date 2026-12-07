#!/bin/sh
# deco.chat CLI installer: curl -fsSL https://chat.decocms.com/install.sh | sh
# Puts the CLI in ~/.deco-chat and the command `deco-chat` in ~/.deco-chat/bin (linked into ~/.local/bin when it is on
# PATH).
set -e
ORIGIN="${DECO_CHAT_ORIGIN:-https://chat.decocms.com}"
DIR="${DECO_CHAT_HOME:-$HOME/.deco-chat}"
if command -v node >/dev/null 2>&1; then RUN=node; elif command -v bun >/dev/null 2>&1; then RUN=bun; else
  echo "deco.chat needs Node.js 18+ or Bun. Install one (https://bun.com) and run this again." >&2; exit 1; fi
mkdir -p "$DIR/bin"
curl -fsSL "$ORIGIN/cli.mjs" -o "$DIR/cli.mjs"
cat > "$DIR/bin/deco-chat" <<SH
#!/bin/sh
exec $RUN "$DIR/cli.mjs" "\$@"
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
