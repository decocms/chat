import { writable } from "svelte/store";
import type { IconName } from "../../lib/studio/icons";
import { paneIcons, paneLabel } from "../documents/paneIcons";
import type { DocumentPane } from "../documents/types";

/** One item of the room's right panel: a row of the card (no pane open) and a tab (a pane open). */
export type SidePanelItem = {
  pane: DocumentPane;
  label: string;
  icon: IconName;
  /** "2/4" for the Doc of an epic with tasks, the number of reminders; else "". */
  count: string;
};

/** The panes of the right panel, in this order. Decisões is inside the Doc (chat-desktop #156). */
const PANEL_PANES = [
  "doc",
  "files",
  "apps",
  "reminders",
  "people",
] as const satisfies readonly DocumentPane[];

/** Equipe: opening a pane from the card opens Equipe too, as the second chip (Valls, mock 4-doc-aberto). */
export const TEAM_PANE = "people" satisfies DocumentPane;

/** What the top bar draws for the open panel: its chips, the "+" items, and what they do. */
export type SidePanelBar = {
  chips: readonly SidePanelItem[];
  extra: readonly SidePanelItem[];
  /** The pane on screen; null while the launcher shows (no chip is active). */
  current: DocumentPane | null;
  onpick(pane: DocumentPane): void;
  onclose(pane: DocumentPane): void;
  /** The column header's ◫: the panel closes and the card comes back. */
  onclosepanel(): void;
};

/**
 * Every item of the right panel, all visible on the card: nothing is hidden in a ⋮ (AGENTS.md, rule 14). A DM and a
 * group conversation have no Doc and no Equipe; a room of one person (the smart Inbox) has no Equipe. The file open
 * beside the chat is an item with its own name.
 */
export function sidePanelItems(input: {
  conversation: boolean;
  solo: boolean;
  en: boolean;
  sideFileName?: string;
  tasks?: { done: number; total: number };
  reminders?: number;
}): SidePanelItem[] {
  const panes: DocumentPane[] = PANEL_PANES.filter(
    (pane) =>
      !(input.conversation && (pane === "doc" || pane === "people")) &&
      !(input.solo && pane === "people"),
  );
  if (input.sideFileName) panes.push("view");
  return panes.map((pane) => ({
    pane,
    label:
      pane === "view" && input.sideFileName
        ? input.sideFileName
        : paneLabel(pane, input.en),
    icon: paneIcons[pane],
    count: itemCount(pane, input),
  }));
}

function itemCount(
  pane: DocumentPane,
  input: { tasks?: { done: number; total: number }; reminders?: number },
): string {
  switch (pane) {
    case "doc":
      return input.tasks?.total
        ? `${input.tasks.done}/${input.tasks.total}`
        : "";
    case "reminders":
      return input.reminders ? String(input.reminders) : "";
    case "files":
    case "apps":
    case "people":
    case "decisions":
    case "search":
    case "view":
      return "";
    default: {
      const unknown: never = pane;
      return unknown;
    }
  }
}

/**
 * The chips of the open panel in the top bar, in order: the panes you opened (oldest first), then the open pane when
 * it is not one of them (a search, a file beside the chat). Only items of this room show.
 */
export function sidePanelTabs(
  items: readonly SidePanelItem[],
  opened: readonly DocumentPane[],
  current: DocumentPane,
): SidePanelItem[] {
  const byPane = new Map(items.map((item) => [item.pane, item]));
  const order: DocumentPane[] = [];
  const add = (pane: DocumentPane) => {
    if (byPane.has(pane) && !order.includes(pane)) order.push(pane);
  };
  for (const pane of opened) add(pane);
  add(current);
  return order.map((pane) => byPane.get(pane)!);
}

/** The items that the "+" lists: the ones that are not a chip yet. */
export function sidePanelExtra(
  items: readonly SidePanelItem[],
  tabs: readonly SidePanelItem[],
): SidePanelItem[] {
  return items.filter((item) => !tabs.some((tab) => tab.pane === item.pane));
}

/** A pane from "+" (or a link) becomes a chip. */
export function openTab(
  opened: readonly DocumentPane[],
  pane: DocumentPane,
): DocumentPane[] {
  return opened.includes(pane) ? [...opened] : [...opened, pane];
}

/** A pane from the card: a fresh panel with that pane, then Equipe as the second chip when the room has it. */
export function openFromCard(
  items: readonly SidePanelItem[],
  pane: DocumentPane,
): DocumentPane[] {
  return pane !== TEAM_PANE && items.some((item) => item.pane === TEAM_PANE)
    ? [pane, TEAM_PANE]
    : [pane];
}

/** A chip's ×: it leaves the list. Every chip has one, Equipe too. */
export function closeTab(
  opened: readonly DocumentPane[],
  pane: DocumentPane,
): DocumentPane[] {
  return opened.filter((item) => item !== pane);
}

/** After a chip's ×, the chip that shows: the one before it, else the first one left; none closes the panel. */
export function nextAfterClose(
  tabs: readonly SidePanelItem[],
  pane: DocumentPane,
): DocumentPane | undefined {
  const at = tabs.findIndex((tab) => tab.pane === pane);
  const rest = tabs.filter((tab) => tab.pane !== pane);
  return (rest[Math.max(0, at - 1)] ?? rest[0])?.pane;
}

/** The chips you opened, for every room of this tab of the browser (not saved): rooms open the same way. */
export const sidePanelOpened = writable<DocumentPane[]>([]);

/**
 * The panel opened with ◫, no item picked (Valls): the column shows the launcher (`SidePanelLauncher`) instead of the
 * last pane, until a pick, another pane (a link, the search) or the panel closes. For this tab of the browser.
 */
export const sidePanelLauncher = writable(false);

/** The launcher's tile: a tint of the theme for each pane, so the tiles are told apart at a glance. */
export function launcherTint(pane: DocumentPane): string {
  switch (pane) {
    case "doc":
    case "decisions":
      return "bg-project-purple/15 text-project-purple";
    case "files":
    case "view":
      return "bg-project-blue/15 text-project-blue";
    case "apps":
      return "bg-project-green/15 text-project-green";
    case "reminders":
      return "bg-project-amber/15 text-project-amber";
    case "people":
      return "bg-project-red/15 text-project-red";
    case "search":
      return "bg-muted text-muted-foreground";
    default: {
      const unknown: never = pane;
      return unknown;
    }
  }
}
