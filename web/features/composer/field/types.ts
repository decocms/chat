import type { Snippet } from "svelte";
import type { HTMLTextareaAttributes } from "svelte/elements";
import type { Translate } from "../../../lib/translate";
import type { VoiceIssue, VoiceRecording } from "../../voice/recorder";
import type { FieldLink } from "../fieldTokens";
import type { FireCaptureFactory } from "../fireAudio";
import type { SpeechFactory } from "../speech";
import type { FieldState } from "./state.svelte";

export type ChatFieldProps = {
  /** Where the caret is and what the microphone does: its parent reads and writes them too. */
  state: FieldState;
  /** The text in the field. */
  value: string;
  /** The draft's revision; dictation stops when it moves under it. */
  revision: number;
  /** Every change to the text: typing, an emoji, dictation. */
  onedit: (text: string) => void;
  /** Enter or the send button, after any dictation in progress has settled. */
  onsubmit: () => void;
  t: Translate;
  locale: string;
  placeholder: string;
  label: string;
  id: string;
  /** Turns the whole box off. */
  disabled: boolean;
  /** There is something to send: the send button shows (on phones it takes the mic's place). */
  ready: boolean;
  /** Turns only the send button off. */
  sendDisabled: boolean;
  /** Extra guard checked before acting (the room fences an outgoing composer with it). */
  enabled: () => boolean;
  /** Runs before Enter sends; return true when it handled the key. */
  onkeydown: (event: KeyboardEvent) => boolean;
  /** Items of the + menu (styled like the design system's dropdown menu: same box, row radius and padding). */
  menu: Snippet<
    [
      close: () => void,
      /** Starts the dictation ("Ditar texto"); none when this browser cannot dictate. */
      dictate: (() => void) | undefined,
    ]
  >;
  /** Shown inside the field, above the text: the reply strip and the attachments. */
  above: Snippet;
  /** Whose recent emojis the emoji picker shows first. */
  account: string;
  speechFactory?: SpeechFactory | null;
  captureFactory?: FireCaptureFactory | null;
  transcribe?: (audio: Blob, signal: AbortSignal) => Promise<string>;
  inputProps: Omit<
    HTMLTextareaAttributes,
    "value" | "class" | "style" | "children" | "onfocus" | "onblur"
  >;
  /** After a typed change (not dictation/emoji). */
  oninputtext: () => void;
  onfocusfield: () => void;
  onblurfield: () => void;
  /** Whether `@handle` names someone here: known mentions are tinted behind the text and
   *  Backspace, Delete and the arrows treat each one as a single unit. */
  mention: (handle: string) => boolean;
  /** The room and thread links in the text that the field shows as their chip (the text keeps the link). Each one
   *  is a single unit: one Backspace deletes it, the caret can't go inside it, copy keeps the link. */
  links: (text: string) => FieldLink[];
  /** The microphone of a voice message; null: this box has none. */
  recordFactory?: FireCaptureFactory | null;
  /** Sends a recording. It still takes one that ends after you left. */
  onvoice: (recording: VoiceRecording) => void;
  /** A recording that waits for this box: it opens paused, and `onkeepvoice(null)` says that it was taken. */
  keptVoice: VoiceRecording | null;
  /** You left while you recorded: the recording, for the next time this box opens. */
  onkeepvoice: (recording: VoiceRecording | null) => void;
  onrecordissue: (issue: VoiceIssue) => void;
  /** The phone's composer at rest (ComposerForm `rest`): the row of controls is not on screen. */
  resting: boolean;
  /** The microphone takes no press right after a send or after the box opens: a second tap of the same finger would
   *  start a recording (ComposerForm `rest`). */
  settles: boolean;
  /** The button that closes the composer is at the left of the line (ComposerForm). */
  closes: boolean;
  /** A recording is on or waits here. */
  onvoicestate?: (waiting: boolean) => void;
};
