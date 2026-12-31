// What the personal session draws over /api/me (web/features/state/account.ts) with the state module and the waits
// overlay: at once, in order, and only for the account that is signed in. Written against the Svelte stores that this
// code had, and kept as it was when it moved to cells (web/lib/cell.svelte.ts): only `now` below changed.
import { describe, expect, test } from "bun:test";
import { get } from "svelte/store";
import type { MeResult } from "../shared/schemas";
import { CONFIRM_MS } from "../shared/sendMetrics";
import type { Facts } from "../shared/state/types";
import type { HomeApi } from "../web/features/home/api";
import { HomeFailure } from "../web/features/home/api";
import { createState } from "../web/features/state";
import {
  createPersonalSession,
  ME_GAP_MS,
} from "../web/features/state/account";
import * as intents from "../web/features/state/intents";
import {
  answeredBy,
  createOptimisticWaits,
} from "../web/features/waits/optimistic";
import type { ClientClock } from "../web/lib/client/clock";

/** The value now, as code outside components reads it. */
const now = <T>(source: Parameters<typeof get<T>>[0]) => get(source);

const ROOM = "aaaaaaaaaaaa",
  OTHER = "bbbbbbbbbbbb";
const wait = (ref: string, thread: string, room = ROOM) =>
  ({
    book_id: room,
    book_title: "Sala",
    thread,
    ref,
    text: "?",
    ts: 1,
  }) as unknown as MeResult["waits"][number];
const book = (id: string, title: string) => ({
  id,
  title,
  read_id: 0,
  last_human_id: 5,
  last_agent_id: 0,
  updated_at: id === ROOM ? 20 : 10,
});
const answer = (email = "ana@x.test", more: Partial<MeResult> = {}) =>
  ({
    email,
    name: "Ana",
    books: [book(ROOM, "Produto"), book(OTHER, "Vendas")],
    folders: [],
    waits: [wait("m7", "t1"), wait("ut1", "t1"), wait("m9", "t2")],
    counts: { [ROOM]: { t1: 2, t2: 1 } },
    v: "test",
    ...more,
  }) as unknown as MeResult;

function fakeClock() {
  const timers = new Map<number, { at: number; fn: () => void }>();
  let at = 0,
    next = 0;
  const clock: ClientClock = {
    schedule(fn, ms) {
      timers.set(++next, { at: at + ms, fn });
      return next;
    },
    cancel: (handle) => void timers.delete(handle as number),
  };
  return {
    clock,
    async advance(ms: number) {
      const end = at + ms;
      for (;;) {
        const due = [...timers]
          .filter(([, timer]) => timer.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        at = due[1].at;
        due[1].fn();
        await settle();
      }
      at = end;
    },
  };
}
const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

/** The two owners wired as services.ts wires them. Each /api/me read waits until the test answers it. */
function app(options: { onAnswer?: () => void } = {}) {
  const { clock, advance } = fakeClock(),
    log: string[] = [],
    reads: {
      resolve: (me: MeResult) => void;
      reject: (error: unknown) => void;
    }[] = [];
  const waits = createOptimisticWaits(clock);
  const state = createState({
    clock,
    waits,
    reread: () => personal.invalidate(),
  });
  const api = {
    me: () =>
      new Promise<MeResult>((resolve, reject) =>
        reads.push({ resolve, reject }),
      ),
    agents: async () => ({ grants: [] }),
  } as unknown as HomeApi;
  const personal = createPersonalSession(api, {
    clock,
    waits,
    changes: state.changes,
    facts: state.drawn,
    activity(kind, room, thread) {
      log.push(`${kind} ${thread} red ${red(room, thread)}`);
      const { at, since } = state.activity(room, thread);
      void state.act(
        (kind === "sent" ? intents.sent : intents.arrived)(
          room,
          thread,
          at,
          since,
        ),
      );
    },
    onIdentityChange() {
      const value = now(personal.state);
      log.push(
        `identity ${value.identityRevision} me ${value.me?.email ?? "none"} server ${now(personal.server)?.email ?? "none"} rooms ${now(state.drawn).rooms.size}`,
      );
    },
    onVersion: () => log.push(`version me ${personal.peek()?.email}`),
    onMe(me) {
      log.push(
        `answer me ${personal.peek()?.email === me.email} module ${now(state.server).me === me} loading ${now(personal.state).loading}`,
      );
      options.onAnswer?.();
    },
    onUnauthorized() {
      log.push(`unauthorized error ${now(personal.state).error}`);
      personal.revoke();
    },
  });
  const link = personal.server.subscribe((me) =>
    state.setMe(me, personal.fromCopy()),
  );
  const facts = (): Facts => now(state.drawn);
  /** The red number of a conversation: on the views that read `me`, and on those that read the facts. */
  const red = (room: string, thread: string) => {
    const me = personal.peek()?.counts?.[room]?.[thread] ?? 0,
      drawn = facts().conversations.get(`${room}/${thread}`)?.red ?? 0;
    return me === drawn ? String(me) : `me ${me}, facts ${drawn}`;
  };
  return {
    personal,
    state,
    waits,
    advance,
    log,
    red,
    facts,
    reads: () => reads.length,
    refs: () => personal.peek()?.waits.map((one) => one.ref) ?? null,
    async answer(me: MeResult) {
      reads.at(-1)!.resolve(me);
      await settle();
    },
    async fail(error: unknown) {
      reads.at(-1)!.reject(error);
      await settle();
    },
    stop() {
      link();
      personal.dispose();
      state.dispose();
    },
  };
}
async function opened(options?: Parameters<typeof app>[0]) {
  const one = app(options);
  void one.personal.refresh();
  await one.answer(answer());
  one.log.length = 0;
  return one;
}

describe("at once: every read in the same tick has the change", () => {
  test("a reply hides what it answers, on both readers; a refused one comes back", async () => {
    const { waits, refs, red, stop } = await opened();
    expect(refs()).toEqual(["m7", "ut1", "m9"]);
    const sent = waits.hide(answeredBy(ROOM, "t1", undefined));
    expect(refs()).toEqual(["m9"]);
    expect(red(ROOM, "t1")).toBe("0");
    expect(red(ROOM, "t2")).toBe("1");
    sent.settle("refused");
    expect(refs()).toEqual(["m7", "ut1", "m9"]);
    expect(red(ROOM, "t1")).toBe("2");
    stop();
  });

  test("two changes in one tick draw as two, and settle apart", async () => {
    const { waits, refs, stop } = await opened();
    const one = waits.hide((value) => value.ref === "m7"),
      two = waits.hide((value) => value.ref === "m9");
    expect(refs()).toEqual(["ut1"]);
    one.settle("refused");
    expect(refs()).toEqual(["m7", "ut1"]);
    two.settle("refused");
    expect(refs()).toEqual(["m7", "ut1", "m9"]);
    stop();
  });

  test("an alert: first the row goes up, then its number shows, in the same call", async () => {
    const { personal, log, red, facts, stop } = await opened();
    personal.alerted(OTHER, "t5");
    // `activity` ran before the number was drawn.
    expect(log).toEqual(["arrived t5 red 0"]);
    expect(red(OTHER, "t5")).toBe("1");
    const { conversations, rooms } = facts();
    const other = rooms.get(OTHER)!.updated_at!;
    expect(other).toBeGreaterThan(rooms.get(ROOM)!.updated_at!);
    expect(conversations.has(`${OTHER}/t5`)).toBe(true);
    stop();
  });

  test("a read of the state module changes the personal session's waits and numbers", async () => {
    const { state, personal, refs, red, stop } = await opened();
    const read = state.hold(intents.readRoom(ROOM));
    expect(red(ROOM, "t1")).toBe("0");
    expect(personal.peek()?.counts?.[ROOM]?.t1).toBeUndefined();
    expect(refs()).toEqual([]);
    read.settle("refused");
    expect(red(ROOM, "t1")).toBe("2");
    expect(refs()).toEqual(["m7", "ut1", "m9"]);
    stop();
  });

  test("a rename is in the rooms at once, and the room that did not change keeps its object", async () => {
    const { state, personal, stop } = await opened();
    const before = personal.peek()!.books;
    const done = state.hold(intents.rename(ROOM, "Novo"));
    expect(personal.peek()!.books.map((one) => one.title)).toEqual([
      "Novo",
      "Vendas",
    ]);
    expect(personal.peek()!.books[1]).toBe(before[1]!);
    done.settle("refused");
    expect(personal.peek()!.books[0]!.title).toBe("Produto");
    stop();
  });

  test("reading twice with no change gives the same objects", async () => {
    const { personal, state, stop } = await opened();
    expect(personal.peek()).toBe(personal.peek());
    expect(now(state.drawn)).toBe(now(state.drawn));
    stop();
  });

  test("a saved preference shows until the next answer, over a change of the overlay", async () => {
    const { personal, waits, answer: answered, advance, stop } = await opened();
    personal.savedNotificationLevel("verbose");
    expect(personal.peek()?.notification_level).toBe("verbose");
    waits.hide((value) => value.ref === "m7");
    expect(personal.peek()?.notification_level).toBe("verbose");
    await advance(ME_GAP_MS + 600);
    await answered(answer("ana@x.test", { notification_level: "activity" }));
    expect(personal.peek()?.notification_level).toBe("activity");
    stop();
  });
});

describe("in order: an answer", () => {
  test("the module, the session and the overlay have it before anyone is told", async () => {
    const { personal, answer: answered, log, stop } = app();
    void personal.refresh();
    expect(now(personal.state).loading).toBe(true);
    await answered(answer());
    expect(log).toEqual([
      "version me ana@x.test",
      "answer me true module true loading false",
    ]);
    stop();
  });

  test("a read that began before the reply was answered keeps it hidden; the next one shows the server's", async () => {
    const { personal, waits, refs, answer: answered, stop } = await opened();
    void personal.refresh();
    const sent = waits.hide((value) => value.ref === "m7");
    sent.settle("ok");
    await answered(answer());
    expect(refs()).toEqual(["ut1", "m9"]);
    void personal.refresh();
    await answered(answer());
    expect(refs()).toEqual(["m7", "ut1", "m9"]);
    stop();
  });

  test("a poke during a read makes the answer stale: it is not drawn, and one more read follows", async () => {
    const { personal, reads, answer: answered, advance, stop } = await opened();
    await advance(ME_GAP_MS);
    void personal.refresh();
    const count = reads();
    personal.observe({ kind: "account" });
    await answered(answer("ana@x.test", { name: "Old" }));
    expect(personal.peek()?.name).toBe("Ana");
    await advance(ME_GAP_MS);
    expect(reads()).toBe(count + 1);
    stop();
  });

  test("the alert's number stays through an answer from before the poke, and the poke's answer replaces it", async () => {
    const { personal, red, answer: answered, advance, stop } = await opened();
    await advance(ME_GAP_MS);
    personal.alerted(OTHER, "t5");
    void personal.refresh();
    await answered(answer());
    expect(red(OTHER, "t5")).toBe("1");
    personal.observe({ kind: "account" });
    await advance(ME_GAP_MS);
    await answered(answer());
    expect(red(OTHER, "t5")).toBe("0");
    stop();
  });
});

describe("re-entrancy: a change made while another one is told", () => {
  test("a hide inside the answer is drawn when the answer's call ends", async () => {
    let hide = () => {};
    const one = app({ onAnswer: () => hide() });
    let seen: string[] | null = null;
    hide = () => {
      one.waits.hide((value) => value.ref === "m9");
      seen = one.refs();
    };
    void one.personal.refresh();
    await one.answer(answer());
    expect(seen as string[] | null).toEqual(["m7", "ut1"]);
    expect(one.refs()).toEqual(["m7", "ut1"]);
    one.stop();
  });

  test("an alert inside the answer: its number and its row are drawn", async () => {
    const one = app({ onAnswer: () => one.personal.alerted(OTHER, "t5") });
    void one.personal.refresh();
    await one.answer(answer());
    expect(one.red(OTHER, "t5")).toBe("1");
    one.stop();
  });

  test("sign-out inside a refused read: the data is gone, and the session stays closed", async () => {
    const one = await opened();
    void one.personal.refresh();
    await one.fail(new HomeFailure("unauthorized", 401));
    expect(one.log).toEqual([
      "unauthorized error signed_out",
      "identity 1 me none server none rooms 0",
    ]);
    expect(one.personal.peek()).toBeNull();
    const reads = one.reads();
    await one.personal.refresh();
    one.personal.alerted(ROOM, "t1");
    one.personal.start();
    expect(one.reads()).toBe(reads);
    expect(one.personal.peek()).toBeNull();
    one.stop();
  });
});

describe("another account", () => {
  test("everything of the first one is gone before anyone is told", async () => {
    const one = await opened();
    one.waits.hide((value) => value.ref === "m7");
    one.personal.alerted(OTHER, "t5");
    one.personal.presence({
      all: true,
      people: [{ email: "bia@x.test", online: true }],
    } as never);
    one.personal.editCreate("rascunho");
    void one.state.hold(intents.rename(ROOM, "Novo"));
    one.log.length = 0;
    expect(one.personal.acceptIdentity("bia@x.test")).toBe(true);
    expect(one.log).toEqual(["identity 1 me none server none rooms 0"]);
    const value = now(one.personal.state);
    expect(value.me).toBeNull();
    expect(value.online).toEqual({});
    expect(now(one.personal.draft).create).toBe("");
    expect(one.facts().conversations.size).toBe(0);
    // The new account's answer has nothing of the old account's changes.
    await one.answer(answer("bia@x.test"));
    expect(one.refs()).toEqual(["m7", "ut1", "m9"]);
    expect(one.red(OTHER, "t5")).toBe("0");
    expect(one.personal.peek()?.books[0]?.title).toBe("Produto");
    one.stop();
  });

  test("a read of the first one that answers late is not drawn", async () => {
    const one = await opened();
    await one.advance(ME_GAP_MS);
    let late: (me: MeResult) => void = () => {};
    one.personal.api.me = () => new Promise((resolve) => (late = resolve));
    void one.personal.refresh();
    const old = late;
    one.personal.acceptIdentity("bia@x.test");
    old(answer());
    await settle();
    expect(one.personal.peek()).toBeNull();
    late(answer("bia@x.test"));
    await settle();
    expect(one.personal.peek()?.email).toBe("bia@x.test");
    one.stop();
  });

  test("an answer for another person changes the account first, then draws", async () => {
    const one = await opened();
    void one.personal.refresh();
    await one.answer(answer("bia@x.test"));
    expect(one.log).toEqual([
      "identity 1 me none server none rooms 0",
      "version me bia@x.test",
      "answer me true module true loading false",
    ]);
    expect(now(one.state.server).account).toBe("bia@x.test");
    one.stop();
  });

  test("the same account again changes nothing", async () => {
    const one = await opened();
    const me = one.personal.peek();
    expect(one.personal.acceptIdentity("ana@x.test")).toBe(false);
    expect(one.log).toEqual([]);
    expect(one.personal.peek()).toBe(me);
    one.stop();
  });
});

describe("the end", () => {
  test("disposed: a late answer, a poke and an alert do nothing", async () => {
    const one = await opened();
    void one.personal.refresh();
    const reads = one.reads();
    one.stop();
    await one.answer(answer("ana@x.test", { name: "Late" }));
    one.personal.observe({ kind: "account" });
    one.personal.alerted(OTHER, "t5");
    await one.advance(CONFIRM_MS * 2);
    expect(one.personal.peek()?.name).toBe("Ana");
    expect(one.reads()).toBe(reads);
    expect(one.log).toEqual([]);
  });
});

describe("offline", () => {
  test("a read that fails keeps what is drawn, and the overlay goes on over it", async () => {
    const one = await opened();
    void one.personal.refresh();
    await one.fail(new Error("offline"));
    expect(now(one.personal.state).error).not.toBe("");
    expect(one.refs()).toEqual(["m7", "ut1", "m9"]);
    const sent = one.waits.hide((value) => value.ref === "m7");
    expect(one.refs()).toEqual(["ut1", "m9"]);
    // Never sent: it comes back at once.
    sent.settle("refused");
    expect(one.refs()).toEqual(["m7", "ut1", "m9"]);
    one.stop();
  });

  test("an answer that was lost stays drawn until the backstop", async () => {
    const one = await opened();
    one.waits.hide((value) => value.ref === "m7").settle("lost");
    await one.advance(CONFIRM_MS - 1);
    expect(one.refs()).toEqual(["ut1", "m9"]);
    await one.advance(1);
    expect(one.refs()).toEqual(["m7", "ut1", "m9"]);
    one.stop();
  });

  test("the saved copy draws before the first answer, and never over one", async () => {
    const one = app();
    expect(one.personal.seed(answer("ana@x.test", { name: "Saved" }))).toBe(
      true,
    );
    expect(now(one.personal.state).fromCopy).toBe(true);
    expect(now(one.state.server).me?.name).toBe("Saved");
    expect(one.red(ROOM, "t1")).toBe("2");
    // A change of the overlay before the answer is drawn over the copy.
    one.waits.hide((value) => value.ref === "m7");
    expect(one.refs()).toEqual(["ut1", "m9"]);
    void one.personal.refresh();
    await one.answer(answer());
    expect(now(one.personal.state).fromCopy).toBe(false);
    expect(one.personal.peek()?.name).toBe("Ana");
    expect(one.personal.seed(answer("ana@x.test", { name: "Saved" }))).toBe(
      false,
    );
    one.stop();
  });
});
