import { kb } from "../../../app/panels";
import type { ChatActions, ChatBridge } from "../../../app/chatTypes";
import type { Attachment } from "../../../../shared/room";

export const fileUrl = (roomId: string, file: Attachment) =>
  `/api/books/${encodeURIComponent(roomId)}/files/${encodeURIComponent(file.id)}`;

const isMarkdownOrText = (file: Attachment) =>
  file.type === "text/markdown" ||
  file.type === "text/plain" ||
  /\.(md|markdown|txt)$/i.test(file.name);

/** Read beside the chat (HTML, Markdown, text): open there by default, so you can keep chatting while you read. */
export const readsBeside = (file: Attachment) =>
  file.type === "text/html" || isMarkdownOrText(file);

/** A sound or a video: it plays in the message. */
export const isPlayed = (file: Attachment) =>
  /^(audio|video)\//.test(file.type);

/** Text you read (Markdown, plain text) gets the page icon; anything else the plain file. */
export const fileIcon = (file: Attachment) =>
  isMarkdownOrText(file) ? ("file-06" as const) : ("file-02" as const);

const extension = (file: Attachment) =>
  (file.name.split(".").pop() ?? "").toUpperCase();
export const fileMeta = (file: Attachment) =>
  `${extension(file)} · ${kb(file.size)}`;

/** The tool of a room app (`apps/<tool>.html`), or null for any other file. */
export const roomAppTool = (file: Attachment) =>
  !file.embed &&
  file.type === "text/html" &&
  /^apps\/[\w.-]+\.html$/.test(file.name)
    ? file.name.slice(5, -5)
    : null;

export const appMeta = (vb: ChatBridge, file: Attachment) =>
  vb.t("App · {who}", { who: vb.name(file.author) });

/** A plain click on a file's link opens it in the app. Any other click (a new tab, a download) is the browser's. A link
 *  that is no longer on the page does nothing. */
export function openFileLink(
  event: MouseEvent,
  file: Attachment,
  actions: Pick<ChatActions, "openFile">,
) {
  if (
    !(event.currentTarget instanceof HTMLElement) ||
    !event.currentTarget.isConnected
  ) {
    event.preventDefault();
    return;
  }
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  actions.openFile(file);
}
