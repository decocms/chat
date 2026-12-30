// GET /api/me misses that come while another request already reads D1 for the same cache generation (src/person.ts
// "gen") wait for its answer instead of reading D1 again. A poke reaches all of a person's tabs and devices at once,
// and each one refetches /api/me: before this, each of them was a full read (incident of 2026-12-21: D1 overloaded).
// The answer a waiter gets was read after its own generation began, so it is as fresh as its own read would be.

/** An answer as the Person DO keeps it: the JSON and the language it was made for (ME_CACHE_LANGUAGE). */
export type MeAnswer = { body: string; lang: string | null };

type Flight = { at: number; waiters: ((answer: MeAnswer | null) => void)[] };

/** One per Person DO, in memory (an evicted object starts over: its next miss reads D1). */
export class MeFlights {
  private flights = new Map<number, Flight>();
  /** ttl: the longest a miss waits for another's answer (a failed read never lands); after it, it reads D1 itself. */
  constructor(private readonly ttl: number) {}

  /** A miss at `gen`. null: no read is in flight for it, so this one reads D1 (and the next misses wait for it).
   *  Else the answer to wait for: null when the read did not land in time. */
  join(gen: number, now: number): Promise<MeAnswer | null> | null {
    for (const [g, f] of this.flights)
      if (now - f.at >= this.ttl) this.settle(g, null);
    const flight = this.flights.get(gen);
    if (!flight) {
      this.flights.set(gen, { at: now, waiters: [] });
      return null;
    }
    return new Promise((resolve) => {
      flight.waiters.push(resolve);
      setTimeout(() => resolve(null), Math.max(0, flight.at + this.ttl - now));
    });
  }

  /** The reader's answer for `gen` (its PUT): every miss that waits on it gets it. */
  land(gen: number, answer: MeAnswer) {
    this.settle(gen, answer);
  }

  private settle(gen: number, answer: MeAnswer | null) {
    const flight = this.flights.get(gen);
    if (!flight) return;
    this.flights.delete(gen);
    for (const resolve of flight.waiters) resolve(answer);
  }
}
