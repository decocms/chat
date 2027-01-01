import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
import { copyChatText } from "../clipboard";
import { copiedText } from "../model";
import type { Copied } from "./messageActions";

/** How long the button says "Copiado". */
const COPIED_MS = 1500;
type CopyProps = { message: ChatMessage; roomId: string; vb: ChatBridge };
function linkOf({ message, roomId }: CopyProps) {
  const thread =
    message.thread && message.thread !== "main"
      ? `?t=${encodeURIComponent(message.thread)}`
      : "";
  return `${location.origin}/b/${roomId}${thread}#m${message.id}`;
}
const textOf = ({ message, vb }: CopyProps) =>
  (message.text && copiedText(message, vb)) ||
  message.files?.map((file) => file.name).join("\n") ||
  "";

export type MessageCopy = ReturnType<typeof createMessageCopy>;
/** Copies a message's text or its link, and says how it went. */
export function createMessageCopy(props: () => CopyProps) {
  let issue = $state.raw<"empty" | "clipboard" | null>(null),
    copied = $state.raw<Copied>(null);
  let last: NonNullable<Copied> = "text",
    sequence = 0,
    reset: ReturnType<typeof setTimeout> | undefined;
  async function copy(what: NonNullable<Copied>) {
    last = what;
    const token = ++sequence,
      current = () => token === sequence;
    issue = null;
    copied = null;
    clearTimeout(reset);
    const text = what === "link" ? linkOf(props()) : textOf(props());
    if (!text) {
      issue = "empty";
      return;
    }
    try {
      await copyChatText(text);
    } catch {
      if (current()) issue = "clipboard";
      return;
    }
    if (!current()) return;
    // The button itself says it: its icon turns into ✓ and its tooltip reads "Copied", for a moment.
    copied = what;
    navigator.vibrate?.(15);
    reset = setTimeout(() => {
      copied = null;
    }, COPIED_MS);
  }
  $effect(() => () => {
    sequence++;
    clearTimeout(reset);
  });
  return {
    get issue() {
      return issue;
    },
    get copied() {
      return copied;
    },
    text: () => void copy("text"),
    link: () => void copy("link"),
    /** The same copy again, from a press: a browser can refuse one that no press started. */
    retry: () => void copy(last),
  };
}
