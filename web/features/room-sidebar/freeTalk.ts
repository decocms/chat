import { readable } from "svelte/store";
import type { Epic } from "../../../shared/room";

/** A clock that ticks each 15 s, so a "Discussão livre" pill leaves when its window ends with no push from the room. */
export const freeTalkClock = readable(Date.now(), (set) => {
  const timer = setInterval(() => set(Date.now()), 15_000);
  return () => clearInterval(timer);
});

/** The end of the thread's "Discussão livre" (shared/freeTalk.ts), or null when it is off or over. */
export function freeTalkUntil(
  epic: Pick<Epic, "free_until">,
  now = Date.now(),
): number | null {
  return epic.free_until && epic.free_until > now ? epic.free_until : null;
}
