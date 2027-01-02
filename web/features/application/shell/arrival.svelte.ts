import { prefersReducedMotion } from "svelte/motion";
import { REVEAL_STEPS_MS, type Landing } from "../../welcome/landing";
import type { ShellPlace } from "./place.svelte";

type Stage = 0 | 1 | 2 | 3;
/**
 * The welcome's end (web/features/welcome/landing.ts): it turns into the room you made or picked, and the app comes in
 * around that room while your agent starts it, with no button: the rail, then the room's sidebar, then its header
 * (REVEAL_STEPS_MS from when you landed; all at once with reduced motion). Then it is the normal app.
 */
export class Arrival {
  #place: ShellPlace;
  #landing: () => Landing | null;
  /** How much is in: nothing, the rail, the sidebar, all. */
  stage = $state<Stage>(3);
  constructor(place: ShellPlace, landing: () => Landing | null) {
    this.#place = place;
    this.#landing = landing;
    const reach = (stage: number) => () => (this.stage = stage as Stage);
    $effect(() => {
      const at = this.#at;
      if (!at) return;
      if (prefersReducedMotion.current) {
        this.stage = 3;
        return;
      }
      this.stage = 0;
      const timers = REVEAL_STEPS_MS.map((ms, i) =>
        setTimeout(reach(i + 1), Math.max(0, at + ms - Date.now())),
      );
      return () => timers.forEach(clearTimeout);
    });
  }
  #at = $derived.by(() => this.#landing()?.at ?? 0);
  #room = $derived.by(() => this.#landing()?.room ?? null);
  /** The app is coming in around the room on screen. */
  readonly on = $derived.by(
    () =>
      this.stage < 3 &&
      this.#place.roomPage &&
      this.#place.roomId === this.#room,
  );
}
