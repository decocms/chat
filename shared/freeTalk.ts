/** "Discussão livre" (Gui, deco.chat msg 4851): a person lets the agents of one thread talk with no pause for a few
 *  minutes. While it is on, the pause after 6 agent posts in a row (src/book.ts agentStreak) and the router's loop
 *  limit (src/router-rule.ts AGENT_RUN) do not apply in that thread. Only a person turns it on: from the app, or
 *  through their own agent right after they asked for it (update_thread free_minutes).
 *  The cap: at most FREE_TALK_BUDGET agent posts in the thread per window. After that the usual pause is back, so
 *  the worst case of one window is FREE_TALK_BUDGET agent posts in at most 60 minutes, then a stop until a person
 *  writes. */
export const FREE_TALK_MINUTES = [15, 30, 60] as const;
export const FREE_TALK_BUDGET = 60;
/** Stored in the room's meta under `free:<thread>`. */
export type FreeTalk = { from: number; until: number; by: string };

/** The window is on: not over, and its budget has posts left. */
export function freeTalkOn(
  free: FreeTalk | null | undefined,
  now: number,
  agentPosts: number,
): boolean {
  return !!free && now < free.until && agentPosts < FREE_TALK_BUDGET;
}
