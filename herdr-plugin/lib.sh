# Shared by the plugin's scripts: where the deco-chat CLI and its folder are. The old names: legacy.sh.
. ./legacy.sh
VB=$(command -v deco-chat 2>/dev/null || command -v "$OLD_CLI" 2>/dev/null || true)
[ -n "$VB" ] || { VB="$HOME/.deco-chat/bin/deco-chat"; [ -x "$VB" ] || [ ! -x "$OLD_HOME/bin/$OLD_CLI" ] || VB="$OLD_HOME/bin/$OLD_CLI"; }
# ~/.deco-chat; the old folder until the CLI moves it there (it leaves a link with the old name).
VB_HOME="${DECO_CHAT_HOME:-}"
[ -n "$VB_HOME" ] || { VB_HOME="$HOME/.deco-chat"; [ -e "$VB_HOME" ] || VB_HOME="$OLD_HOME"; }
HERDR=${HERDR_BIN_PATH:-herdr}
