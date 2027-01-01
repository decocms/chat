import type { MenuPoint } from "../../app-navigation/roomMenuTrigger";
import { dismissSeenId } from "../../room-sidebar/threadAsk";
import type { ApplicationInbox, InboxBinding } from "../inbox";
import type { ThreadInboxRow } from "../threadInbox";

type OpenMenu = {
  binding: InboxBinding;
  row: ThreadInboxRow;
  seenId: number;
  trigger: HTMLElement;
  point: MenuPoint;
  keyboard: boolean;
};
type Read = {
  owner: ApplicationInbox | undefined;
  binding: InboxBinding | null;
  draft: (key: string) => string | undefined;
};

/** The thread menu of one row of the list, open at a time. */
export class RowMenu {
  #menu = $state.raw<OpenMenu | null>(null);
  /** What the last action did, for the list's live text. */
  said = $state("");
  #read: () => Read;
  constructor(read: () => Read) {
    this.#read = read;
  }
  /** The open menu, while its account's Inbox is the one on screen. */
  get current() {
    const menu = this.#menu;
    return menu && menu.binding === this.#read().binding ? menu : null;
  }
  isOpen(key: string) {
    return this.current?.row.key === key;
  }
  /** The row's way to open its menu; a done row, or a list with no owner, has none. */
  of(row: ThreadInboxRow) {
    return this.#read().owner && !row.done
      ? (trigger: HTMLElement, point?: MenuPoint) =>
          this.#open(row, trigger, point)
      : undefined;
  }
  #open(row: ThreadInboxRow, trigger: HTMLElement, point?: MenuPoint) {
    const { owner, binding, draft } = this.#read();
    if (!binding || !owner?.owns(binding)) return;
    const box = trigger.getBoundingClientRect();
    this.#menu = {
      binding,
      row,
      seenId: dismissSeenId(
        { ask: row.ask, lastId: row.item.last?.id },
        draft(row.key),
      ),
      trigger,
      point: point ?? { x: box.left + 12, y: box.bottom },
      keyboard: !point,
    };
  }
  say = (text: string) => {
    this.said = text;
  };
  /** A menu that the keyboard opened gives the focus back to its row. */
  close = () => {
    const trigger = this.#menu?.keyboard ? this.#menu.trigger : null;
    this.#menu = null;
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    });
  };
}
