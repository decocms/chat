#!/bin/sh
# Jump to a room's workspace: from a clicked chat.decocms.com/b/<id> link, else the room linked to this folder.
. ./lib.sh
room=$(printf '%s' "${HERDR_PLUGIN_CLICKED_URL:-}" | sed -nE 's#^https://(chat\.decocms\.com|vibebook\.dev)/b/([a-z0-9]*).*#\2#p')
if [ -z "$room" ]; then room=$(sed -n 's/^room_id=//p' .deco-chat .vibebook 2>/dev/null | head -1); fi
if [ -z "$room" ]; then "$HERDR" notification show "deco.chat" --body "No room here: click a chat.decocms.com/b/… link."; exit 0; fi
out=$(curl -s -H "Origin: https://chat.decocms.com" "http://127.0.0.1:${DECO_CHAT_HERDR_PORT:-${VIBEBOOK_HERDR_PORT:-47321}}/focus?room=$room" || true)
case "$out" in
  *'"ok":true'*) exit 0 ;;
  *) "$HERDR" notification show "deco.chat" --body "That room has no Claude on. Switch ✻ on in the room: https://chat.decocms.com/b/$room" ;;
esac
