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
  "canvas",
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
  /** A tab's ×. The last one closes the panel; `from` and `by` as for `onclosepanel`. */
  onclose(
    pane: DocumentPane,
    from: HTMLElement,
    by: "keyboard" | "mouse" | "pointer",
  ): void;
  /** The column header's ✕: the panel closes and the card comes back. `by`: a key, a mouse, or another pointer. */
  onclosepanel(from: HTMLElement, by: "keyboard" | "mouse" | "pointer"): void;
  /** Full screen: where the chat was (the thread's title, else the room's name), shown at the bar's left as the way
   * back (Valls). Its click leaves full screen. */
  back?: { label: string; onback(): void };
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
  /** The chat channel (src/chatChannel.ts) is receive-only: no app to add and no reminder to set. */
  channel?: boolean;
  sideFileName?: string;
  tasks?: { done: number; total: number };
  reminders?: number;
}): SidePanelItem[] {
  const panes: DocumentPane[] = PANEL_PANES.filter(
    (pane) =>
      !(
        input.conversation &&
        (pane === "doc" || pane === "canvas" || pane === "people")
      ) &&
      !(input.solo && pane === "people") &&
      !(input.channel && (pane === "apps" || pane === "reminders")),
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
    case "canvas":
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
 * Asked for the launcher (`SidePanelLauncher`): ⌥⌘B opened the panel with no tab (the last tab's × closes the panel
 * instead). It shows only with no tab open (`launcherShows`), until a pick, another pane (a link, the search) or the
 * panel closes. For this browser tab.
 */
export const sidePanelLauncher = writable(false);

/**
 * The column shows the launcher only with no tab open in this room (Valls, msg 217): with tabs, the panel always opens
 * on one of them (the open pane), never on tabs with none active.
 */
export function launcherShows(
  asked: boolean,
  items: readonly SidePanelItem[],
  opened: readonly DocumentPane[],
): boolean {
  return asked && !items.some((item) => opened.includes(item.pane));
}

/** The launcher's tile: a tint of the theme for each pane, so the tiles are told apart at a glance. */
export function launcherTint(pane: DocumentPane): string {
  switch (pane) {
    case "doc":
    case "decisions":
    case "canvas":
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

/** A tab's narrowest width and the gap between tabs (px): `min-w-20` and `gap-1` in `SidePanelHeader`. */
export const TAB_MIN_WIDTH = 80;
/** The width counted for the open tab (px), which does not shrink (Valls, msg 398): a short name and its ×. */
export const ACTIVE_TAB_MIN_WIDTH = 112;
const TAB_GAP = 4;
/** "+" and the overflow's ⌄: `size-8` icon buttons. */
const ROW_BUTTON = 32;

/**
 * The tabs that fit in the column's header at their narrowest (the open one wider), and the rest for the ⌄ menu (Valls, msg 224). The open
 * tab always shows: when it would be hidden, it takes the last place that fits. A width of 0 (not measured yet) hides
 * nothing.
 */
export function splitTabs<T extends { pane: DocumentPane }>(
  tabs: readonly T[],
  current: DocumentPane | null,
  width: number,
): { shown: T[]; hidden: T[] } {
  const open = tabs.find((tab) => tab.pane === current);
  const fits = (count: number, menu: boolean) =>
    count * TAB_MIN_WIDTH +
      (open ? ACTIVE_TAB_MIN_WIDTH - TAB_MIN_WIDTH : 0) +
      count * TAB_GAP +
      ROW_BUTTON +
      (menu ? ROW_BUTTON + TAB_GAP : 0) <=
    width;
  if (width <= 0 || fits(tabs.length, false))
    return { shown: [...tabs], hidden: [] };
  let count = tabs.length - 1;
  while (count > 1 && !fits(count, true)) count--;
  const shown = tabs.slice(0, count);
  if (open && !shown.includes(open)) shown[shown.length - 1] = open;
  return { shown, hidden: tabs.filter((tab) => !shown.includes(tab)) };
}

/**
 * A tab's title that does not fit gets `data-overflow`, so only then its end fades (Valls, msg 224): a title that fits
 * keeps every letter. Sets an attribute, no style; the look is in the tab's classes.
 */
export function markOverflow(node: HTMLElement, _label: string) {
  const check = () =>
    node.toggleAttribute(
      "data-overflow",
      node.scrollWidth > node.clientWidth + 1,
    );
  const observer =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
  observer?.observe(node);
  check();
  return {
    update: check,
    destroy() {
      observer?.disconnect();
    },
  };
}

/** A tab's width besides its name, with room (px): its icon (14), the gap (6), `pl-2.5`, `pr-7` and the border. */
const TAB_ROOMY_EXTRA = 14 + 6 + 10 + 28 + 2;

/**
 * A tab narrower than its name needs with room gets `data-squeezed` (Valls, msg 289): only then its padding tightens
 * and the × sits over the faded end of the name. The need is measured from the name itself (its `scrollWidth`), not
 * from the tab's padding, so the padding that changes does not flip it back. Sets an attribute, no style. A new name
 * or open state reruns it.
 */
export function markSqueezed(
  node: HTMLElement,
  tab: { label: string; active: boolean },
) {
  let { label, active: open } = tab;
  const check = () => {
    const title = node.querySelector<HTMLElement>(
      "[data-side-panel-chip-title]",
    );
    if (!title) return;
    const need = title.scrollWidth + TAB_ROOMY_EXTRA;
    // The open tab does not shrink (msg 398): only its max width squeezes it. Its width follows its padding, so
    // measuring it would keep it squeezed once squeezed.
    const room = open
      ? Number.parseFloat(getComputedStyle(node).maxWidth)
      : node.getBoundingClientRect().width;
    node.toggleAttribute("data-squeezed", room + 1 < need);
  };
  const observer =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
  observer?.observe(node);
  // Font swaps can change the title's scroll width without resizing the tab.
  const fonts = node.ownerDocument.fonts;
  fonts?.addEventListener("loadingdone", check);
  check();
  return {
    update(next: { label: string; active: boolean }) {
      // A new tab object can have the same contents. Actual resizes are observed.
      if (next.label === label && next.active === open) return;
      label = next.label;
      open = next.active;
      check();
    },
    destroy() {
      observer?.disconnect();
      fonts?.removeEventListener("loadingdone", check);
    },
  };
}
