import { untrack } from "svelte";
import { createDictationController } from "../dictation";
import { browserSpeechClock } from "../speech";
import type { FieldGate } from "./gate.svelte";
import type { FieldText } from "./text.svelte";
import type { ChatFieldProps } from "./types";

/** The dictation: what you say goes in the text as it comes. Its controller is the one of ../dictation.ts. */
export class FieldDictation {
  speech: ReturnType<typeof createDictationController>;
  #props: ChatFieldProps;
  #gate: FieldGate;
  #text: FieldText;
  /** The text before the dictation. */
  #before = "";
  #seconds = $state(0);
  constructor(props: ChatFieldProps, gate: FieldGate, text: FieldText) {
    this.#props = props;
    this.#gate = gate;
    this.#text = text;
    const { state } = props,
      { ok } = gate;
    this.speech = createDictationController({
      capture: props.captureFactory || undefined,
      transcribe: props.transcribe,
      clock: browserSpeechClock,
      current: ok,
      refining: (on) => {
        if (gate.active) state.refining = on;
      },
      factory: props.speechFactory || undefined,
      coarse: () => window.matchMedia("(pointer: coarse)").matches,
      locale: props.locale,
      read: () => ({
        text: props.value,
        revision: props.revision,
        ...text.selection(),
      }),
      write: text.write,
      canStart: () =>
        ok() &&
        !state.waiting &&
        document.activeElement === state.textarea &&
        !gate.covered(),
      recording: (on) => {
        if (gate.active) state.dictating = on;
      },
      error: (issue) => {
        if (gate.active) state.voiceIssue = issue;
      },
      ended: () => {
        void text.focus(undefined, () => !gate.covered() && !props.resting);
      },
    });
    $effect(() => {
      void props.value;
      void props.revision;
      untrack(() => this.speech.sync());
    });
    $effect(() => () => this.speech.dispose());
    $effect(() => {
      if (state.dictating) return untrack(() => this.#count());
    });
  }
  #count() {
    this.#before = this.#props.value;
    this.#seconds = 0;
    const started = Date.now();
    const timer = setInterval(() => {
      this.#seconds = Math.floor((Date.now() - started) / 1000);
    }, 250);
    return () => clearInterval(timer);
  }
  /** How long you have dictated: "0:07". */
  get time() {
    return `${Math.floor(this.#seconds / 60)}:${String(this.#seconds % 60).padStart(2, "0")}`;
  }
  /** "Ditar texto" of the + menu. */
  start = () => {
    if (!this.#gate.ok()) return;
    this.#props.state.textarea?.focus();
    void this.speech.start();
  };
  stop = () => {
    if (!this.#gate.ok()) return;
    this.#props.state.textarea?.focus();
    this.speech.stop();
  };
  /** Puts the text back as it was before the dictation. */
  discard = () => {
    if (!this.#gate.ok()) return;
    const text = this.#before;
    this.speech.cancel();
    this.#props.onedit(text);
    void this.#text.focus(text.length);
  };
}
