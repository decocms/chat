import { macKeys } from "../../app-navigation/shortcut";
import { DIGIT_ROWS } from "../../room-sidebar/inbox";
import { digitTarget } from "../../room-sidebar/rowKeys";
import { rowShortcut } from "../../room-sidebar/threadRow";
import { drawnRows } from "./rows";
import type { ThreadLook } from "./ThreadLine.svelte";

type Read = {
  /** This list has the shortcuts. */
  on: boolean;
  list: HTMLElement | null;
  lines: readonly { key: string }[];
  /** A row on its way out has no shortcut. */
  leaving: { has: (key: string) => boolean };
  t: ThreadLook["t"];
};

/** The first rows by their place, threads and conversations alike. */
const firstKeys = ({ on, lines, leaving }: Read) =>
  on
    ? lines
        .filter((line) => !leaving.has(line.key))
        .slice(0, DIGIT_ROWS)
        .map((line) => line.key)
    : [];
/** A click on the row, as Alt+↓ does (listKeys.ts stepKey): a conversation's row is its own component. */
function clickRow(list: HTMLElement | null, key: string) {
  const row = [...drawnRows(list)]
    .find((wrap) => wrap.dataset.threadInboxWrap === key)
    ?.querySelector<HTMLElement>("a, button");
  row?.scrollIntoView({ block: "nearest" });
  row?.click();
}

/** ⌘1 to ⌘8 open the first rows of the list. */
export class RowShortcuts {
  #read: () => Read;
  #keys = $derived.by(() => firstKeys(this.#read()));
  constructor(read: () => Read) {
    this.#read = read;
  }
  of(key: string) {
    const digit = this.#keys.indexOf(key) + 1;
    return digit ? rowShortcut(digit, macKeys, this.#read().t) : null;
  }
  keydown = (event: KeyboardEvent) => {
    const key = this.#keys.length ? digitTarget(event, this.#keys) : null;
    if (key) clickRow(this.#read().list, key);
  };
}
