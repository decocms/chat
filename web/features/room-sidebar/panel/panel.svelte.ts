import { tick, untrack } from "svelte";
import type { SidebarProps } from "../../../app/sidebar";
import type { MenuPoint } from "../../app-navigation/roomMenuTrigger";
import { localTimes } from "../../chat/time";
import { epicStatus } from "../model";
import { createRoomMutations } from "../session";
import type { NoticeAction } from "../threadActions";
import { roomAsDrawn } from "./drawn";

type OpenMenu = {
  id: string;
  trigger: HTMLElement;
  point: MenuPoint;
  keyboard: boolean;
  seenId: number;
  at: number;
};

export type SidebarPanel = ReturnType<typeof createSidebarPanel>;
/** The room's sidebar: its threads as drawn now, and the menu and dialogs of one thread. */
export function createSidebarPanel(
  props: () => SidebarProps,
  /** The composer drafts of this device changed. */
  changes: { unsent: () => void; sending: () => void },
) {
  const given = untrack(() => props().mutations);
  const owner =
    given ??
    untrack(() => createRoomMutations(props().room.me, props().room.id));
  let active = true;
  $effect(() => owner.sync(props().room, props().request));
  $effect(() => () => {
    active = false;
    if (!given) owner.dispose();
  });
  // The threads of this room with an unsent draft on this device (composer/drafts.ts `unsent`): the inbox marks their
  // rows. Read again only when what they show changes (a draft starts or ends, a composer leaves the screen) or the
  // open thread changes, not on each key: the same Map comes back while nothing changed, so the inbox does not draw
  // its rows again.
  function unsentNow() {
    changes.unsent();
    const { drafts, room, thread } = props();
    void thread;
    return drafts?.unsent(room.me, room.id);
  }
  const unsent = $derived.by(unsentNow);
  // When you last sent in each thread, before the room echoes it: the inbox moves that row to the top at once.
  function sendingNow() {
    changes.sending();
    const { drafts, room } = props();
    return drafts?.sending(room.me, room.id);
  }
  const sending = $derived.by(sendingNow);
  const drawnNow = () => roomAsDrawn(props().room, owner);
  const room = $derived.by(drawnNow);

  // A thread row's menu (ThreadMenu): a right-click, a long press or Shift+F10 on the row (roomMenuTrigger).
  let menu = $state.raw<OpenMenu | null>(null);
  // The thread whose Webhooks dialog is open (ThreadMenu's "Webhooks"), "main" for the room's own conversation.
  let hooksFor = $state.raw<string | null>(null);
  // The thread whose rename dialog is open (ThreadMenu's "Renomear thread"), with its title as drawn then.
  let renaming = $state.raw({ id: "", title: "" }),
    renameOpen = $state.raw(false);
  let announcement = $state.raw("");
  // Done as the row shows it (epicStatus), so the menu's item and its command agree with the row.
  function menuEpicNow() {
    const id = menu?.id;
    const epic = id ? room.epics.find((item) => item.id === id) : undefined;
    return epic && { ...epic, done: epicStatus(epic) === "done" };
  }
  const menuEpic = $derived.by(menuEpicNow);
  const openMenu =
    (id: string, seenId: number, at: number) =>
    (trigger: HTMLElement, point?: MenuPoint) => {
      if (!active) return;
      // From the keyboard: under the row, at its start.
      const box = trigger.getBoundingClientRect();
      menu = {
        id,
        trigger,
        point: point ?? { x: box.left + 12, y: box.bottom },
        keyboard: !point,
        seenId,
        at,
      };
    };
  return {
    owner,
    openMenu,
    get room() {
      return room;
    },
    get unsent() {
      return unsent;
    },
    get sending() {
      return sending;
    },
    open(id: string) {
      if (active) props().onopen(id);
    },
    /** The open thread leaves for the room's main. */
    leave(id: string) {
      if (active && props().thread === id) props().onopen("main");
    },
    get menu() {
      return menu;
    },
    get menuEpic() {
      return menuEpic;
    },
    // Opened from the keyboard, the focus goes back to the row. After a pointer, it does not: the row's tooltip opens
    // on focus and stays open over the list. The focus goes back after the draw: "Marcar como feita" moves a row
    // between filters, and a row that moves can lose its focus.
    async closeMenu() {
      const trigger = menu?.keyboard ? menu.trigger : null;
      menu = null;
      if (!trigger) return;
      await tick();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    },
    get renaming() {
      return renaming;
    },
    get renameOpen() {
      return renameOpen;
    },
    setRenameOpen(open: boolean) {
      renameOpen = open;
    },
    rename(epic: Parameters<typeof owner.drawn>[0]) {
      renaming = { id: epic.id, title: localTimes(owner.drawn(epic).title) };
      renameOpen = true;
    },
    get hooksFor() {
      return hooksFor;
    },
    openHooks(id: string) {
      hooksFor = id;
    },
    closeHooks() {
      hooksFor = null;
    },
    /** For screen readers, where the room has no notice. */
    get announcement() {
      return announcement;
    },
    say(text: string, action?: NoticeAction) {
      // First: an answer can come after the room closed, and then there are no props to read.
      if (!active) return;
      const { notice } = props().vb;
      if (notice) notice(text, action);
      else announcement = text;
    },
  };
}
