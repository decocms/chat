// A listen outlives a hub that goes away for a while. An update of the deco.chat app replaces the hub: setup.sh stops
// every program of the app (the hub too), swaps the bundle and opens the new app, whose runner starts the new hub. That
// takes longer than ensureHub's 5 s, and a listen that called the hub then exited 75 ("The local deco-chat hub did not
// start"): its Claude had to notice and listen again, and one that was asleep or busy did not (Dex, Dec 2026). A
// listen now waits for the hub, trying again, for HUB_GRACE_MS from the first miss; past it, it exits 75 as before
// (a hub that never starts needs a person: `deco-chat hub` says why).

/** How long a listen waits for a hub that is not up. */
export const HUB_GRACE_MS = 5 * 60_000;

/** What a CLI process does when the hub is not up at `now`. `since`: when it first found it missing (0: just now);
 *  `grace`: how long it may wait (0: a one-shot command, it exits at once). "wait": try again later (a transient
 *  error), "exit": exit 75. Also returns the `since` to keep. */
export function hubMissing(
  since: number,
  now: number,
  grace: number,
): { action: "wait" | "exit"; since: number } {
  const first = since || now;
  return { action: grace > 0 && now - first < grace ? "wait" : "exit", since: first };
}
