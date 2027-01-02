import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
import { selectedMessages, transcriptText } from "../clipboard";
import { messageAuthor } from "../model";

const FIELD =
  "input, textarea, [contenteditable]:not([contenteditable='false'])";
type Picked = NonNullable<ReturnType<typeof selectedMessages>>;

/** The picked part of each message as "[time, date] name: text" lines. */
function transcript(
  picked: Picked,
  list: readonly ChatMessage[],
  vb: ChatBridge,
) {
  const byId = new Map(
    list.flatMap((m) => [m, ...(m.group ?? [])]).map((m) => [String(m.id), m]),
  );
  return transcriptText(
    picked.flatMap((part) => {
      const m = byId.get(part.id);
      if (!m) return [];
      const files = m.files?.map((f) => f.name).join(", ");
      return [
        {
          when: `${vb.hhmm(m.ts)}, ${new Date(m.ts).toLocaleDateString(vb.locale)}`,
          who: messageAuthor(m, vb),
          text: part.whole ? m.text || files || part.text : part.text,
        },
      ];
    }),
  );
}

/**
 * A copy that takes in more than one message's text (names, avatars, marks, reactions) becomes "[time, date] name:
 * text" lines, as WhatsApp copies (Gimenes #3955), each with only the selected part of the message's text.
 * A selection in one message's text, also one that ends past it, copies only the selected text. Inside one message's
 * text and in a field, the browser copies as usual.
 */
export function copySelection(
  event: ClipboardEvent,
  list: readonly ChatMessage[],
  vb: ChatBridge,
) {
  const selection = window.getSelection();
  if (!event.clipboardData || !selection?.rangeCount || selection.isCollapsed)
    return;
  if (event.target instanceof Element && event.target.closest(FIELD)) return;
  const picked = selectedMessages(
    selection.getRangeAt(0),
    event.currentTarget as Element,
  );
  if (!picked) return;
  const only = picked.length === 1 ? picked[0] : null;
  const text =
    only && !only.head && only.text ? only.text : transcript(picked, list, vb);
  if (!text) return;
  event.clipboardData.setData("text/plain", text);
  event.preventDefault();
}
