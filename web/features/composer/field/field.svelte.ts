import { untrack } from "svelte";
import { markdownPaste, markdownShortcut } from "../markdownShortcuts";
import { enterSends, touchOnly } from "../model";
import { FieldDictation } from "./dictation.svelte";
import { FieldGate } from "./gate.svelte";
import { FieldMenus } from "./menus.svelte";
import { FieldRecording } from "./recording.svelte";
import { FieldSettle } from "./settle.svelte";
import { FieldText } from "./text.svelte";
import type { ChatFieldProps } from "./types";

/** The parts of the chat box, joined: a key, a press or a send goes to each part that it concerns. */
export class FieldParts {
  gate: FieldGate;
  text: FieldText;
  dictation: FieldDictation;
  recording: FieldRecording;
  menus: FieldMenus;
  settle: FieldSettle;
  /** The field has the focus: the shortcut hints show only while you select text in it. */
  focused = $state(false);
  #props: ChatFieldProps;
  constructor(props: ChatFieldProps) {
    this.#props = props;
    const gate = (this.gate = new FieldGate(props)),
      text = (this.text = new FieldText(props, gate)),
      dictation = (this.dictation = new FieldDictation(props, gate, text)),
      menus = (this.menus = new FieldMenus(gate, () => {
        dictation.speech.cancel();
        text.readCaret();
      })),
      settle = (this.settle = new FieldSettle(props));
    this.recording = new FieldRecording({
      props,
      gate,
      get still() {
        return settle.still;
      },
      before: () => {
        dictation.speech.cancel();
        menus.closeAll();
      },
      focus: () => void text.focus(),
    });
    $effect(() => {
      if (props.disabled) untrack(() => this.cancel());
    });
    $effect(() => this.#listen());
  }
  /** A send waits, or the box is off. */
  get off() {
    return this.#props.state.waiting || this.#props.disabled;
  }
  /** Phones: one cell, like WhatsApp (Gimenes #3821): the mic while the box is empty, send once there is something to
   *  send, stop while you dictate. A computer has room for both: the mic stays next to send, so you can dictate into text
   *  that is already there (Daniel, 2026-11-25). */
  get swap() {
    const { ready, state } = this.#props;
    return (ready || this.settle.sent) && !state.dictating && !state.refining;
  }
  #listen() {
    const { dictation, gate, menus, recording } = this,
      { speech } = dictation,
      off = new AbortController(),
      { signal } = off;
    const escape = (event: KeyboardEvent) => {
      // With the phone's bar, Escape in the field drops what you dictate now (`keydown`). Any other one closes the box,
      // which loses nothing (`rest`).
      if (
        event.key === "Escape" &&
        gate.ok() &&
        !gate.covered() &&
        !this.#props.settles
      )
        speech.cancel();
    };
    const visibility = () => {
      if (document.visibilityState === "visible") return;
      speech.cancel();
      recording.pause();
    };
    document.addEventListener("keydown", escape, { capture: true, signal });
    document.addEventListener("visibilitychange", visibility, { signal });
    document.addEventListener("pointerdown", menus.press, { signal });
    window.addEventListener("blur", () => speech.cancel(), { signal });
    return () => off.abort();
  }
  /** Stops dictation without sending. A voice message stops and stays. */
  cancel() {
    this.dictation.speech.cancel();
    this.recording.rest();
    this.menus.closeAll();
  }
  /** The phone's composer goes to rest: the words said so far, and those still on their way, go to the draft. What you
   *  sent while it was finished is still sent. */
  rest() {
    if (!this.#props.state.waiting) this.dictation.speech.stop();
    this.recording.rest();
    this.menus.closeAll();
  }
  submit = async () => {
    const { speech } = this.dictation,
      { onsubmit, state } = this.#props;
    if (!this.gate.ok() || state.waiting) return;
    if (!speech.working()) {
      speech.cancel();
      this.settle.send();
      onsubmit();
      return;
    }
    state.waiting = true;
    try {
      const snapshot = await speech.finish();
      if (snapshot && this.gate.ok()) this.#sendSaid(snapshot);
    } finally {
      if (this.gate.active) state.waiting = false;
    }
  };
  /** The words came: they go, unless the draft changed meanwhile. */
  #sendSaid(said: { text: string; revision: number; late?: true }) {
    const props = this.#props,
      { state } = props,
      { ok } = this.gate;
    if (props.revision !== said.revision || props.value !== said.text) return;
    if (props.settles && (state.voiceIssue || said.late || !props.ready)) {
      // The words did not come. The phone's box can be closed by now: the rest stays in the draft, and the row over the
      // bar says why.
      state.voiceIssue ||= "failed";
      return;
    }
    this.dictation.speech.cancel();
    if (ok() && props.revision === said.revision) props.onsubmit();
  }
  form = (event: SubmitEvent) => {
    event.preventDefault();
    void this.submit();
  };
  /** The arrow on a touch screen: it goes when the finger is up, and the keyboard stays. */
  tapSend = (event: TouchEvent) => {
    if (this.#props.sendDisabled || !this.gate.ok()) return;
    event.preventDefault();
    void this.submit();
  };
  input = (event: Event & { currentTarget: HTMLTextAreaElement }) => {
    if (!this.gate.ok()) return;
    this.dictation.speech.cancel();
    this.text.typed(event);
    this.#props.oninputtext();
  };
  keydown = (event: KeyboardEvent) => {
    const { onkeydown, state } = this.#props,
      { speech } = this.dictation;
    if (!this.gate.ok() || state.waiting) return;
    if (event.key === "Escape" && state.dictating) {
      event.preventDefault();
      event.stopPropagation();
      speech.cancel();
      return;
    }
    if (
      speech.keydown(event) ||
      onkeydown(event) ||
      markdownShortcut(event) ||
      this.text.keydown(event)
    )
      return;
    const touch = touchOnly((query) => window.matchMedia(query).matches);
    if (!enterSends(event, touch)) return;
    event.preventDefault();
    void this.submit();
  };
  keyup = (event: KeyboardEvent) => {
    this.dictation.speech.keyup(event);
    this.text.readCaret(event.key === "ArrowLeft" || event.key === "ArrowUp");
  };
  paste = (event: ClipboardEvent) => {
    if (this.gate.ok() && !this.text.paste(event)) markdownPaste(event);
  };
  focus = () => {
    this.focused = true;
    this.#props.onfocusfield();
  };
  blur = () => {
    const { onblurfield, state } = this.#props;
    this.focused = false;
    if (!state.waiting && !this.settle.rested) this.dictation.speech.cancel();
    onblurfield();
  };
  /** A press on a button of the row keeps the focus in the field. */
  keepFocus = (event: Event) => {
    if (this.gate.ok()) event.preventDefault();
  };
}
