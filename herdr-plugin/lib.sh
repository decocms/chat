# Shared by the plugin's scripts: where the deco-chat CLI and its folder are.
VB=$(command -v deco-chat 2>/dev/null || true)
[ -n "$VB" ] || VB="$HOME/.deco-chat/bin/deco-chat"
VB_HOME="${DECO_CHAT_HOME:-$HOME/.deco-chat}"
HERDR=${HERDR_BIN_PATH:-herdr}
