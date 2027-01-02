import { composerError } from "../composer/model";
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
/** The same line at the top of a conversation. Its field is on screen with what you left unsent, so the line does not say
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

/** The same, of a draft as the composer has it now. */
export const unsentText = (
  draft: {
    text: string;
    quotes: readonly unknown[];
    attachments: readonly { name: string }[];
  },
  voice: boolean,
) =>
  draftText({
    text: draft.text,
    quotes: draft.quotes.length,
    attachments: draft.attachments,
    voice,
  });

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

export type MapPlace = {
  id: "threads" | "chat" | DocumentPane;
  label: string;
  icon: IconName;
  count: string;
  current: boolean;
};
/** Where the map goes in this room: the main places, large, and the rest under them. `here`: the pane on screen, or the
 *  threads list, or the conversation. */
export function mapPlaces(input: {
  panes: readonly SidePanelItem[];
  /** A DM, a group or the smart Inbox has no threads list. */
  threads: boolean;
  /** The room's own conversation: its name there ("Chat da sala", "Conversa"). */
  chat: string;
  thread: string;
  here: "threads" | "chat" | DocumentPane;
  en: boolean;
}): { main: MapPlace[]; rest: MapPlace[] } {
  const pane = (item: SidePanelItem): MapPlace => ({
    id: item.pane,
    label: item.label,
    icon: item.icon,
    count: item.count,
    current: input.here === item.pane,
  });
  const find = (id: DocumentPane) =>
    input.panes.filter((item) => item.pane === id).map(pane);
  const doc = find("doc");
  return {
    main: [
      ...(input.threads
        ? [
            {
              id: "threads" as const,
              label: "Threads",
              icon: "layers-two-01" as const,
              count: "",
              current: input.here === "threads",
            },
          ]
        : []),
      {
        id: "chat",
        label: input.chat,
        icon: "message-dots-square",
        count: "",
        current: input.here === "chat" && input.thread === "main",
      },
      ...doc,
      ...find("people"),
    ],
    rest: [
      ...(["files", "apps"] as const).flatMap(find),
      // Inside the Doc pane (documents/decisionsInDoc.ts): where there is a Doc.
      ...(doc.length
        ? [
            {
              id: "decisions" as const,
              label: paneLabel("decisions", input.en),
              icon: paneIcons.decisions,
              count: "",
              current: input.here === "decisions",
            },
          ]
        : []),
      ...(["reminders", "view"] as const).flatMap(find),
    ],
  };
}

/** After the bar comes back in the composer's place, a second tap of the same finger is not a press. */
export const BAR_GUARD_MS = 600;

/** What a screen reader says of the name that opens the map: where you are, the line under it, and what a tap does. */
export const placeLabel = (title: string, line: BarLine, t: T) =>
  [title, line.text, t("Abrir o mapa da sala")].filter(Boolean).join(". ");
