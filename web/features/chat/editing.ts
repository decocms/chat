import { createCell } from "../../lib/cell.svelte";

/** The one message being edited in place, like Discord (only one at a time). Outside the message because the composer opens it
 *  too (ArrowUp in an empty composer edits your last message), and the composer is not inside the message list.
 *  `returnTo` is what had focus before: closing the editor gives focus back to it (the composer, after ArrowUp). */
export type MessageEdit = {
  room: string;
  id: number;
  returnTo: HTMLElement | null;
};
export const editingMessage = createCell<MessageEdit | null>(null);

export function startEditing(room: string, id: number) {
  const focused = document.activeElement;
  editingMessage.set({
    room,
    id,
    returnTo: focused instanceof HTMLElement ? focused : null,
  });
}

/** Closes the editor of this message (none other), and gives focus back to where it came from. */
export function stopEditing(id: number) {
  const current = editingMessage.peek();
  if (current?.id !== id) return;
  editingMessage.set(null);
  if (current.returnTo?.isConnected) current.returnTo.focus();
}

/** The words of a message that the phone's Back left while you edited it, for the next time, until the page loads again.
 *  `from` is the text that you started from: an edit from somewhere else makes the words old. */
const left = new Map<string, { from: string; text: string }>();
type Edited = { room: string; id: number; me: string };
const keyOf = ({ room, id, me }: Edited) => JSON.stringify([me, room, id]);

export function keepEdit(edited: Edited, from: string, text: string) {
  if (text !== from && text.trim()) left.set(keyOf(edited), { from, text });
}
/** Gives the words once: Cancelar after that leaves nothing. */
export function takeEdit(edited: Edited, from: string) {
  const kept = left.get(keyOf(edited));
  left.delete(keyOf(edited));
  return kept?.from === from ? kept.text : null;
}
