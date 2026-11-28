#!/bin/sh
# The runner pane. Needs a login once; then it keeps one Claude per room you switched on.
. ./lib.sh
if [ ! -x "$VB" ]; then echo "deco-chat CLI missing: curl -fsSL https://chat.decocms.com/install.sh | sh"; exec sleep 86400; fi
if [ ! -f "$VB_HOME/session.json" ]; then
  echo "First time: connecting this machine to deco.chat (your browser opens)…"
  "$VB" login || { echo "Login didn't finish. Run: deco-chat login"; exec sleep 86400; }
fi
exec "$VB" herdr
