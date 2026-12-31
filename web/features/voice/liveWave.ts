import { BAR_STEP, FLOOR, LEVEL_MS, voiceLevel } from "./wave";

/** How fast a value goes to its new one, in ms. The voice goes up fast and comes down slowly, so a bar does not flicker. */
const RISE = 18,
  FALL = 120,
  /** The open bar follows the voice; a closed one goes to the level that is saved. */
  FOLLOW = 22,
  SETTLE = 60;
const toward = (from: number, to: number, ms: number, pace: number) =>
  from + (to - from) * (1 - Math.exp(-ms / pace));

/** The waveform of a recording while it comes. The recorded time is its only clock: it says which level is open
 *  (`levels[floor(ms / LEVEL_MS)]`) and where each bar is (`liveBars`). So the bars and their movement cannot be out of
 *  step, however late the microphone is read, and a pause changes nothing. */
export function createLiveWave(saved: readonly number[] = []) {
  /** What the recording keeps: one level (0 to 1) each LEVEL_MS. */
  const levels = [...saved],
    /** What the bars show. */
    shown = [...saved];
  let at = 0,
    voice = FLOOR,
    top = 0,
    sum = 0,
    reads = 0;
  return {
    levels: levels as readonly number[],
    shown: shown as readonly number[],
    /** The recorded time of the last read. */
    at: () => at,
    /** The voice now, from 0 to 1, without jumps. */
    voice: () => voice,
    /** The microphone's RMS at `ms` of the recording. */
    hear(rms: number, ms: number) {
      const passed = Math.max(1, ms - at),
        level = voiceLevel(rms),
        open = Math.floor(ms / LEVEL_MS);
      at = ms;
      voice = toward(voice, level, passed, level > voice ? RISE : FALL);
      if (open >= levels.length) top = sum = reads = 0;
      // Nobody read the microphone for a while: those parts have the level of now.
      while (levels.length < open) {
        levels.push(voice);
        shown.push(voice);
      }
      top = Math.max(top, voice);
      sum += voice;
      reads++;
      levels[open] = (top + sum / reads) / 2;
      if (shown.length <= open) shown.push(FLOOR);
      for (let i = Math.max(0, open - 4); i <= open; i++)
        shown[i] = toward(
          shown[i]!,
          i === open ? voice : levels[i]!,
          passed,
          i === open ? FOLLOW : SETTLE,
        );
    },
  };
}
export type LiveWave = ReturnType<typeof createLiveWave>;

/** Gives each bar on screen at `ms`, from the newest: its left edge, its level (undefined: before the recording) and how
 *  much it shows (the newest comes in, and the left edge goes out). `still` moves a whole bar at a time. */
export function liveBars(
  wave: Pick<LiveWave, "shown">,
  ms: number,
  width: number,
  still: boolean,
  bar: (x: number, level: number | undefined, alpha: number) => void,
) {
  const open = Math.floor(ms / LEVEL_MS),
    part = still ? 1 : ms / LEVEL_MS - open;
  for (let back = 0; ; back++) {
    const x = width - 3 - (back + (still ? 0 : part)) * BAR_STEP;
    if (x <= -3) return;
    bar(
      x,
      wave.shown[open - back],
      Math.min(1, (x + 3) / 24) * (back ? 1 : Math.min(1, part / 0.35)),
    );
  }
}

/** Draws the bars in the color of the canvas's text. One canvas and no element for each bar: this runs at each frame. */
export function drawLive(
  canvas: HTMLCanvasElement,
  wave: Pick<LiveWave, "shown">,
  ms: number,
  size: { width: number; height: number },
  still: boolean,
) {
  const context = canvas.getContext("2d"),
    { width, height } = size;
  if (!context || !width || !height) return;
  const ratio = window.devicePixelRatio || 1,
    wide = Math.round(width * ratio),
    high = Math.round(height * ratio);
  if (canvas.width !== wide || canvas.height !== high) {
    canvas.width = wide;
    canvas.height = high;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.fillStyle = getComputedStyle(canvas).color;
  const most = Math.min(height - 4, 28);
  liveBars(wave, ms, width, still, (x, level, alpha) => {
    // Decibels make quiet and loud speech almost as tall: the curve opens the space between them.
    const loud = Math.max(0, ((level ?? 0) - FLOOR) / (1 - FLOOR)) ** 1.55,
      tall = Math.max(3, loud * most);
    context.globalAlpha = level === undefined ? alpha * 0.4 : alpha;
    context.beginPath();
    context.roundRect(x, (height - tall) / 2, 3, tall, 1.5);
    context.fill();
  });
  context.globalAlpha = 1;
}
