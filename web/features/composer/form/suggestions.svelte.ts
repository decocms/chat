import {
  emojiTyped,
  mentionInsert,
  mentionPicks,
  roomPicks,
  roomReference,
} from "../model";
import type { ComposerState } from "../drafts";
import type { ComposerProps } from "../types";
import type { FormField } from "./field.svelte";
import type { FormGate } from "./gate.svelte";
import type { DraftInvites } from "./invites.svelte";

type Given = {
  readonly props: ComposerProps;
  readonly draft: ComposerState;
  readonly field: FormField;
  readonly gate: FormGate;
  readonly invites: DraftInvites;
};
const pageOrigin = () => window.location.origin;
const NONE: readonly never[] = [];
/** A press on a row takes the focus from the field for a moment: the list stays that long. */
const BLUR_MS = 100;
/** What the box suggests while you type: `@par` people and agents, `#sal` rooms and this room's threads, `:sho` emoji.
 *  One list, with the same keys and the same way to close. */
export class Suggestions {
  #given: Given;
  #at = $state(0);
  #closed = $state(false);
  #leaving: ReturnType<typeof setTimeout> | undefined;
  #live = $derived.by(() => !this.#given.props.hidden && !this.#closed);
  mentions = $derived.by(() => {
    if (!this.#live) return null;
    const { draft, field, props } = this.#given;
    return mentionPicks(
      draft.text,
      field.caret,
      props.room,
      props.vb.knownNames,
      props.agents,
      props.colleagues,
    );
  });
  places = $derived.by(() => {
    if (!this.#live || this.mentions) return null;
    const { draft, field, props } = this.#given;
    return roomPicks(
      draft.text,
      field.caret,
      props.rooms ?? NONE,
      props.room,
      pageOrigin(),
    );
  });
  emojis = $derived.by(() => {
    if (!this.#live || this.mentions || this.places) return null;
    const { draft, field } = this.#given;
    return emojiTyped(draft.text, field.caret);
  });
  count = $derived.by(
    () => (this.mentions ?? this.places ?? this.emojis)?.items.length ?? 0,
  );
  constructor(given: Given) {
    this.#given = given;
    $effect(() => {
      if (given.props.hidden) this.#closed = true;
    });
    $effect(() => this.stay);
  }
  /** The row that Enter picks. */
  get selected() {
    return this.count ? this.#at % this.count : 0;
  }
  /** You typed: the list starts again. */
  typed = () => {
    this.stay();
    this.#at = 0;
    this.#closed = false;
  };
  open() {
    this.#closed = false;
  }
  close() {
    this.#closed = true;
  }
  /** The field lost the focus. */
  leave() {
    this.#leaving = setTimeout(() => {
      if (this.#given.gate.active) this.close();
    }, BLUR_MS);
  }
  stay = () => clearTimeout(this.#leaving);
  /** Replaces what was typed, from its sign (@, # or :) to the caret. */
  choose = (index: number) => {
    const { field, gate } = this.#given;
    if (!gate.active || !gate.allowed) return;
    const pick = this.#emoji(index) ?? this.#place(index) ?? this.#who(index);
    if (pick) field.replace(pick.start, `${pick.text} `);
  };
  #emoji(index: number) {
    const pick = this.emojis?.items[index];
    return pick && { start: this.emojis!.start, text: pick.emoji };
  }
  /** The link of the room or the thread. */
  #place(index: number) {
    const pick = this.places?.items[index];
    return pick && { start: this.places!.start, text: roomReference(pick) };
  }
  /** The link to who was picked, by id (mentions-as-links plan, PR 2), which the field draws as the purple @name. */
  #who(index: number) {
    const pick = this.mentions?.items[index];
    if (!pick) return;
    const { invites, props } = this.#given;
    if (pick.invite) invites.add(pick.handle, pick.email);
    return {
      start: this.mentions!.start,
      text: mentionInsert(pick, props.room),
    };
  }
  /** True when the key was for the list. */
  keydown(event: KeyboardEvent) {
    const { count, selected } = this;
    if (!count) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : count - 1;
      this.#at = (selected + step) % count;
      return true;
    }
    if ((event.key === "Enter" || event.key === "Tab") && !event.isComposing) {
      event.preventDefault();
      this.choose(selected);
      return true;
    }
    if (event.key !== "Escape") return false;
    event.preventDefault();
    event.stopPropagation();
    this.close();
    return true;
  }
}
