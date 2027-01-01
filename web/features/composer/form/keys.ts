import { startEditing } from "../../chat/editing";
import { lastEditable } from "../../chat/model";
import type { ComposerEntry, ComposerState } from "../drafts";
import type { ComposerProps } from "../types";

const plainUp = (event: KeyboardEvent) =>
  event.key === "ArrowUp" &&
  !event.shiftKey &&
  !event.altKey &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.isComposing;
/** ArrowUp in an empty composer edits your last message here, in place (like Discord). */
export function editLast(
  event: KeyboardEvent,
  draft: ComposerState,
  { room, thread }: Pick<ComposerProps, "room" | "thread">,
) {
  if (!plainUp(event) || draft.text || draft.attachments.length) return false;
  const last = lastEditable(room, thread);
  if (!last) return false;
  event.preventDefault();
  startEditing(room.id, last.id);
  return true;
}
/** Escape drops the reply. */
export function dropReply(
  event: KeyboardEvent,
  draft: ComposerState,
  entry: ComposerEntry,
) {
  if (event.key !== "Escape" || !draft.replyId) return false;
  event.preventDefault();
  event.stopPropagation();
  entry.clearReply();
  return true;
}
