// The account, the person's session and what others write meanwhile. Synthetic, from a seed, the same for each model.
import { roomOf, type Key } from "../core/types";
import { createRng, type Rng } from "../sim/rng";
import {
  createServer,
  type Change,
  type Msg,
  type ServerOptions,
} from "../sim/server";

export const ME = "ana";
const OTHERS = ["bia@example.test", "caio@example.test", "agent@example.test"];
const WORDS =
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor ".repeat(
    60,
  );
const textOf = (rng: Rng) =>
  WORDS.slice(0, Math.max(2, Math.min(4000, Math.round(rng.around(180, 1.1)))));
/** A message on the wire: the fields of shared/room.ts MessageSchema around the text, not compressed. */
export const messageBytes = (m: Msg) =>
  250 + m.text.length + (m.reactions ? 40 : 0);
export const sizeOf = (messages: readonly Msg[]) =>
  messages.reduce((n, m) => n + messageBytes(m), 0);
/** A thread in a list: title, status, times, people, the last line. */
export const ROW_BYTES = 350;

export type Account = {
  /** From the least to the most recent. */
  threads: {
    key: Key;
    messages: Omit<Msg, "id">[];
    unread: boolean;
    waiting: boolean;
    done: boolean;
  }[];
};
/** One room with a tenth of the threads (500 of 5,000), the rest in rooms of 45 (9 in a small account). */
export function createAccount(count: number, seed: number): Account {
  const rng = createRng(seed);
  const small = count < 500 ? 9 : 45;
  const rooms: string[] = [];
  for (let i = 0; i < count / 10; i++) rooms.push("r0");
  for (let i = rooms.length; i < count; i++)
    rooms.push(`r${1 + Math.floor((i - count / 10) / small)}`);
  const seen = new Map<string, number>();
  const keys = rooms.map((room) => {
    const n = seen.get(room) ?? 0;
    seen.set(room, n + 1);
    return `${room}/${n ? `t${n}` : "main"}`;
  });
  for (let i = keys.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [keys[i], keys[j]] = [keys[j]!, keys[i]!];
  }
  return {
    threads: keys.map((key, i) => {
      const recent = (count - i) / count;
      const n = Math.max(1, Math.min(300, Math.round(rng.around(14, 1))));
      return {
        key,
        messages: Array.from({ length: n }, () => ({
          ts: i + 1,
          author: rng.pick(OTHERS),
          text: textOf(rng),
        })),
        unread: recent < 0.2 && rng.chance(0.4),
        waiting: recent < 0.2 && rng.chance(0.1),
        done: !key.endsWith("/main") && rng.chance(0.3),
      };
    }),
  };
}
export function serverFor(
  account: Account,
  options: Partial<ServerOptions> = {},
) {
  const server = createServer({ people: [ME], ...options });
  for (const room of new Set(account.threads.map((t) => roomOf(t.key))))
    server.allow(room, ME);
  for (const t of account.threads) {
    const slash = t.key.indexOf("/");
    server.makeThread(t.key.slice(0, slash), t.key.slice(slash + 1));
    server.seed(t.key, t.messages, { unread: t.unread, waiting: t.waiting });
  }
  return server;
}

export type Event =
  | { at: number; t: "open"; key: Key }
  | {
      at: number;
      t: "change";
      change: Change | { t: "touch"; key: Key; roll: number; text: string };
    };
/** What the person opens: half of the time something that waits for them, a third something recent, else any thread.
 *  Others write in recent threads. */
export function createSession(
  account: Account,
  opens: number,
  seed: number,
  /** The median time in a thread, in ms. */
  pace = 6000,
  /** Open what is new from the top of the list to the bottom: the order in which the background reads too. */
  walk = false,
) {
  const rng = createRng(seed ^ 0xace);
  const recent = [...account.threads].reverse();
  const news = recent.filter((t) => t.unread || t.waiting);
  const near = (from: readonly { key: Key }[], mean: number) =>
    from[Math.min(from.length - 1, Math.floor(rng.exponential(mean)))]!.key;
  const events: Event[] = [];
  let at = 1500,
    key = "";
  for (let i = 0; i < opens; i++) {
    const roll = rng.next();
    let next = key;
    while (next === key)
      next =
        roll < 0.5 && news.length > 1
          ? near(news, 12)
          : roll < 0.85
            ? near(recent, 25)
            : rng.pick(recent).key;
    if (walk) next = news[i % news.length]!.key;
    key = next;
    events.push({ at, t: "open", key });
    at += Math.min(60_000, Math.max(400, rng.around(pace, 0.8)));
  }
  const end = at;
  for (let t = rng.exponential(5000); t < end; t += rng.exponential(5000))
    events.push({ at: t, t: "change", change: touch(near(recent, 40), rng) });
  return { events: events.sort((a, b) => a.at - b.at), end };
}
/** One click at the moment that the page starts, on one of the newest 40 threads. */
export function createStart(account: Account, seed: number) {
  const recent = [...account.threads].reverse();
  const key = createRng(seed ^ 0xace).pick(recent.slice(0, 40)).key;
  return { events: [{ at: 0, t: "open" as const, key }], end: 30_000 };
}
const touch = (key: Key, rng: Rng) => ({
  t: "touch" as const,
  key,
  roll: rng.next(),
  text: textOf(rng),
});
/** What others wrote while the app was closed. */
export function createAbsence(account: Account, changes: number, seed: number) {
  const rng = createRng(seed ^ 0xfade);
  const recent = [...account.threads].reverse();
  return Array.from({ length: changes }, () => {
    const at = Math.floor(rng.exponential(account.threads.length * 0.15));
    return touch(recent[Math.min(recent.length - 1, at)]!.key, rng);
  });
}
/** 85% new messages, the rest edits, reactions and a few deletes of a recent message. */
export function toChange(
  server: ReturnType<typeof serverFor>,
  event: Extract<Event, { t: "change" }>["change"],
): Change {
  if (event.t !== "touch") return event;
  const { key, roll, text } = event;
  const last = server.messages(key, ME).slice(-10);
  const target = last[Math.floor(roll * 1e6) % Math.max(1, last.length)];
  if (roll < 0.85 || !target)
    return {
      t: "post",
      key,
      author: OTHERS[Math.floor(roll * 1e4) % 3]!,
      text,
    };
  if (roll < 0.92) return { t: "edit", key, id: target.id, text };
  if (roll < 0.98) return { t: "react", key, id: target.id, by: OTHERS[0]! };
  return { t: "delete", key, id: target.id };
}
