import { untrack } from "svelte";
import { holdMicrophone } from "../../voice/hold";
import {
  createVoiceRecorder,
  VOICE_MIN_MS,
  type VoiceRecorder,
  type VoiceView,
} from "../../voice/recorder";
import { pauseAudio } from "../../voice/solo";
import { holdPage } from "../../voice/unsaved";
import { browserSpeechClock } from "../speech";
import type { FieldGate } from "./gate.svelte";
import type { ChatFieldProps } from "./types";

type Given = {
  readonly props: ChatFieldProps;
  readonly gate: FieldGate;
  /** The mic takes no press now (settle.svelte.ts). */
  readonly still: boolean;
  /** What else is open or listens in the box stops. */
  before(): void;
  focus(): void;
};
const IDLE: VoiceView = {
  phase: "idle",
  held: false,
  resumable: false,
  take: 0,
};
const REST = { x: 0, y: 0 };
/** The voice message: one recording over the row, that you send, throw away, or find again when you come back. */
export class FieldRecording {
  /** Null: this box has no microphone. */
  recorder: VoiceRecorder | null;
  view = $state.raw(IDLE);
  drag = $state.raw(REST);
  sending = $state(false);
  /** What a screen reader hears. */
  said = $state("");
  mic = $state.raw<HTMLElement | null>(null);
  on = $derived.by(() => this.view.phase !== "idle");
  #given: Given;
  constructor(given: Given) {
    this.#given = given;
    this.recorder = this.#create();
    if (this.recorder) this.#follow(this.recorder);
    $effect(() => given.props.onvoicestate?.(this.on));
  }
  #follow(recorder: VoiceRecorder) {
    const { props } = this.#given;
    $effect(() => {
      const { keptVoice } = props;
      if (!keptVoice || this.on) return;
      untrack(() => {
        recorder.restore(keptVoice);
        props.onkeepvoice(null);
      });
    });
    $effect(() => {
      if (!this.on) return;
      holdPage(recorder, true);
      return () => holdPage(recorder, false);
    });
    $effect(() => {
      const { mic } = this;
      if (mic) return untrack(() => this.#hold(mic, recorder));
    });
    $effect(() => () => this.#leave(recorder));
  }
  #create() {
    const { props } = this.#given;
    if (!props.recordFactory) return null;
    return createVoiceRecorder({
      capture: props.recordFactory,
      clock: browserSpeechClock,
      now: () => performance.now(),
      view: (next) => {
        if (next.phase !== this.view.phase) {
          if (next.phase === "recording") this.said = props.t("Gravando");
          if (next.phase === "paused") this.said = props.t("Gravação pausada");
        }
        this.view = next;
      },
      issue: (issue) => props.onrecordissue(issue),
    });
  }
  /** The finger that holds the mic. */
  #hold(mic: HTMLElement, recorder: VoiceRecorder) {
    const { props } = this.#given;
    return holdMicrophone(mic, {
      enabled: () =>
        this.#free() && !props.state.dictating && !this.#given.still,
      start: () => this.#start(true),
      drag: (x, y) => {
        this.drag = { x, y };
      },
      end: (how) => {
        if (how === "send") void this.send();
        else if (how === "cancel") this.#discard(props.t("Gravação cancelada"));
        else {
          recorder.lock();
          this.said = props.t("Gravação travada");
        }
      },
    });
  }
  #free() {
    const { gate, props } = this.#given;
    return gate.ok() && !props.state.waiting && !this.on;
  }
  #start(held: boolean) {
    if (!this.recorder || !this.#free()) return;
    this.#given.before();
    this.drag = REST;
    pauseAudio();
    void this.recorder.start(held);
  }
  press = () => this.#start(false);
  /** Back to the field after the recording. Not on a touch screen, where the focus opens the keyboard. */
  #after(said: string) {
    this.said = said;
    if (!window.matchMedia("(pointer: coarse)").matches) this.#given.focus();
  }
  #discard(said: string) {
    this.recorder?.cancel();
    this.#after(said);
  }
  discard = () => this.#discard(this.#given.props.t("Gravação descartada"));
  send = async () => {
    const { recorder } = this,
      { gate, props } = this.#given;
    if (!recorder || !gate.ok() || this.sending) return;
    if (this.view.phase === "opening" || recorder.ms() < VOICE_MIN_MS) {
      this.discard();
      props.onrecordissue("short");
      return;
    }
    this.sending = true;
    try {
      const recording = await recorder.finish();
      // `onvoice` still takes it if you left meanwhile (ComposerForm).
      if (recording) props.onvoice(recording);
      if (!gate.active) return;
      if (recording) this.#after(props.t("Mensagem de voz enviada"));
      else props.onrecordissue("failed");
    } finally {
      if (gate.active) this.sending = false;
    }
  };
  /** Stops and stays: pausing loses nothing. */
  rest() {
    if (this.view.phase === "opening") this.recorder?.cancel();
    else void this.recorder?.pause();
  }
  pause() {
    void this.recorder?.pause();
  }
  /** You left the thread: the microphone goes off, and the recording waits here. */
  #leave(recorder: VoiceRecorder) {
    if (this.sending) return;
    const { props } = this.#given;
    recorder.detach();
    if (recorder.ms() < VOICE_MIN_MS) recorder.cancel();
    else
      void recorder.finish().then((recording) => {
        if (recording) props.onkeepvoice(recording);
      });
  }
}
