/** The recordings that only this page has: one you are making, or one that waits in a composer. While there is one, the
 *  browser asks before it closes or reloads the page. */
const kept = new Set<unknown>();
const ask = (event: BeforeUnloadEvent) => event.preventDefault();
export function holdPage(owner: unknown, hold: boolean) {
  if (typeof window === "undefined") return;
  if (hold) kept.add(owner);
  else kept.delete(owner);
  if (kept.size) window.addEventListener("beforeunload", ask);
  else window.removeEventListener("beforeunload", ask);
}
