import { untrack } from "svelte";
import type { DocumentPane } from "../../documents/types";
import { paneFocus } from "../../room-layout/focus";
import { threadTitle } from "../../room-sidebar/model";
import { panelTabs } from "../panelTabs.svelte";
import type { PressWay } from "../side-panel/press";
import {
  closeTab,
  launcherShows,
  nextAfterClose,
  openFromCard,
  openTab,
  sidePanelExtra,
  sidePanelItems,
  sidePanelTabs,
  type SidePanelBar,
} from "../sidePanel";
import type { RoomKind } from "./kind.svelte";
import type { OpenedRoom } from "./openRoom";
import { closePanel } from "./panelClose";
import type { SceneRead, SceneView } from "./types";

const tasksOf = ({ header: { room, thread } }: SceneView) => {
  const epic = room.epics.find((item) => item.id === thread);
  return epic
    ? {
        done: epic.tasks.filter((task) => task.done).length,
        total: epic.tasks.length,
      }
    : undefined;
};
const remindersOf = ({ toolbar }: SceneView) => {
  const reminders = Number(toolbar.counts?.reminders ?? 0);
  return Number.isFinite(reminders) ? reminders : 0;
};
/**
 * Desktop: the right panel's items, for the card beside the chat (no pane open) and the panel's tabs (Valls, side
 * panel preview). The same list in a DM, without the Doc and Equipe.
 */
export class RoomPanel {
  #room: OpenedRoom;
  #kind: RoomKind;
  #read: SceneRead;
  items = $derived.by(() => this.#items());
  /** The column is open. */
  shown = $derived.by(() => this.#read.layout.documentVisible);
  /** No tab open (⌥⌘B with no tab yet): the column shows the launcher; the last tab's × closes the panel instead. With
   *  tabs, the panel shows the open pane as the active tab, never tabs with none active (Valls, msg 217). */
  #launching = $derived.by(
    () =>
      launcherShows(panelTabs.launcher, this.items, panelTabs.opened) &&
      !this.#read.layout.mobile &&
      this.shown &&
      this.items.length > 0,
  );
  #launcherBeforeClose = $state(false);
  tabs = $derived.by(() =>
    this.launcher
      ? []
      : sidePanelTabs(this.items, panelTabs.opened, this.#read.layout.pane),
  );
  /** The launcher is in the column, also while the column closes on it. */
  launcher = $derived.by(
    () =>
      this.#launching ||
      (this.#read.layout.columnSliding === "close" &&
        this.#launcherBeforeClose),
  );
  /** What the column's header draws. */
  bar: SidePanelBar = $derived.by(() => ({
    chips: this.tabs,
    extra: sidePanelExtra(this.items, this.tabs),
    current: this.launcher ? null : this.#read.layout.pane,
    onpick: this.pick,
    onclose: this.#closeTab,
    onclosepanel: this.close,
    back: this.#back,
  }));
  constructor(room: OpenedRoom, kind: RoomKind, read: SceneRead) {
    this.#room = room;
    this.#kind = kind;
    this.#read = read;
    // A group that /api/me listed after the layout started (a first load): its room document column closes, as a DM's
    // is never open on its own (Thales, after #1098).
    $effect(() => {
      if (kind.conversation) untrack(() => room.layout.concealDocument());
    });
    // Keep the launcher and its empty tab bar together until the column has closed.
    $effect.pre(() => {
      if (this.shown) this.#launcherBeforeClose = this.#launching;
    });
    // Full screen belongs to an open pane: the panel closing (◫, ⌥⌘B) or the launcher taking the column ends it, so a
    // pane opened later comes back beside the chat, not over it.
    $effect(() => {
      if (read.layout.mobile || (this.shown && !this.#launching)) return;
      paneFocus.set(false);
    });
    this.#endLauncher();
    // A pane that opens (a click, a link, a bot's row, the panel button) stays a tab. Not the search: it goes away when
    // its words are cleared.
    $effect(() => {
      const { pane, mobile, documentVisible } = read.layout;
      if (mobile || !documentVisible || pane === "search" || this.#launching)
        return;
      untrack(() => this.#stay(pane));
    });
  }
  get any() {
    return this.items.length > 0;
  }
  get #back(): SidePanelBar["back"] {
    const { view } = this.#read;
    if (!view) return undefined;
    const { room, thread } = view.header;
    return {
      label: threadTitle(room, thread) ?? room.book.title,
      onback: this.#leaveFullScreen,
    };
  }
  #leaveFullScreen = () => {
    if (this.#room.current()) paneFocus.set(false);
  };
  #items() {
    const { view } = this.#read;
    if (!view) return [];
    return sidePanelItems({
      conversation: this.#kind.conversation,
      solo: this.#kind.smart,
      en: this.#kind.lang === "en",
      channel: this.#kind.channel,
      sideFileName: view.toolbar.sideFileName,
      tasks: tasksOf(view),
      reminders: remindersOf(view),
    });
  }
  /** Another pane (a link, the search) or the panel closing ends the launcher. */
  #endLauncher() {
    let launcherPane: DocumentPane | null = null,
      wasShown = false;
    $effect(() => {
      const { pane } = this.#read.layout,
        { shown } = this,
        on = panelTabs.launcher,
        closed = wasShown && !shown;
      wasShown = shown;
      if (!on) launcherPane = null;
      else if (closed || (launcherPane !== null && launcherPane !== pane)) {
        launcherPane = null;
        panelTabs.launcher = false;
      } else if (shown) launcherPane = pane;
    });
  }
  #stay(pane: DocumentPane) {
    panelTabs.opened = openTab(panelTabs.opened, pane);
  }
  #show(pane: DocumentPane) {
    this.#room.owner.actions.setPane(pane, { open: true });
  }
  close = (from: HTMLElement, by?: PressWay) =>
    closePanel(this.#room, from, by);
  pick = (pane: DocumentPane) => {
    if (!this.#room.current()) return;
    panelTabs.launcher = false;
    this.#stay(pane);
    this.#show(pane);
  };
  /** ◫ where the card does not show: the panel opens on its list (the launcher), the card's items inside the panel
   *  (Gimenes msg 3032). It starts from no tabs, as the card does, so the list is always the panel's home here. */
  openList = () => {
    const { current, layout } = this.#room;
    if (!current() || layout.read().documentVisible) return;
    panelTabs.opened = [];
    panelTabs.launcher = true;
    layout.toggleDocument();
  };
  /** The card: that pane, with Equipe as the second chip (Valls). */
  pickFromCard = (pane: DocumentPane) => {
    if (!this.#room.current()) return;
    panelTabs.launcher = false;
    panelTabs.opened = openFromCard(this.items, pane);
    this.#show(pane);
  };
  /** The launcher: with no chip yet it acts as the card (that pane, then Equipe); else the pane becomes one more chip. */
  pickFromLauncher = (pane: DocumentPane) => {
    if (panelTabs.opened.length) this.pick(pane);
    else this.pickFromCard(pane);
  };
  #closeTab = (pane: DocumentPane, from: HTMLElement, by: PressWay) => {
    if (!this.#room.current()) return;
    const open = this.#read.layout.pane === pane,
      { tabs } = this;
    const next = open ? nextAfterClose(tabs, pane) : undefined;
    const last = tabs.every((tab) => tab.pane === pane);
    panelTabs.opened = closeTab(panelTabs.opened, pane);
    // The file's tab is its only × on a computer: it closes the file for real, so it leaves the card, "+" and the
    // chat's attachments (the session, not `sideFile.close`, which would also switch to the Doc).
    if (pane === "view") {
      if (this.#read.layout.pane === "view") paneFocus.set(false);
      this.#read.view?.sideFile.owner.close();
    }
    // The last tab's ×: the panel closes and the card beside the chat comes back (the narrow room's panel icon where
    // it has no card), as on the desktop (Valls, Dec 18, chat-desktop#268; before, the column stayed open on the
    // launcher). ⌥⌘B with no tab still opens the launcher.
    if (last) {
      panelTabs.launcher = false;
      closePanel(this.#room, from, by, true);
    } else if (next) this.#show(next);
  };
}
