import { composerError } from "../composer/model";
import type { ComposerProps } from "../composer/types";
import type { DocumentPane } from "../documents/types";
import { paneIcons, paneLabel } from "../documents/paneIcons";
import { epicStatus, epicStatusLook } from "../room-sidebar/model";
import type { Epic } from "../../../shared/room";
import type { SidePanelItem } from "../room-shell/sidePanel";
import type { IconName } from "../../lib/studio/icons";

type T = (text: string, vars?: Record<string, string | number>) => string;

/** The bar's second line says one thing: what waits for you here, else what you left unsent (and why, when a file of it
 *  did not go), else where you are. */
export type BarLine = {
  kind: "waiting" | "failed" | "draft" | "done" | "normal";
  text: string;
};
/** The same line in a conversation. Its field is on screen with what you left unsent, so the line does not say
 *  that; it says that the thread is done. */
export function topLine(
  input: { waiting: boolean; done: boolean; room: string; normal: string },
  t: T,
): BarLine {
  if (input.waiting) return { kind: "waiting", text: t("Esperando você") };
  if (input.done)
    return {
      kind: "done",
      text: [t("Feito"), input.room].filter(Boolean).join(" · "),
    };
  return { kind: "normal", text: input.normal };
}
/** In the map, under the open thread's name: its status, and how many of its tasks are done. */
export const threadLine = (epic: Epic | undefined, tasks: string, t: T) =>
  [epic ? t(epicStatusLook(epicStatus(epic)).label) : "", tasks]
    .filter(Boolean)
    .join(" · ");
export function barLine(
  input: {
    waiting: boolean;
    /** Why a file of the draft did not go. */
    failed?: string | null;
    draft: string | null;
    normal: string;
  },
  t: T,
): BarLine {
  if (input.waiting) return { kind: "waiting", text: t("Esperando você") };
  if (input.draft !== null && input.failed)
    return { kind: "failed", text: input.failed };
  if (input.draft !== null)
    return {
      kind: "draft",
      text: input.draft
        ? t("Rascunho: {text}", { text: input.draft })
        : t("Rascunho"),
    };
  return { kind: "normal", text: input.normal };
}

/** What you left in a thread's composer, on one line: its text, else that there is something. Null: nothing. */
export function draftText(input: {
  text: string;
  quotes: number;
  attachments: readonly { name: string }[];
  voice: boolean;
}): string | null {
  const text = input.text.replace(/\s+/g, " ").trim();
  if (text) return text.slice(0, 80);
  if (input.attachments.length) return input.attachments[0]!.name;
  return input.voice || input.quotes ? "" : null;
}

/** What the bar reads of a composer's draft. */
export type Unsent = {
  text: string;
  quotes: readonly unknown[];
  attachments: readonly { name: string; phase: string; error?: string }[];
};
/** What the composer has that you did not send, on one line. `voice`: a voice message waits in it. */
export const unsentText = (draft: Unsent | undefined, voice: boolean) =>
  draft
    ? draftText({
        text: draft.text,
        quotes: draft.quotes.length,
        attachments: draft.attachments,
        voice,
      })
    : null;
/** The draft of the thread that the composer writes to. */
export const draftOf = ({ drafts, room, thread }: ComposerProps) =>
  drafts.entry({ account: room.me, roomId: room.id, thread }).state;
/** The pencil of the bar over a pane: what it does, and the dot of what you left unsent. */
export function pencilLook(unsent: string | null, t: T) {
  const draft = unsent !== null;
  return {
    label: t(draft ? "Continuar o rascunho" : "Escrever mensagem"),
    draft,
  };
}

/** The file of the draft that did not go: why, then its name. */
export function failedFile(
  attachments: readonly { name: string; phase: string; error?: string }[],
  t: T,
): string | null {
  const file = attachments.find((item) => item.phase === "error");
  return file
    ? `${composerError(file.error || "failed", t)} ${file.name}`
    : null;
}

/** The room's two lists, in its bar. */
export type RoomTab = "threads" | "chat";
export type MapPlace = {
  id: RoomTab | "new" | "call" | DocumentPane;
  label: string;
  icon: IconName;
  count: string;
  current: boolean;
};
type Here = RoomTab | DocumentPane;
type PlacesInput = {
  panes: readonly SidePanelItem[];
  /** A DM, a group or the smart Inbox has no threads list. */
  threads: boolean;
  /** The room's own conversation: its name there ("Chat da sala", "Conversa"). */
  chat: string;
  thread: string;
  /** The pane on screen, or the threads list, or the conversation. */
  here: Here;
  /** You can start a thread here. */
  starts: boolean;
  /** A DM or a group: the call has a place of its own ("Ligar para Ana"). Null: no call can start here. */
  call: string | null;
  en: boolean;
};
const placeOf = (
  id: MapPlace["id"],
  label: string,
  icon: IconName,
  current = false,
): MapPlace => ({ id, label, icon, count: "", current });

/** What is large in the drawer of each page, in its order: what you do there first. The bar under it has Threads and the
 *  chat, but not over a pane. */
function mainPlaces({
  call,
  here,
  thread,
  threads,
}: PlacesInput): MapPlace["id"][] {
  if (here !== "chat" && here !== "threads")
    return ["threads", "chat", "doc", "people"];
  if (here === "chat" && thread !== "main")
    return ["doc", "files", "apps", "search"];
  return threads
    ? ["new", "search", "doc", "people"]
    : ["search", call ? "call" : "reminders", "files", "apps"];
}
const SMALL: readonly MapPlace["id"][] = [
  "doc",
  "people",
  "files",
  "apps",
  "decisions",
  "reminders",
  "view",
  "search",
];
/** Where the drawer goes in this room: the main places of this page, large, and the rest under them. */
export function mapPlaces(input: PlacesInput): {
  main: MapPlace[];
  rest: MapPlace[];
} {
  const { call, chat, en, here, panes, starts, thread, threads } = input;
  const all = new Map<MapPlace["id"], MapPlace>();
  const has = (place: MapPlace) => all.set(place.id, place);
  for (const { pane, label, icon, count } of panes)
    has({ id: pane, label, icon, count, current: here === pane });
  // Inside the Doc pane (documents/decisionsInDoc.ts): where there is a Doc.
  if (all.has("doc"))
    has(
      placeOf(
        "decisions",
        paneLabel("decisions", en),
        paneIcons.decisions,
        here === "decisions",
      ),
    );
  if (threads)
    has(placeOf("threads", "Threads", "layers-two-01", here === "threads"));
  has(
    placeOf(
      "chat",
      chat,
      "message-dots-square",
      here === "chat" && thread === "main",
    ),
  );
  has(placeOf("search", en ? "Search" : "Buscar", "search-md"));
  if (starts) has(placeOf("new", en ? "New thread" : "Nova thread", "plus"));
  if (call) has(placeOf("call", call, "phone"));
  // With no list, the bar has no tab back from a thread to the conversation (the smart Inbox).
  const small: readonly MapPlace["id"][] =
    !threads && thread !== "main" ? ["chat", ...SMALL] : SMALL;
  const large = mainPlaces(input),
    find = (id: MapPlace["id"]) => all.get(id) ?? [];
  return {
    main: large.flatMap(find),
    rest: small.filter((id) => !large.includes(id)).flatMap(find),
  };
}

/** After the bar comes back in the composer's place, a second tap of the same finger is not a press. */
export const BAR_GUARD_MS = 600;

/** What a screen reader says of the name that opens the drawer: where you are, the line under it, and what a tap does. */
export const placeLabel = (title: string, line: BarLine, open: boolean, t: T) =>
  [title, line.text, t(open ? "Fechar ações" : "Abrir ações")]
    .filter(Boolean)
    .join(". ");
