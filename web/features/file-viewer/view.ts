import { viewerKind } from "./model";
import type { ViewerState } from "./session";

/** While the dialog animates out, it keeps the file it showed: closing resets the session at once, and the dialog would
 *  empty and take the large viewer's place (top left) as it goes (Gimenes #5629). Inline, the live state.
 *  Gives what to draw for each state of the session, which starts at `first`. */
export function keepLast(first: ViewerState, inline: () => boolean) {
  let last = first;
  return (now: ViewerState): ViewerState =>
    now.open || inline()
      ? (last = now)
      : { ...last, open: false, closingUnconfirmed: now.closingUnconfirmed };
}
/** The file's kind, known from its metadata, so the stage's layout does not jump when the content arrives. */
export const kindOf = ({ file, content }: ViewerState) =>
  file ? viewerKind(file.type, file.name) : content?.kind;
/** The dialog opens once the file's kind is known, so it never shows the large viewer for a frame. It then stays open:
 *  the image stage has a fixed size, and the <img> is invisible until it has its natural size (Gimenes #6014). */
export const canShow = ({ open, file, content, phase }: ViewerState) =>
  open && (!!file || !!content || phase === "error");
export const isPinned = ({ room, target }: ViewerState) =>
  room?.pins?.some((pin) => pin.kind === "file" && pin.ref === target?.id);
/** The files of the opened file's kind (images, PDFs, …) in its thread, in order (only the messages the room has
 *  loaded), and where the opened one is among them. */
export function filesAlong(view: ViewerState) {
  const { room } = view,
    id = view.target?.id,
    home = room?.messages.find((message) =>
      message.files?.some((file) => file.id === id),
    );
  if (!room || !id || !home) return { files: [], at: -1 };
  const kind = kindOf(view);
  const files = room.messages
    .filter((message) => message.thread === home.thread)
    .flatMap((message) => message.files ?? [])
    .filter((file) => viewerKind(file.type, file.name) === kind);
  return { files, at: files.findIndex((file) => file.id === id) };
}
const localeOf = (lang: "pt" | "en") => (lang === "en" ? "en" : "pt-BR");
/** Who sent the file, and when. */
export function sentText({ file, room }: ViewerState, lang: "pt" | "en") {
  if (!file) return "";
  const who = room?.names?.[file.author] ?? file.author.split("@")[0];
  const when = new Date(file.ts).toLocaleString(localeOf(lang), {
    dateStyle: "short",
    timeStyle: "short",
  });
  return `${who} · ${when}`;
}
export function sizeText(bytes: number | undefined, lang: "pt" | "en") {
  if (!bytes) return "";
  const mega = bytes >= 1_000_000;
  return new Intl.NumberFormat(localeOf(lang), {
    style: "unit",
    unit: mega ? "megabyte" : "kilobyte",
    maximumFractionDigits: 1,
  }).format(bytes / (mega ? 1_000_000 : 1_000));
}
