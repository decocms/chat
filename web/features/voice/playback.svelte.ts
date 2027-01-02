import { wavePart } from "./wave";
import type { VoicePlayerProps } from "./types";

const SPEEDS = [1, 1.5, 2];
const STEPS: Partial<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
};

/** One voice message that plays: its sound, where it is, and its speed. `props` gives the player's props, read when they
 *  are needed. */
export function createPlayback(props: () => VoicePlayerProps) {
  let audio: HTMLAudioElement | null = null;
  let playing = $state.raw(false);
  let failed = $state.raw(false);
  let pos = $state.raw(0);
  let speed = $state.raw(1);
  let dragging = false;
  let frame = 0;
  /** The player knows the file, and `onmetadata` put it at the place that you picked. `readyState` says it a moment
   *  before the event: a frame between the two would read 0 and lose the place. */
  let known = false;
  let owned: string | undefined;
  /** The sound this player plays: the room's copy of the message does not change it in the middle. */
  let address: string | undefined;

  function open(element: HTMLAudioElement): boolean {
    if (address) return true;
    const sound = props().source();
    if (!sound) return false;
    address =
      typeof sound === "string" ? sound : (owned = URL.createObjectURL(sound));
    element.src = address;
    return true;
  }
  /** The place that you picked, once the player knows the file. */
  function place() {
    if (audio && known) audio.currentTime = pos / 1000;
  }
  function follow() {
    cancelAnimationFrame(frame);
    if (!playing || !audio) return;
    if (!dragging && !audio.seeking && known)
      pos = Math.min(props().ms, audio.currentTime * 1000);
    frame = requestAnimationFrame(follow);
  }
  async function play(element: HTMLAudioElement) {
    failed = false;
    if (!open(element)) {
      failed = true;
      return;
    }
    if (pos >= props().ms) pos = 0;
    place();
    element.defaultPlaybackRate = element.playbackRate = speed;
    try {
      await element.play();
    } catch (error) {
      // Paused before it started: not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError"))
        failed = true;
    }
  }
  function toggle() {
    if (!audio) return;
    if (playing) audio.pause();
    else void play(audio);
  }
  /** From a word of the text. */
  function playFrom(to: number) {
    // A word with a time after the end has no sound: a play from there would start again at 0.
    if (to >= props().ms) return;
    seek(to);
    // The sound itself, not `playing`: its event comes a moment after a pause.
    if (audio?.paused) void play(audio);
  }
  function seek(to: number) {
    pos = Math.max(0, Math.min(props().ms, to));
    place();
  }
  const point = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    const box = event.currentTarget.getBoundingClientRect();
    seek(wavePart(event.clientX, box) * props().ms);
  };
  const drop = () => {
    dragging = false;
  };

  return {
    get playing() {
      return playing;
    },
    get failed() {
      return failed;
    },
    /** Where it is, in ms. */
    get pos() {
      return pos;
    },
    get speed() {
      return speed;
    },
    /** It plays, or it stopped in the middle. */
    get started() {
      return playing || !!pos;
    },
    toggle,
    playFrom,
    nextSpeed() {
      speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
      if (audio) audio.defaultPlaybackRate = audio.playbackRate = speed;
    },
    /** The `<audio>`. When the player goes, the sound stops. */
    element(node: HTMLAudioElement) {
      audio = node;
      return () => {
        cancelAnimationFrame(frame);
        node.pause();
        if (owned) URL.revokeObjectURL(owned);
        audio = null;
      };
    },
    // ---- what the `<audio>` tells ----
    onmetadata() {
      known = true;
      if (pos) place();
    },
    onplay() {
      playing = true;
      props().onplay?.();
      follow();
    },
    onpause() {
      playing = false;
    },
    onended() {
      playing = false;
      pos = 0;
    },
    onerror() {
      if (address) failed = true;
    },
    // ---- the waveform as a slider ----
    onkeydown(event: KeyboardEvent) {
      const step = STEPS[event.key];
      if (step) seek(pos + step * 1000);
      else if (event.key === "Home") seek(0);
      else if (event.key === "End") seek(props().ms);
      else if (event.key === " ") toggle();
      else return;
      event.preventDefault();
      event.stopPropagation();
    },
    onpointerdown(event: PointerEvent & { currentTarget: HTMLElement }) {
      if (event.button) return;
      dragging = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      point(event);
    },
    onpointermove(event: PointerEvent & { currentTarget: HTMLElement }) {
      if (dragging) point(event);
    },
    onpointerup: drop,
    onpointercancel: drop,
  };
}
export type Playback = ReturnType<typeof createPlayback>;
