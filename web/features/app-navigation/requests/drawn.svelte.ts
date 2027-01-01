import { firstOnes, type Waiting } from "./entries";

/** What is drawn of what waits: the first ones until you ask for all, and the last ones while the section leaves. */
export function createDrawnRequests(
  waiting: () => Waiting,
  limit: () => number,
) {
  let all = $state.raw(false);
  // The last ones stay drawn while the section leaves (Notice).
  let kept = $state.raw<Waiting>({ invites: [], requests: [], company: [] });
  const now = $derived(waiting());
  const count = $derived(
    now.invites.length + now.requests.length + now.company.length,
  );
  $effect.pre(() => {
    if (count) kept = now;
  });
  const shown = $derived(
    firstOnes(count ? now : kept, all ? Infinity : limit()),
  );
  return {
    /** How many wait. */
    get count() {
      return count;
    },
    get shown() {
      return shown;
    },
    /** How many invites and requests "Ver todos" brings. */
    get hidden() {
      return (
        now.invites.length +
        now.requests.length -
        shown.invites.length -
        shown.requests.length
      );
    },
    showAll() {
      all = true;
    },
  };
}
