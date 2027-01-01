import type ChatField from "../ChatField.svelte";
import { FieldState } from "../field/state.svelte";

/** The chat box of the form, and what the other parts do with it. */
export class FormField extends FieldState {
  chat = $state.raw<ChatField | null>(null);
  /** Puts `text` in place of what was typed from `start` to the caret. */
  replace(start: number, text: string) {
    this.selectionEnd = this.caret;
    this.caret = start;
    this.chat?.insert(text);
  }
  /** Types an @ or a #, after a space when it needs one. */
  sign(sign: "@" | "#", text: string) {
    const before = text.slice(0, this.caret);
    this.chat?.insert(before && !/\s$/.test(before) ? ` ${sign}` : sign);
  }
  focus() {
    void this.chat?.focus();
  }
}
