import { untrack } from "svelte";
import type { PersonalSession } from "./personal";

const AGENTS_MS = 15_000;
/** The home reads your account when it opens and when it is back on screen, and looks for your first agent. */
export function keepAccountFresh(
  personal: () => PersonalSession,
  away: () => boolean,
) {
  const start = () => {
    void personal().refresh();
    let timer: ReturnType<typeof setTimeout>;
    const poll = () => {
      // Not while a phone keeps this list under another page: a person with no agent would ask in every room.
      if (!away() && !personal().state.current.agents?.agents.length)
        void personal().refreshAgents();
      timer = setTimeout(poll, AGENTS_MS);
    };
    poll();
    return () => clearTimeout(timer);
  };
  $effect(() => untrack(start));
  // Back on screen: your account again, as when the page is built.
  let left = false;
  const comeBack = () => void personal().refresh();
  $effect(() => {
    if (away()) left = true;
    else if (left) {
      left = false;
      untrack(comeBack);
    }
  });
}
