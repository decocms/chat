import type { ChatBridge } from "../../app/chatTypes";
import type { OrphanDraft } from "./drafts";

/** A draft whose thread is gone, as one text to read and copy: all that it has. */
export function orphanText(draft: OrphanDraft | null, t: ChatBridge["t"]) {
  if (!draft) return "";
  const { scope, state } = draft;
  return [
    `Thread: ${scope.thread}`,
    state.text,
    state.replyId ? `Reply: ${state.replyId}` : "",
    ...state.attachments.map(
      (item) =>
        `${item.name} (${item.type}, ${item.size} bytes; ${item.phase})`,
    ),
    state.poll.question ? `Poll: ${state.poll.question}` : "",
    state.poll.multi ? t("Permitir várias respostas") : "",
    ...state.poll.options.filter(Boolean),
  ]
    .filter(Boolean)
    .join("\n\n");
}
