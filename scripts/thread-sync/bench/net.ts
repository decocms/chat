// Virtual time and a simulated network. One shared downlink: the answers that are on their way at the same time
// share its bytes. Loss, stalls, jitter and outages depend on the seed, the time and the request, never on the model
// that asks: both models live under the same weather.
import { luck, createRng } from "../sim/rng";

export function createClock() {
  // A binary heap by time, then by order of arrival.
  const heap: { at: number; n: number; fn: () => void }[] = [];
  let now = 0,
    n = 0;
  const less = (a: number, b: number) =>
    heap[a]!.at < heap[b]!.at ||
    (heap[a]!.at === heap[b]!.at && heap[a]!.n < heap[b]!.n);
  const swap = (a: number, b: number) => {
    [heap[a], heap[b]] = [heap[b]!, heap[a]!];
  };
  function pop() {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length && last) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1,
          r = l + 1;
        let m = i;
        if (l < heap.length && less(l, m)) m = l;
        if (r < heap.length && less(r, m)) m = r;
        if (m === i) break;
        swap(i, m);
        i = m;
      }
    }
    return top;
  }
  return {
    now: () => now,
    after(ms: number, fn: () => void) {
      heap.push({ at: now + Math.max(0, ms), n: n++, fn });
      for (let i = heap.length - 1; i > 0;) {
        const up = (i - 1) >> 1;
        if (!less(i, up)) break;
        swap(i, up);
        i = up;
      }
    },
    runUntil(end: number) {
      while (heap.length && heap[0]!.at <= end) {
        const next = pop()!;
        now = next.at;
        next.fn();
      }
      now = Math.max(now, end);
    },
  };
}
export type Clock = ReturnType<typeof createClock>;

export type Weather = {
  name: "fast" | "slow" | "unstable";
  rttMs: number;
  /** Bytes in a second. */
  down: number;
  /** Sigma of the log-normal jitter on each request's round trip. */
  jitter: number;
  /** The request fails (the connection is reset). */
  fail: number;
  /** The answer stops for 3 to 8 s before its first byte. */
  stall: number;
  /** Mean time between outages, and their length. In an outage no byte moves. */
  outage: { everyMs: number; fromMs: number; toMs: number } | null;
};
export const WEATHERS: Record<Weather["name"], Weather> = {
  fast: {
    name: "fast",
    rttMs: 20,
    down: 12_500_000,
    jitter: 0,
    fail: 0,
    stall: 0,
    outage: null,
  },
  slow: {
    name: "slow",
    rttMs: 400,
    down: 200_000,
    jitter: 0,
    fail: 0,
    stall: 0,
    outage: null,
  },
  unstable: {
    name: "unstable",
    rttMs: 150,
    down: 200_000,
    jitter: 0.5,
    fail: 0.05,
    stall: 0.05,
    outage: { everyMs: 30_000, fromMs: 1000, toMs: 4000 },
  },
};
const SERVER_MS = 10;

export type Flow = {
  what: string;
  startedAt: number;
  bytes: number;
  moved: number;
  /** Time lost to a stall, an outage, and the bytes of other requests. */
  lost: { stall: number; outage: number; shared: number };
  abort(): void;
};
export function createNet(clock: Clock, weather: Weather, seed: number) {
  const active = new Set<Flow & { left: number; done: () => void }>();
  let last = 0,
    tick = 0,
    down = false,
    requests = 0,
    bytes = 0;
  const outages: [number, number][] = [];
  function outageAt(until: number) {
    if (!weather.outage) return;
    const rng = createRng(seed ^ 0x5eed);
    let at = 0;
    while (at < until) {
      at += rng.exponential(weather.outage.everyMs);
      const length =
        weather.outage.fromMs +
        rng.next() * (weather.outage.toMs - weather.outage.fromMs);
      outages.push([at, at + length]);
      const [from, to] = [at, at + length];
      clock.after(from - clock.now(), () => (move(), (down = true), plan()));
      clock.after(to - clock.now(), () => (move(), (down = false), plan()));
      at += length;
    }
  }
  const outageEnd = (at: number) => {
    const found = outages.find(([from, to]) => at >= from && at < to);
    return found ? found[1] : at;
  };
  /** The bytes that moved since the last change. */
  function move() {
    const now = clock.now(),
      ms = now - last;
    last = now;
    if (!ms || !active.size) return;
    const share = down ? 0 : (weather.down * ms) / 1000 / active.size;
    for (const flow of active) {
      const got = Math.min(flow.left, share);
      flow.left -= got;
      flow.moved += got;
      bytes += got;
      if (down) flow.lost.outage += ms;
      else flow.lost.shared += ms * (1 - 1 / active.size);
    }
  }
  function plan() {
    const mine = ++tick;
    if (!active.size || down) return;
    const least = Math.min(...[...active].map((f) => f.left));
    clock.after((least * active.size * 1000) / weather.down, () => {
      if (mine !== tick) return;
      move();
      for (const flow of [...active])
        if (flow.left < 0.5) {
          active.delete(flow);
          flow.done();
        }
      plan();
    });
  }
  return {
    outageAt,
    outageEnd,
    totals: () => ({ requests, bytes }),
    /** serve runs when the request reaches the server, and says how many bytes come back. */
    request<T>(
      what: string,
      serve: () => { bytes: number; answer: T },
      done: (answer: T | null, flow: Flow) => void,
    ): Flow {
      requests++;
      const at = clock.now();
      const bucket = Math.floor(at / 1000);
      const jitter = Math.exp(
        weather.jitter * (luck(seed, "jitter", bucket) * 2 - 1) * 2,
      );
      const rtt = weather.rttMs * jitter;
      const fate = luck(seed, "fate", bucket, what);
      let aborted = false;
      const flow = {
        what,
        startedAt: at,
        bytes: 0,
        moved: 0,
        left: 0,
        lost: { stall: 0, outage: 0, shared: 0 },
        done: () => {},
        abort() {
          if (aborted) return;
          aborted = true;
          move();
          active.delete(flow);
          plan();
        },
      };
      const leaves = outageEnd(at);
      flow.lost.outage += leaves - at;
      const arrive = leaves - at + rtt / 2;
      if (fate < weather.fail) {
        clock.after(arrive + rtt, () => {
          if (!aborted) done(null, flow);
        });
        return flow;
      }
      clock.after(arrive, () => {
        if (aborted) return;
        const { bytes: size, answer } = serve();
        flow.bytes = flow.left = size;
        const stall =
          fate < weather.fail + weather.stall
            ? 3000 + luck(seed, "stall", bucket, what) * 5000
            : 0;
        flow.lost.stall = stall;
        clock.after(SERVER_MS + rtt / 2 + stall, () => {
          if (aborted) return;
          move();
          flow.done = () => {
            if (!aborted) done(answer, flow);
          };
          active.add(flow);
          plan();
        });
      });
      return flow;
    },
  };
}
export type Net = ReturnType<typeof createNet>;
/** Reading or writing the saved copy: a transaction and the copy of its bytes. The same for both models. An
 *  assumption, not a measure: it has to be measured in a browser. */
export const storeMs = (bytes: number) => 2 + bytes / 100_000;
