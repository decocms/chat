# The old names (before the rename to deco.chat, Nov 2026) that the plugin's scripts still accept. lib.sh sources it.
# herdr-plugin.toml has the old site in its link pattern too: a .toml file cannot source this file. The final purge
# deletes this file (docs/workflow.md, "Old names").
# The old command of the CLI (the same CLI), its old folder and the old file that links a folder to a room.
OLD_CLI=vibebook
OLD_HOME="$HOME/.vibebook"
OLD_ROOM_FILE=.vibebook
# The hosts of a room link (https://<host>/b/<id>), as an extended regex.
ROOM_HOSTS='chat\.decocms\.com|vibebook\.dev'
# DECO_CHAT_<X> wins; else the old VIBEBOOK_<X>.
[ -n "$DECO_CHAT_HOME" ] || DECO_CHAT_HOME=$VIBEBOOK_HOME
[ -n "$DECO_CHAT_HERDR_PORT" ] || DECO_CHAT_HERDR_PORT=$VIBEBOOK_HERDR_PORT
