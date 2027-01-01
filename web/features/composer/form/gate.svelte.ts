import { roomHasThread } from "../../../../shared/call";
import type { ComposerEntry, ComposerState } from "../drafts";
import type { ComposerProps } from "../types";
import type { FormField } from "./field.svelte";

type Given = {
  readonly props: ComposerProps;
  readonly draft: ComposerState;
  readonly entry: ComposerEntry;
  readonly field: FormField;
};
/** Whether this form can act: it is on screen, it is still the one of its room, and you can write here. */
export class FormGate {
  root = $state.raw<HTMLElement | null>(null);
  /** False once the form is gone. */
  active = true;
  #given: Given;
  #voice: ComposerProps["voice"];
  allowed = $derived.by(() => {
    const { draft, entry, props } = this.#given;
    return (
      draft.error !== "draft-limit" &&
      entry.available() &&
      props.room.members.includes(props.room.me) &&
      roomHasThread(props.room, props.thread)
    );
  });
  constructor(given: Given) {
    this.#given = given;
    this.#voice = given.props.voice;
    $effect(() => () => {
      this.active = false;
    });
  }
  /** What comes from outside the box (a paste, a drop) can go in. */
  get takes() {
    return this.active && !this.#given.props.hidden && this.allowed;
  }
  /** `event`: a press in the form, which waits while a dictation ends. */
  open = (event?: Event) => {
    const { entry, field, props } = this.#given;
    return (
      this.active &&
      // RoomScene's live spread may already be null while this outgoing DOM
      // remains connected. Captured authority must fence reads of those props.
      (!this.#voice || this.#voice.current()) &&
      entry.available() &&
      !!this.root?.isConnected &&
      !props.hidden &&
      this.allowed &&
      (!event ||
        (!field.waiting &&
          event.currentTarget instanceof HTMLElement &&
          event.currentTarget.isConnected))
    );
  };
}
