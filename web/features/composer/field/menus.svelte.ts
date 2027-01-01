import { tick } from "svelte";
import type { FieldGate } from "./gate.svelte";

const MORE = "[data-composer-more]";
const MOVES = ["ArrowDown", "ArrowUp", "Home", "End"];
/** Where a key goes from `at`, in `count` items; before the first one when none has the focus. */
function nextItem(key: string, at: number, count: number) {
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return (at + (key === "ArrowDown" ? 1 : count - 1) + count) % count;
}
/** What opens from the box's row: the + menu and the emoji picker. */
export class FieldMenus {
  /** The + menu is open. */
  open = $state(false);
  emoji = $state(false);
  node = $state.raw<HTMLElement | null>(null);
  #gate: FieldGate;
  /** Before one of them opens: a dictation stops, and the caret is read. */
  #before: () => void;
  constructor(gate: FieldGate, before: () => void) {
    this.#gate = gate;
    this.#before = before;
  }
  close = () => {
    this.open = false;
  };
  closeAll() {
    this.open = false;
    this.emoji = false;
  }
  async #show(keyboard: boolean) {
    if (!this.#gate.ok()) return;
    this.#before();
    this.open = true;
    if (!keyboard) return;
    await tick();
    if (this.#gate.ok())
      this.node?.querySelector<HTMLButtonElement>("button")?.focus();
  }
  /** A press on the +. From the keyboard, the focus goes to the first item. */
  toggle = (event: MouseEvent) => {
    if (!this.#gate.ok()) return;
    if (this.open) this.open = false;
    else void this.#show(event.detail === 0);
  };
  buttonKey = (event: KeyboardEvent) => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    void this.#show(true);
  };
  /** False keeps the emoji picker closed. */
  beforeEmoji = () => {
    if (!this.#gate.ok()) return false;
    this.#before();
  };
  keydown = (event: KeyboardEvent) => {
    if (!this.#gate.ok()) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.open = false;
      this.#gate.root?.querySelector<HTMLButtonElement>(MORE)?.focus();
    } else if (MOVES.includes(event.key)) {
      event.preventDefault();
      this.#move(event.key);
    }
  };
  #move(key: string) {
    const items = [
      ...(this.node?.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ) ?? []),
    ];
    const at = items.findIndex((item) => item === document.activeElement);
    items[nextItem(key, at, items.length)]?.focus();
  }
  /** A press outside the + menu closes it. */
  press = ({ target }: PointerEvent) => {
    if (
      this.open &&
      target instanceof Node &&
      !this.node?.contains(target) &&
      !this.#gate.root?.querySelector(MORE)?.contains(target)
    )
      this.open = false;
  };
}
