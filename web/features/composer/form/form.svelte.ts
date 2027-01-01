import { untrack } from "svelte";
import type { ComposerEntry, ComposerState } from "../drafts";
import type { ComposerProps } from "../types";
import { RoomDrop } from "./drop.svelte";
import { focusOnEnter } from "./enter.svelte";
import { sayErrors } from "./errors.svelte";
import { FormField } from "./field.svelte";
import { FormGate } from "./gate.svelte";
import { DraftInvites } from "./invites.svelte";
import { dropReply, editLast } from "./keys";
import { FieldChips } from "./links.svelte";
import { PollDialogState } from "./pollDialog.svelte";
import { FormSend, syncEntry } from "./send.svelte";
import { Suggestions } from "./suggestions.svelte";
import { FormVoice } from "./voice.svelte";

type Given = {
  readonly props: ComposerProps;
  readonly entry: ComposerEntry;
  readonly draft: ComposerState;
};
/** The parts of a composer's form, joined: what you do in the field goes to each part that it concerns. */
export class FormParts {
  field = new FormField();
  gate: FormGate;
  voice: FormVoice;
  send: FormSend;
  chips: FieldChips;
  suggest: Suggestions;
  poll: PollDialogState;
  drop: RoomDrop;
  #given: Given;
  /** At rest in the phone's bar: only the slot and the typing line are on screen. */
  resting = $derived.by(() => !!this.#given.props.rest?.on);
  constructor(given: Given) {
    this.#given = given;
    const { field } = this,
      { entry, props } = given,
      invites = new DraftInvites(),
      base = {
        props,
        entry,
        field,
        invites,
        get draft() {
          return given.draft;
        },
      };
    const gate = new FormGate(base);
    const parts = {
      ...base,
      gate,
      // Spread would read it once.
      get draft() {
        return given.draft;
      },
    };
    this.gate = gate;
    sayErrors({
      get error() {
        return given.draft.error;
      },
      get voiceIssue() {
        return field.voiceIssue;
      },
      get t() {
        return props.vb.t;
      },
    });
    this.voice = new FormVoice(parts);
    this.send = new FormSend(parts);
    this.chips = new FieldChips(parts);
    this.suggest = new Suggestions(parts);
    syncEntry(entry, props);
    const detach = entry.attachFocus(this.#focus);
    $effect(() => detach);
    // At rest nothing listens, and nothing said is lost: a dictation ends in the draft, one that you sent goes on, and a
    // recording waits paused.
    $effect(() => {
      if (this.resting) untrack(() => field.chat?.rest());
    });
    this.poll = new PollDialogState(props);
    this.drop = new RoomDrop({ field, gate, add: this.add });
    focusOnEnter(props, field, gate);
  }
  get draft() {
    return this.#given.draft;
  }
  /** The field, from somewhere else: a phone's composer at rest opens first. */
  #focus = () => {
    this.#given.props.rest?.wake();
    this.field.focus();
  };
  /** Files for the draft, and the field takes the turn. */
  add = (files: readonly File[]) => {
    this.#given.entry.addFiles(files);
    this.#focus();
  };
  edit = (text: string) => {
    this.#given.entry.edit(text);
    this.send.typing.edit(text);
    this.suggest.close();
  };
  leave = () => {
    this.send.typing.stop();
    this.suggest.leave();
  };
  /** True when the key did something other than type. */
  keydown = (event: KeyboardEvent) => {
    const { draft, entry, props } = this.#given;
    return (
      this.suggest.keydown(event) ||
      editLast(event, draft, props) ||
      dropReply(event, draft, entry)
    );
  };
  /** "Mencionar alguém" and "Mencionar sala" in the + menu. */
  sign = (sign: "@" | "#") => {
    this.field.sign(sign, this.#given.draft.text);
    this.suggest.open();
  };
}
