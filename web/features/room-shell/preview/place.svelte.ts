import { tick } from "svelte";
import { UNREAD_TOP } from "../../chat-viewport/controller";
import type { KeptThread } from "../keptThread";

/** A larger difference is another place in the thread, not a line of faces: it is not animated. */
const MAX_GLIDE = 96;
/** The rows drawn: a phone shows about ten. More come only while they do not fill it. The page slides only after they
 *  are drawn, so it starts with few. */
const STEP = 4;
/** About how many rows fill the chat: a guess from their text, so the first draw is most often the only one. */
function firstRows({ list, unread }: KeptThread) {
  const LINE = 24,
    LETTERS = 38,
    // Some rows are above the unread line, out of view.
    over = unread ? list.findIndex((message) => message.id === unread.id) : 0,
    rows = unread ? list.slice(over) : [...list].reverse();
  let height = 0,
    n = 0;
  while (n < rows.length && height < innerHeight - 200)
    height += (rows[n++]!.text ?? "")
      .split("\n")
      .reduce(
        (sum, line) =>
          sum + LINE * Math.max(1, Math.ceil(line.length / LETTERS)),
        0,
      );
  return Math.max(1, over) + n;
}
/** A message at the top of the chat, and how far down the screen it is. */
type Mark = { id: string; top: number };
const topOf = (node: Element) => node.getBoundingClientRect().top;

/** The page is here. A line that only it has (the faces of who has just read the thread) would move the messages: they
 *  glide by it and do not jump. */
function settle(from: Mark) {
  const chat = document.querySelector<HTMLElement>("[data-room-chat]");
  if (!chat || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // After the room's own observer, which puts the scroll in its place, and before the first paint.
  const observer = new ResizeObserver(() => {
    observer.disconnect();
    const row = chat.querySelector(`[data-chat-row="${CSS.escape(from.id)}"]`),
      by = row ? from.top - topOf(row) : 0;
    if (Math.abs(by) >= 1 && Math.abs(by) <= MAX_GLIDE)
      chat.firstElementChild?.animate(
        [{ transform: `translateY(${by}px)` }, { transform: "none" }],
        { duration: 180, easing: "ease-out" },
      );
  });
  observer.observe(chat);
}

/** Which rows of the kept thread are drawn, and where its scroll is: the place where the room will open. */
export class KeptPlace {
  #kept: () => KeptThread;
  #onrows: (rows: number) => void;
  #count = $state(0);
  #mark: Mark | null = null;
  /** `onrows`: how many rows from the first one in view to the end. */
  constructor(kept: () => KeptThread, onrows: (rows: number) => void) {
    this.#kept = kept;
    this.#onrows = onrows;
    this.#count = firstRows(kept());
  }
  /** The first row drawn. */
  get start() {
    const { list, unread } = this.#kept();
    return unread ? 0 : Math.max(0, list.length - this.#count);
  }
  rows = $derived.by(() => {
    const { list, unread } = this.#kept();
    return list.slice(this.start, unread ? this.#count : undefined);
  });
  /** The end, or the unread line, as the room's viewport puts it. */
  #scroll(node: HTMLElement) {
    node.scrollTop = node.scrollHeight;
    const line = node.querySelector<HTMLElement>("[data-unread-divider]");
    if (line) node.scrollTop += topOf(line) - topOf(node) - UNREAD_TOP;
  }
  #full(box: DOMRect, rows: readonly HTMLElement[]) {
    return this.#kept().unread
      ? (rows.at(-1)?.getBoundingClientRect().bottom ?? 0) > box.bottom
      : (rows[0]?.getBoundingClientRect().top ?? 0) < box.top;
  }
  #place(node: HTMLElement) {
    this.#scroll(node);
    const box = node.getBoundingClientRect(),
      rows = [...node.querySelectorAll<HTMLElement>("[data-chat-row]")],
      first = rows.findIndex(
        (row) => row.getBoundingClientRect().bottom > box.top,
      ),
      shown = first < 0 ? undefined : (rows[first + 1] ?? rows[first]);
    const { list } = this.#kept();
    if (!this.#full(box, rows) && this.#count < list.length) {
      this.#count += STEP;
      void tick().then(() => node.isConnected && this.#place(node));
    }
    this.#mark = shown
      ? { id: shown.dataset.chatRow!, top: topOf(shown) }
      : null;
    this.#onrows(first < 0 ? 0 : list.length - this.start - first);
  }
  /** Puts the chat in its place; again when an image changes a height. */
  land = (node: HTMLElement) => {
    this.#place(node);
    const observer = new ResizeObserver(() => this.#place(node));
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    return {
      destroy: () => {
        observer.disconnect();
        const from = this.#mark;
        if (from) void tick().then(() => settle(from));
      },
    };
  };
}
