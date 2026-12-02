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

export function hubWake() {
  let gen = 0,
    allGen = 0,
    agentsGen = 0;
  // books: each room's last poke of any kind; open: its last poke for all its listeners; hits: each agent's last
  // poke for it.
  const books = new Map<string, number>(),
    open = new Map<string, number>(),
    hits = new Map<string, number>();
  const waiters = new Set<Waiter>();
  const wakeIf = (hit: (w: Waiter) => boolean) => {
    for (const w of [...waiters])
      if (hit(w)) {
        waiters.delete(w);
        w.done();
      }
  };
  return {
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
      if (self) return Math.max(open.get(book) ?? 0, hits.get(self) ?? 0, allGen);
      return Math.max(books.get(book) ?? 0, allGen);
    },
    bumpAgents() {
      agentsGen = ++gen;
      wakeIf((w) => w.book === "agents");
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
      wakeIf((w) => w.book !== "agents" && (!book || w.book === "*" || (w.book === book && (!to || !w.self || to.includes(w.self)))));
    },
  };
}
