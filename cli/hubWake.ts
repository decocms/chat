/**
 * The hub's wake bookkeeping (cli/deco-chat.ts hub): which local listeners a poke wakes. Each poke bumps one counter
 * (gen); a listener asks with the gen it saw last and is answered as soon as something for it is newer.
 *
 * Targeted wakes (docs/architecture.md): a new message's {t:"me"} poke may name the agents it is for (`to`, `a_…`
 * ids, src/book.ts pokeMessage). A listener that said which agent it is (`self`, from wait_for_messages' agent_id)
 * wakes only for its own agent's pokes and the room's untargeted ones. A listener that did not (an older CLI, or one
 * listening to all rooms) wakes for every poke of its room, as before. `book` "agents" is the herdr runner's channel.
 */
export type Waiter = { book: string; self?: string; done: () => void };

/** How long a held message waits for its wake set ({t:"wake"}) before every listener of the room wakes. */
export const HOLD_MS = 12_000;

/** schedule: the timer for a held message (tests pass their own). */
export function hubWake(
  schedule: (fn: () => void, ms: number) => { cancel(): void } = (fn, ms) => {
    const t = setTimeout(fn, ms);
    t.unref?.();
    return { cancel: () => clearTimeout(t) };
  },
) {
  let gen = 0,
    allGen = 0,
    agentsGen = 0;
  // books: each room's last poke of any kind; open: its last poke for all its listeners; hits: each agent's last
  // poke for it.
  const books = new Map<string, number>(),
    open = new Map<string, number>(),
    hits = new Map<string, number>();
  const waiters = new Set<Waiter>();
  // Held messages ({t:"me", hold}) waiting for their wake set: "<book>:<message id>" → the deadline's timer.
  const held = new Map<string, { cancel(): void }>();
  const wakeIf = (hit: (w: Waiter) => boolean) => {
    for (const w of [...waiters])
      if (hit(w)) {
        waiters.delete(w);
        w.done();
      }
  };
  const api = {
    waiters,
    get gen() {
      return gen;
    },
    get agentsGen() {
      return agentsGen;
    },
    /** The newest gen that concerns this listener. */
    seen(book: string, self?: string) {
      if (book === "agents") return agentsGen;
      if (book === "*") return gen;
      if (self)
        return Math.max(open.get(book) ?? 0, hits.get(self) ?? 0, allGen);
      return Math.max(books.get(book) ?? 0, allGen);
    },
    bumpAgents() {
      agentsGen = ++gen;
      wakeIf((w) => w.book === "agents");
    },
    /** A new message whose wake set the router still decides (src/book.ts pokeMessage): the listeners that did not say
     *  their agent (and all-rooms ones) wake now, as do the agents in `now` (the @mentioned); the others wait for
     *  release() with the set, or HOLD_MS, then all of them wake. */
    hold(book: string, id: number, now: readonly string[]) {
      gen++;
      books.set(book, gen);
      for (const a of now) hits.set(a, gen);
      wakeIf(
        (w) =>
          w.book !== "agents" &&
          (w.book === "*" ||
            (w.book === book && (!w.self || now.includes(w.self)))),
      );
      const key = `${book}:${id}`;
      held.get(key)?.cancel();
      held.set(
        key,
        schedule(() => {
          held.delete(key);
          api.bump(book);
        }, HOLD_MS),
      );
    },
    /** The wake set of a held message ({t:"wake"}): those agents wake; no `to` = all. A set that comes after the
     *  deadline (everyone already woke) or for a message this hub never held is dropped. */
    release(book: string, id: number, to?: readonly string[]) {
      const key = `${book}:${id}`;
      const h = held.get(key);
      if (!h) return;
      h.cancel();
      held.delete(key);
      api.bump(book, to);
    },
    /** No book: everything (the socket reconnected). to: only these agents' listeners of the room. */
    bump(book?: string, to?: readonly string[]) {
      gen++;
      if (!book) allGen = gen;
      else {
        books.set(book, gen);
        if (to) for (const id of to) hits.set(id, gen);
        else open.set(book, gen);
      }
      wakeIf(
        (w) =>
          w.book !== "agents" &&
          (!book ||
            w.book === "*" ||
            (w.book === book && (!to || !w.self || to.includes(w.self)))),
      );
    },
  };
  return api;
}
