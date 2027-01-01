import type { ChatBridge } from "../../app/chatTypes";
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
