import type ChatField from "../ChatField.svelte";

/** The chat box of the form, and what it says of itself: the caret, the dictation and why it stopped. */
export class FormField {
  chat = $state.raw<ChatField | null>(null);
  textarea = $state.raw<HTMLTextAreaElement | null>(null);
  caret = $state.raw(0);
  selectionEnd = $state.raw(0);
  dictating = $state.raw(false);
  refining = $state.raw(false);
  /** A send waits for the dictation to end. */
  waiting = $state.raw(false);
  voiceIssue = $state.raw("");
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
