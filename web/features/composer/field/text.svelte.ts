import { tick, untrack } from "svelte";
import { flatText } from "../../../../shared/inline/flatten";
import { mentionLinks } from "../../../../shared/inline/mention";
import {
  fieldView,
  fromView,
  snapSelection,
  storedSlice,
  toStored,
  toView,
  tokenKey,
} from "../fieldTokens";
import { insertAt, mentionKey } from "../model";
import type { FieldGate } from "./gate.svelte";
import { fieldParts, learnChips, NO_CHIPS } from "./parts";
import type { ChatFieldProps } from "./types";

const plainKey = (event: KeyboardEvent) =>
  !event.isComposing &&
  !event.shiftKey &&
  !event.altKey &&
  !event.metaKey &&
  !event.ctrlKey;
/** The text of the box. The draft keeps each link as it is; the textarea holds a view of it, with each room, thread or
 *  person link as a token that the mirror draws as its chip. */
export class FieldText {
  mirror = $state.raw<HTMLElement | null>(null);
  #props: ChatFieldProps;
  #gate: FieldGate;
  view = $derived.by(() => this.#viewOf(this.#props.value));
  parts = $derived.by(() => fieldParts(this.view, this.#props.mention));
  /** Mentions and chips are drawn by the mirror, in color: the textarea's own text turns transparent (the caret stays). */
  styled = $derived.by(() => this.parts.some((part) => part.kind !== "text"));
  /** Every chip the field has shown, by its text: undo puts a deleted chip's text back, and it is that link again. */
  #known = NO_CHIPS;
  /** Where the last typed character went: Backspace right there edits a hand-typed mention letter by letter. */
  #typedAt = -1;
  constructor(props: ChatFieldProps, gate: FieldGate) {
    this.#props = props;
    this.#gate = gate;
    $effect(() => {
      this.#known = learnChips(this.#known, this.view.tokens);
    });
    this.#keepCaret();
  }
  #viewOf(text: string) {
    return fieldView(text, this.#props.links(text));
  }
  /** A link's answer can come while you type elsewhere in the field: the text under the caret changes (the link turns
   *  into its chip), so the caret goes back where it was in the stored text instead of jumping to the end. */
  #keepCaret() {
    const { state } = this.#props;
    let value = this.#props.value,
      shown = this.view.text;
    $effect(() => {
      const next = this.view;
      untrack(() => {
        const swapped = this.#props.value === value && next.text !== shown,
          { textarea } = state;
        value = this.#props.value;
        shown = next.text;
        if (
          swapped &&
          textarea?.value === next.text &&
          document.activeElement === textarea
        )
          textarea.setSelectionRange(
            toView(next, state.caret),
            toView(next, state.selectionEnd),
            textarea.selectionDirection,
          );
      });
    });
  }
  /** What is selected now, in the stored text. */
  selection() {
    const { state, value } = this.#props,
      { textarea } = state;
    return {
      start: textarea
        ? toStored(this.view, textarea.selectionStart)
        : value.length,
      end: textarea ? toStored(this.view, textarea.selectionEnd) : value.length,
    };
  }
  /** Reads the caret back (in the stored text), first moving it out of any chip. `back` = it moved left. */
  readCaret = (back = false) => {
    const { state } = this.#props,
      { textarea } = state,
      { view } = this;
    if (!textarea) return;
    if (view.tokens.length) {
      const { selectionStart, selectionEnd } = textarea,
        [from, to] = snapSelection(view, selectionStart, selectionEnd, back);
      if (from !== selectionStart || to !== selectionEnd)
        textarea.setSelectionRange(from, to, textarea.selectionDirection);
    }
    state.caret = toStored(view, textarea.selectionStart);
    state.selectionEnd = toStored(view, textarea.selectionEnd);
  };
  /** Focuses the field, optionally moving the caret. */
  focus = async (at?: number, permit?: () => boolean) => {
    await tick();
    if (!this.#gate.ok()) return;
    const { textarea } = this.#props.state;
    if (!textarea?.isConnected || permit?.() === false) return;
    textarea.focus();
    if (at !== undefined) {
      const shown = toView(this.view, at);
      textarea.setSelectionRange(shown, shown);
    }
    this.readCaret();
  };
  /** Puts `text` at the caret (or over the selection) and focuses the field. */
  insert = (text: string) => {
    if (!this.#gate.ok()) return;
    const { onedit, state, value } = this.#props,
      result = insertAt(value, state.caret, state.selectionEnd, text);
    onedit(result.text);
    void this.focus(result.caret);
  };
  /** What the dictation writes, at once. */
  write = (text: string, at?: number) => {
    if (!this.#gate.ok()) return;
    const { onedit, state } = this.#props;
    onedit(text);
    const { textarea } = state;
    if (textarea) {
      const next = this.#viewOf(text);
      textarea.value = next.text;
      if (at !== undefined) {
        const shown = toView(next, at);
        textarea.setSelectionRange(shown, shown);
      }
    }
    this.readCaret();
  };
  /** You typed. */
  typed(event: Event & { currentTarget: HTMLTextAreaElement }) {
    const { onedit, state } = this.#props,
      node = event.currentTarget,
      back = fromView(this.view, node.value, this.#known),
      at = back.at(node.selectionStart);
    this.#typedAt =
      "inputType" in event && event.inputType === "insertText"
        ? node.selectionStart
        : -1;
    onedit(back.text);
    // A pasted link to a room turns into its chip: the field's text changes under the caret.
    const next = this.#viewOf(back.text);
    if (next.text !== node.value) {
      node.value = next.text;
      const shown = toView(next, at);
      node.setSelectionRange(shown, shown);
      this.#typedAt = -1;
    }
    state.caret = toStored(next, node.selectionStart);
    state.selectionEnd = toStored(next, node.selectionEnd);
  }
  /** A key beside a mention or a chip, which is one unit. True when nothing is left for the browser to do. */
  keydown(event: KeyboardEvent) {
    const { mention, state } = this.#props,
      { textarea } = state;
    if (
      !textarea ||
      !plainKey(event) ||
      textarea.selectionStart !== textarea.selectionEnd
    )
      return false;
    const at = textarea.selectionStart,
      step =
        tokenKey(this.view, at, event.key) ??
        mentionKey(
          this.view.text,
          at,
          event.key,
          mention,
          this.#typedAt === at,
        );
    if (!step) return false;
    if ("select" in step) {
      // Leave the key to the browser: it deletes the selection, with undo and an input event.
      textarea.setSelectionRange(step.select[0], step.select[1]);
      return false;
    }
    event.preventDefault();
    textarea.setSelectionRange(step.move, step.move);
    this.readCaret();
    return true;
  }
  /** Copy and cut keep the links the chips stand for: text/markdown is the stored text (a paste here keeps the
   *  mentions as links), text/plain reads them as their @names (mentions-as-links plan, PR 2). */
  #clip(event: ClipboardEvent, cut: boolean) {
    const { onedit, state, value } = this.#props,
      { textarea } = state,
      { view } = this;
    if (!textarea || !event.clipboardData) return;
    const { selectionStart: start, selectionEnd: end } = textarea;
    if (
      start === end ||
      !view.tokens.some((token) => token.from < end && token.to > start)
    )
      return;
    event.preventDefault();
    const stored = storedSlice(view, value, start, end);
    event.clipboardData.setData("text/plain", this.#plain(stored));
    event.clipboardData.setData("text/markdown", stored);
    if (!cut || !this.#gate.ok()) return;
    const from = toStored(view, start);
    onedit(value.slice(0, from) + value.slice(toStored(view, end)));
    void this.focus(from);
  }
  #plain(stored: string) {
    return flatText(stored, (kind, id) =>
      this.view.tokens
        .find(
          (token) =>
            token.kind === kind &&
            mentionLinks(token.url, window.location.href)[0]?.id === id,
        )
        ?.label.replace(/^@/, ""),
    );
  }
  copy = (event: ClipboardEvent) => this.#clip(event, false);
  cut = (event: ClipboardEvent) => this.#clip(event, true);
  /** A paste whose text/markdown has mention links (a copy from a field or a message): the links go in as they are, so
   *  they are chips again, not their @names. */
  paste(event: ClipboardEvent) {
    const { onedit, state, value } = this.#props,
      md = event.clipboardData?.getData("text/markdown") ?? "";
    if (
      !state.textarea ||
      !md ||
      !mentionLinks(md, window.location.href).length
    )
      return false;
    event.preventDefault();
    const { start, end } = this.selection();
    onedit(value.slice(0, start) + md + value.slice(end));
    void this.focus(start + md.length);
    return true;
  }
  /** The mirror shows the same lines as the field. */
  scroll = () => {
    const { textarea } = this.#props.state;
    if (this.mirror && textarea) this.mirror.scrollTop = textarea.scrollTop;
  };
}
