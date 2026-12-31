import { VOICE_WAVE } from "../../../shared/composition";
import type { Voice } from "../../../shared/room";

/** A recording has one level of the voice for each part of this many ms. */
export const LEVEL_MS = 100;
/** The step between two bars of a waveform, in px: a 3 px bar and a 2 px gap. */
export const BAR_STEP = 5;
/** The lowest bar: silence is a dot, not a hole. */
export const FLOOR = 0.05;

/** The microphone's RMS (0 to 1) as a bar's height (0 to 1). In decibels, as people hear it: -50 dB is silence and
 *  -10 dB fills the bar. */
export function voiceLevel(rms: number): number {
  if (!(rms > 0)) return FLOOR;
  const height = (20 * Math.log10(rms) + 50) / 40;
  return Math.min(1, Math.max(FLOOR, height));
}

/** `levels` as `count` bars. A bar is between the loudest and the mean of its part, so a short word still shows. */
export function resample(levels: readonly number[], count: number): number[] {
  if (!levels.length) return Array.from({ length: count }, () => FLOOR);
  return Array.from({ length: count }, (_, index) => {
    const from = Math.floor((index * levels.length) / count),
      to = Math.max(
        from + 1,
        Math.floor(((index + 1) * levels.length) / count),
      ),
      part = levels.slice(from, to);
    return (
      (Math.max(...part) +
        part.reduce((sum, value) => sum + value, 0) / part.length) /
      2
    );
  });
}

/** The message's waveform, as `count` heights from 0 (a dot) to 1. With fewer levels than bars, a bar is on the line
 *  between two levels, so a short message has no steps. The quietest and the loudest part of the message fill the
 *  height, so a long message is not a block and a quiet one is not a line. Silence stays dots. */
export function fitWave(levels: readonly number[], count: number): number[] {
  const last = levels.length - 1;
  if (last < 0) return Array.from({ length: count }, () => 0);
  const bars =
    levels.length > count
      ? resample(levels, count)
      : Array.from({ length: count }, (_, index) => {
          const at = (index * last) / Math.max(1, count - 1),
            from = levels[Math.floor(at)]!;
          return from + (levels[Math.ceil(at)]! - from) * (at % 1);
        });
  const sorted = [...bars].sort((a, b) => a - b),
    part = (share: number) => sorted[Math.round(share * (count - 1))]!,
    high = part(0.97);
  if (high < 0.12) return bars.map(() => 0);
  // The noise of a room under one even voice does not become a voice.
  const low = Math.min(part(0.06), high - 0.16);
  return bars.map(
    (level) => Math.min(1, Math.max(0, (level - low) / (high - low))) ** 1.25,
  );
}

/** The levels that go with the message (shared/commands.ts msg `voice`): whole numbers from 0 to 100. */
export const packWave = (levels: readonly number[]): number[] =>
  resample(levels, Math.min(VOICE_WAVE, Math.max(1, levels.length))).map(
    (level) => Math.round(level * 100),
  );

/** `0:08`, `1:42`. */
export function voiceClock(ms: number): string {
  const seconds = Math.floor(ms / 1000 + 1e-6);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The levels that came with a message, from 0 to 1. */
export const messageWave = (voice: Voice): number[] =>
  voice.wave.map((level) => level / 100);

/** The waveform's side space: the playhead at an end is whole. */
export const INSET = 6;
/** How many bars fit in a player's waveform. */
const barsIn = (width: number) =>
  Math.max(8, Math.floor((width - INSET * 2 + 2) / BAR_STEP));
/** All the bars as one line with round ends, for an SVG path of this size. */
export function waveLine(
  wave: readonly number[],
  width: number,
  height: number,
): string {
  if (!width || !height) return "";
  const most = Math.min(height - 6, 30) - 3;
  return fitWave(wave, barsIn(width))
    .map((level, index) => {
      const tall = Math.max(0.01, level * most);
      return `M${INSET + 1.5 + index * BAR_STEP} ${((height - tall) / 2).toFixed(2)}v${tall.toFixed(2)}`;
    })
    .join("");
}
/** Where the playhead is, in px, for a part (0 to 1) of the sound. */
export const waveHead = (width: number, part: number) =>
  INSET + part * ((barsIn(width) - 1) * BAR_STEP + 3);
/** The part of the sound (0 to 1, or outside it) under a pointer. */
export const wavePart = (x: number, box: DOMRect) =>
  (x - box.left - INSET) / Math.max(1, box.width - INSET * 2);
