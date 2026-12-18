#!/bin/sh
# Runs one of the plugin's Node.js hooks (allow-cli.mjs, stop-listen.mjs) with the Node.js on PATH, else the one that
# install.sh puts in ~/.deco-chat/node (a machine with only the app and the native Claude Code has no node on PATH).
# No Node.js: one line on stderr and exit 0. These hooks run on each Bash call and each turn, in any folder, so they
# never fail Claude's turn; `deco-chat doctor` names the missing Node.js, and `deco-chat doctor --fix` installs it.
N=$(command -v node 2>/dev/null) || N="${DECO_CHAT_HOME:-$HOME/.deco-chat}/node/bin/node"
if [ ! -x "$N" ]; then
  echo "deco-chat: the plugin's hook $1 needs Node.js 18+, and there is none here. Run: deco-chat doctor --fix" >&2
  exit 0
fi
"$N" "$(dirname "$0")/$1" || true
