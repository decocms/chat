import type { ComposerState } from "../drafts";
import { composedText } from "../model";

/** There is something to send: a text, a passage that an app quoted, or a file. */
export const hasContent = (draft: ComposerState) =>
  /\S/.test(draft.text) ||
  draft.quotes.length > 0 ||
  draft.attachments.length > 0;
/** A file is not on the server yet. */
export const uploads = (draft: ComposerState) =>
  draft.attachments.some(
    (item) => item.phase === "queued" || item.phase === "uploading",
  );
/** What the message would say has a text. */
export const hasText = (draft: ComposerState) => /\S/.test(composedText(draft));
