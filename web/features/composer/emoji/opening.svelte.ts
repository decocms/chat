import type { MouseEventHandler } from "svelte/elements";
import { MediaQuery } from "svelte/reactivity";
import { MOBILE_QUERY } from "../../../lib/breakpoints";
import type { EmojiPickerProps } from "../EmojiPicker.svelte";

/** What the 🙂 gets from who opens its picker (bits-ui's trigger), or from the phone's sheet. */
export type TriggerProps = Record<string, unknown>;
type Given = Pick<EmojiPickerProps, "onbeforeopen" | "onpick"> & {
  open: boolean;
  readonly keepFocusOnPick: boolean;
};
/** How the picker opens and closes, and where the focus goes. */
export class EmojiOpening {
  search = $state.raw<HTMLInputElement | null>(null);
  grid = $state.raw<HTMLDivElement | null>(null);
  /** Opened from the keyboard (Enter/Space on the button): no enter animation. */
  keyboard = $state(false);
  #given: Given;
  #narrow = new MediaQuery(MOBILE_QUERY);
  #touch = new MediaQuery("(pointer: coarse)");
  #active = true;
  #picked = false;
  constructor(given: Given) {
    this.#given = given;
    $effect(() => () => {
      this.#active = false;
    });
  }
  /** A sheet from the bottom, not a popover. */
  get sheet() {
    return this.#narrow.current || this.#touch.current;
  }
  get open() {
    return this.#given.open;
  }
  set open(open: boolean) {
    this.#given.open = open;
  }
  close = () => {
    this.open = false;
  };
  choose = (value: string) => {
    if (!this.#active || !this.open) return;
    this.#picked = true;
    this.#given.onpick(value);
    this.open = false;
  };
  #allowed() {
    return this.open || this.#given.onbeforeopen?.() !== false;
  }
  /** The button's click: the caller may veto, then the popover's own toggle (or the sheet). */
  trigger = (props: TriggerProps): TriggerProps => {
    const click = props.onclick as MouseEventHandler<HTMLElement> | undefined,
      key = props.onkeydown as ((event: KeyboardEvent) => void) | undefined;
    return {
      ...props,
      onclick: (event: Parameters<MouseEventHandler<HTMLElement>>[0]) => {
        if (!this.#allowed()) return;
        this.keyboard = event.detail === 0;
        if (click) click(event);
        else this.open = !this.open;
      },
      onkeydown: (event: KeyboardEvent) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        if (!key) return;
        if (!this.#allowed()) {
          event.preventDefault();
          return;
        }
        this.keyboard = true;
        key(event);
      },
    };
  };
  closed = (event: Event) => {
    if (this.#picked && this.#given.keepFocusOnPick) event.preventDefault();
    this.#picked = false;
  };
  opened = (event: Event) => {
    // On a touch screen an emoji, not the search: no keyboard over the sheet.
    const target = this.#touch.current
      ? this.grid?.querySelector("button") || null
      : this.search;
    if (!target) return;
    event.preventDefault();
    target.focus();
  };
}
