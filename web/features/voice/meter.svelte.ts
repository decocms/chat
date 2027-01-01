import { prefersReducedMotion } from "svelte/motion";
import { holdLevel } from "./holdStyle";
import { drawLive } from "./liveWave";
import type { VoiceBarProps } from "./types";
import { voiceClock } from "./wave";

/** The clock and the voice of a recording, on the bar: the wave in a canvas, or the ring of the held microphone. `props`
 *  gives the bar's props, read when they are needed. */
export function createVoiceMeter(props: () => VoiceBarProps) {
  let canvas = $state.raw<HTMLCanvasElement | null>(null);
  let ring: HTMLElement | null = null;
  let width = $state.raw(0);
  let height = $state.raw(0);
  let time = $state.raw("0:00");
  const paint = (ms: number) => {
    if (canvas)
      drawLive(
        canvas,
        props().recorder.wave(),
        ms,
        { width, height },
        prefersReducedMotion.current,
      );
  };
  const show = () => {
    const { recorder } = props();
    recorder.hear();
    const ms = recorder.ms();
    time = voiceClock(ms);
    paint(ms);
    if (ring) holdLevel(ring, recorder.wave().voice());
  };
  // The clock and the wave follow the recording, frame by frame (60 a second are enough); with reduced motion, twice a
  // second. Only the canvas and the ring change at each frame: the component does not. Nothing runs when it does not record.
  $effect(() => {
    if (props().view.phase !== "recording") return;
    let frame = 0,
      last = -1000;
    const draw = (at: number) => {
      frame = requestAnimationFrame(draw);
      if (at - last < (prefersReducedMotion.current ? 500 : 10)) return;
      last = at;
      show();
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  });
  // While the microphone opens: the line that waits for the voice.
  $effect(() => {
    if (props().view.phase === "opening") paint(0);
  });
  return {
    get time() {
      return time;
    },
    get width() {
      return width;
    },
    set width(value: number) {
      width = value;
    },
    get height() {
      return height;
    },
    set height(value: number) {
      height = value;
    },
    canvas(node: HTMLCanvasElement) {
      canvas = node;
      return () => {
        canvas = null;
      };
    },
    ring(node: HTMLElement) {
      ring = node;
      return () => {
        ring = null;
      };
    },
  };
}
export type VoiceMeter = ReturnType<typeof createVoiceMeter>;
