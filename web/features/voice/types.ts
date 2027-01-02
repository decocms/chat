import type { Snippet } from "svelte";
import type { ChatBridge } from "../../app/chatTypes";
import type { Playback } from "./playback.svelte";
import type { VoiceRecorder, VoiceView } from "./recorder";

export type VoicePlayerProps = {
  /** The sound: its address, or the sound itself while it is only on this device. Asked at the first play. */
  source: () => string | Blob | undefined;
  ms: number;
  /** The levels, from 0 to 1. */
  wave: readonly number[];
  look: "bubble" | "bar";
  /** The play button's name. */
  label: string;
  t: ChatBridge["t"];
  locale?: string;
  /** What is said in it, or why there is no text yet: its captions. */
  text: string;
  /** When each word of the text starts (shared/voiceWords.ts). */
  words?: readonly number[];
  /** Under the player of a message: its transcript, which follows the sound. */
  under?: Snippet<[Playback]>;
  /** Nobody played it on this device yet: the dot beside the time. */
  unheard?: boolean;
  onplay?: () => void;
};

export type VoiceBarProps = {
  recorder: VoiceRecorder;
  view: VoiceView;
  /** Where the finger that holds is, from where it started. */
  drag: { x: number; y: number };
  sending: boolean;
  onsend: () => void;
  ondiscard: () => void;
  t: ChatBridge["t"];
  locale?: string;
};
