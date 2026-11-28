# Shared by the plugin's scripts: where the deco-chat CLI (old name: vibebook) and its folder are.
VB=$(command -v deco-chat 2>/dev/null || command -v vibebook 2>/dev/null || true)
[ -n "$VB" ] || { VB="$HOME/.deco-chat/bin/deco-chat"; [ -x "$VB" ] || [ ! -x "$HOME/.vibebook/bin/vibebook" ] || VB="$HOME/.vibebook/bin/vibebook"; }
# ~/.deco-chat; the old ~/.vibebook until the CLI moves it there (it leaves a link with the old name).
VB_HOME="${DECO_CHAT_HOME:-${VIBEBOOK_HOME:-}}"
[ -n "$VB_HOME" ] || { VB_HOME="$HOME/.deco-chat"; [ -e "$VB_HOME" ] || VB_HOME="$HOME/.vibebook"; }
HERDR=${HERDR_BIN_PATH:-herdr}
