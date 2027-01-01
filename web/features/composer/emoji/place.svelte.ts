import type { EmojiList } from "./list.svelte";

type Given = {
  readonly list: EmojiList;
  readonly grid: HTMLElement | null;
  readonly search: HTMLElement | null;
};
/** Where you are in the grid: the group at its top, and the arrows between the emojis. */
export class EmojiPlace {
  #at = $state("");
  #given: Given;
  constructor(given: Given) {
    this.#given = given;
  }
  /** The group that the jump bar lights. */
  get at() {
    return this.#at || this.#given.list.groups[0]?.key;
  }
  get #sections() {
    return [
      ...(this.#given.grid?.querySelectorAll<HTMLElement>(
        "[data-emoji-category]",
      ) ?? []),
    ];
  }
  top() {
    const { grid } = this.#given;
    if (grid) grid.scrollTop = 0;
  }
  jump = (key: string) => {
    const { grid } = this.#given;
    const section = this.#sections.find(
      (one) => one.dataset.emojiCategory === key,
    );
    if (!grid || !section) return;
    grid.scrollTop = section.offsetTop;
    this.#at = key;
  };
  /** The category at the top of the grid lights its button in the jump bar. */
  track = () => {
    const { grid, list } = this.#given;
    if (!grid || list.results) return;
    const top = grid.scrollTop + 1;
    let now = list.groups[0]?.key ?? "";
    for (const section of this.#sections)
      if (section.offsetTop <= top) now = section.dataset.emojiCategory!;
    this.#at = now;
  };
  /** Down from the search: the first emoji. False: there is none. */
  enter() {
    const cell = this.#given.grid?.querySelector<HTMLElement>("[data-emoji]");
    cell?.focus();
    return !!cell;
  }
  /** The emoji one step from `cell`: up and down by row, also across categories; up from the first row is the search. */
  #next(grid: HTMLElement, cell: HTMLElement, key: string) {
    if (key === "ArrowLeft" || key === "ArrowRight") {
      const cells = [...grid.querySelectorAll("[data-emoji]")];
      return cells[cells.indexOf(cell) + (key === "ArrowRight" ? 1 : -1)];
    }
    if (key !== "ArrowUp" && key !== "ArrowDown") return null;
    const row = cell.parentElement!,
      column = [...row.children].indexOf(cell),
      rows = [...grid.querySelectorAll("[data-emoji-row]")];
    const other = rows[rows.indexOf(row) + (key === "ArrowDown" ? 1 : -1)];
    if (other)
      return other.children[Math.min(column, other.children.length - 1)];
    return key === "ArrowUp" ? this.#given.search : null;
  }
  arrows = (event: KeyboardEvent) => {
    const cell = event.target as HTMLElement,
      { grid } = this.#given;
    if (!grid || !cell.dataset.emoji) return;
    const next = this.#next(grid, cell, event.key);
    if (!(next instanceof HTMLElement)) return;
    event.preventDefault();
    next.focus();
  };
}
