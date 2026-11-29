# The old names (before the rename to deco.chat, Nov 2026) that the .sh hooks still accept. Each hook sources this
# file from its own folder. The .mjs hooks have the same in legacy.mjs. The final purge deletes both files
# (docs/workflow.md, "Old names").
# The old command of the CLI (the same CLI) and the old file that links a folder to a room.
OLD_CLI=vibebook
OLD_ROOM_FILE=.vibebook
# The hosts of a room link (https://<host>/b/<id>) in README, AGENTS.md or CLAUDE.md, as an extended regex.
ROOM_HOSTS='chat\.decocms\.com|vibebook\.dev'
# The CLI: deco-chat, or its old command (a machine that has only that one).
dc_cli() { command -v deco-chat || command -v "$OLD_CLI"; }
# The CLI command to tell Claude: deco-chat, or the old command on a machine that has only that one.
dc_name() { command -v deco-chat >/dev/null 2>&1 || { command -v "$OLD_CLI" >/dev/null 2>&1 && echo "$OLD_CLI" && return; }; echo deco-chat; }
# DECO_CHAT_<X> wins; else the old VIBEBOOK_<X>. Not exported: the CLI reads both names itself.
[ -n "$DECO_CHAT_ROOM" ] || DECO_CHAT_ROOM=$VIBEBOOK_ROOM
[ -n "$DECO_CHAT_PERMISSION_WAIT" ] || DECO_CHAT_PERMISSION_WAIT=$VIBEBOOK_PERMISSION_WAIT
[ -n "$DECO_CHAT_QUESTION_WAIT" ] || DECO_CHAT_QUESTION_WAIT=$VIBEBOOK_QUESTION_WAIT
# The CLI folder with the listen pid files: DECO_CHAT_HOME, else VIBEBOOK_HOME, else the old ~/.vibebook (the hooks
# look in ~/.deco-chat too).
DC_HOME="${DECO_CHAT_HOME:-${VIBEBOOK_HOME:-$HOME/.vibebook}}"
