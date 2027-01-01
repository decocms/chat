import type { VoiceRecording } from "../../voice/recorder";
import type { ComposerEntry } from "../drafts";
import { browserFireCapture } from "../fireAudio";
import { browserSpeech } from "../speech";
import type { ComposerProps } from "../types";
import type { FormField } from "./field.svelte";
import type { FormGate } from "./gate.svelte";

type Given = {
  readonly props: ComposerProps;
  readonly entry: ComposerEntry;
  readonly field: FormField;
  readonly gate: FormGate;
};
const two = (value: number) => String(value).padStart(2, "0");
/** "voz-2026-12-31-154210". */
const fileName = (word: string, at: Date) =>
  `${word}-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
const extension = (type: string) =>
  /mp4/.test(type) ? "m4a" : /ogg/.test(type) ? "ogg" : "webm";
/** The microphone of the form: what dictates and records, as it was when the form opened, and the voice message. */
export class FormVoice {
  speech: ComposerProps["speechFactory"];
  capture: ComposerProps["mediaFactory"];
  record: ComposerProps["mediaFactory"];
  transcribe?: (audio: Blob, signal: AbortSignal) => Promise<string>;
  #given: Given;
  /** What a voice message's send reads. The props of a composer that is gone can be gone too, and a recording closes its
   *  file after that when you leave at once. */
  #words: ReturnType<FormVoice["read"]>;
  constructor(given: Given) {
    const { speechFactory, mediaFactory, voiceMessages, voice } = given.props;
    this.#given = given;
    this.speech =
      speechFactory === undefined ? browserSpeech(window) : speechFactory;
    this.capture =
      mediaFactory === undefined ? browserFireCapture(window) : mediaFactory;
    this.record =
      voiceMessages === false || mediaFactory === null
        ? null
        : (browserFireCapture(window, true) ?? null);
    if (voice)
      this.transcribe = (audio, signal) => voice.transcribe(audio, signal);
    this.#words = this.read();
    $effect(() => {
      this.#words = this.read();
    });
    const detach = voice?.beforeLeave(() => given.field.chat?.cancel());
    $effect(() => () => detach?.());
  }
  read() {
    const { onvoiceback, vb } = this.#given.props;
    return {
      name: vb.t("voz"),
      lang: vb.locale?.split("-")[0] || "pt",
      back: onvoiceback,
    };
  }
  keep = (recording: VoiceRecording | null) =>
    this.#given.entry.keptVoice.set(recording);
  /** Not fenced by the gate: a recording that ends after you left the thread is kept, never dropped. */
  send = (recording: VoiceRecording) => {
    const { entry, gate, props } = this.#given,
      { name, lang, back } = this.#words,
      file = fileName(name, new Date());
    if (gate.active) props.onsend?.();
    const sent = entry.sendVoice(recording, {
      name: `${file}.${extension(recording.blob.type)}`,
      textName: `${file}.md`,
      lang,
      back,
    });
    if (!sent) this.keep(recording);
  };
}
