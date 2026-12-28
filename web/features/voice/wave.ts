import { VOICE_WAVE } from "../../../shared/composition";

/** One level of the voice each this many ms (fireAudio.ts samples the microphone at this rate). */
export const LEVEL_MS = 100;
/** The step between two bars of a waveform, in px: a 3 px bar and a 2 px gap. */
export const BAR_STEP = 5;
/** The lowest bar: silence is a dot, not a hole. */
const FLOOR = 0.05;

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
