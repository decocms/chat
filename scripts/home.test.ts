// Pure owners/protocol fixtures. These assertions do not represent Worker or browser acceptance.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { tabTitle } from "../web/features/notifications/title";
import { avatarKey, avatarUrl, botAvatarUrl } from "../shared/avatar";
import { dmPeer, roomAvatarVersion } from "../web/features/room-scope/model";
import type { Room } from "../shared/room";
type PersonalSocketFixture = {
  readyState: WebSocket["readyState"];
  onopen: WebSocket["onopen"];
  onmessage: WebSocket["onmessage"];
  onclose: WebSocket["onclose"];
  close(): void;
};
import { createHomeApi } from "../web/features/home/api";
import {
  byImportance,
  fanClasses,
  fanSize,
  fanSlot,
  inFan,
} from "../web/features/home/deskHand";
import {
  ACTIVITY_MS,
  createPersonalSession,
} from "../web/features/home/personal";
import { isGroupBook } from "../web/features/room-scope/groupBook";
import {
  createNewRoomSession,
  createArchivedSession,
} from "../web/features/home/session";
import { createRoomsSession } from "../web/features/rooms/session";
import {
  createSearchSession,
  linkTarget,
} from "../web/features/app-navigation/search";
import {
  createApplicationRouter,
  applicationRoute,
  keepListFlag,
  listPage,
  roomTransition,
} from "../web/features/app-navigation/router";
import {
  plainWaitText,
  waitKind,
  orderedRooms,
  recentRooms,
  unread,
  waitTarget,
  targetHref,
  roomMatches,
  waitGroups,
  dmEntries,
  groupEntries,
  isConversationRoom,
  isGroupRoom,
  markGroup,
  roomsOnly,
  unreadDms,
  titleOwnDm,
  personName,
  personVersion,
  roomLabel,
  roomStatus,
} from "../web/features/home/model";
import {
  contacts,
  matchContacts,
} from "../web/features/app-navigation/contacts";
import {
  deferred,
  homeApi,
  manualClock,
  me,
  room,
  settle,
} from "./home-fixtures";
import {
  answeredBy,
  createOptimisticWaits,
} from "../web/features/waits/optimistic";
import { CONFIRM_MS } from "../shared/sendMetrics";

test("desktop placement and mobile recency remain distinct and unread respects seen highwater", () => {
  const rooms = [
    room("aaaaaa", { position: 2, opened_at: 90 }),
    room("bbbbbb", { position: 0, opened_at: 10 }),
    room("cccccc", { created_at: 1, opened_at: 100 }),
  ];
  expect(orderedRooms(rooms).map((r) => r.id)).toEqual([
    "bbbbbb",
    "aaaaaa",
    "cccccc",
  ]);
  expect(recentRooms(rooms).map((r) => r.id)).toEqual([
    "cccccc",
    "aaaaaa",
    "bbbbbb",
  ]);
  expect(rooms[0]?.id).toBe("aaaaaa");
  expect(unread(room("aaaaaa", { last_human_id: 5, last_agent_id: 9 }))).toBe(
    "human",
  );
  expect(
    unread(room("aaaaaa", { last_human_id: 5, last_agent_id: 9 }), 5),
  ).toBe("agent");
  expect(
    unread(room("aaaaaa", { last_human_id: 5, last_agent_id: 9 }), 9),
  ).toBe(null);
  expect(roomMatches([room("aaaaaa", { title: "Ação" })], "acao")).toHaveLength(
    1,
  );
});
test("wait links preserve numeric message identity and task thread navigation", () => {
  const wait = {
    book_id: "aaaaaa",
    room: "Room",
    ref: "a42",
    thread: "epic-1",
    topic: null,
    author: "a@test.com",
    author_name: null,
    text: "Please",
    ts: 1,
  };
  expect(targetHref(waitTarget(wait))).toBe("/b/aaaaaa?t=epic-1#m42");
  expect(waitTarget({ ...wait, ref: "t42" })).toEqual({
    roomId: "aaaaaa",
    thread: "epic-1",
    messageId: undefined,
  });
  expect(
    applicationRoute("https://vb.test/b/aaaaaa#m9007199254740993"),
  ).toMatchObject({ kind: "room", target: { messageId: undefined } });
  expect(applicationRoute("https://vb.test/b/aaaaaa?t=epic-1#m42")).toEqual({
    kind: "room",
    target: {
      roomId: "aaaaaa",
      thread: "epic-1",
      messageId: 42,
      fileId: undefined,
      document: false,
    },
  });
});
test("invalidated in-flight Me cannot replace canonical state and coalesces refresh", async () => {
  const timer = manualClock(),
    old = deferred<ReturnType<typeof me>>();
  let reads = 0;
  const personal = createPersonalSession(
    homeApi({
      me: () =>
        ++reads === 1 ? old.promise : Promise.resolve(me({ name: "New" })),
    }),
    { clock: timer.clock },
  );
  const first = personal.refresh();
  personal.invalidate();
  personal.invalidate();
  timer.advance(600);
  expect(reads).toBe(1);
  old.resolve(me({ name: "Old" }));
  await first;
  await settle();
  expect(reads).toBe(2);
  expect(get(personal.state).me?.name).toBe("New");
  personal.dispose();
  expect(timer.jobs.size).toBe(0);
});
test("an unread alert draws the red number at once; the read after the next poke replaces it", async () => {
  const timer = manualClock();
  let counts: Record<string, Record<string, number>> = {};
  let reads = 0;
  const personal = createPersonalSession(
    homeApi({
      me: async () => {
        reads++;
        return me({ counts });
      },
    }),
    { clock: timer.clock, waits: createOptimisticWaits(timer.clock) },
  );
  await personal.refresh();
  // The chime's tick: the number is there before any poke, debounce or /api/me.
  personal.alerted("bbbbbb", "e1");
  expect(get(personal.state).me?.counts).toEqual({ bbbbbb: { e1: 1 } });
  // The room writes the u row, then pokes: /api/me now counts it, and takes over.
  counts = { bbbbbb: { e1: 1 } };
  personal.observe({ kind: "account" });
  timer.advance(600);
  await settle();
  expect(reads).toBe(2);
  expect(get(personal.state).me?.counts).toEqual({ bbbbbb: { e1: 1 } });
  // Read elsewhere: the server's copy wins, nothing of the guess is left.
  counts = {};
  personal.observe({ kind: "account" });
  timer.advance(600);
  await settle();
  expect(get(personal.state).me?.counts).toEqual({});
  // No poke after an alert (a lost notice): CONFIRM_MS later, /api/me decides.
  personal.alerted("cccccc", "main");
  expect(get(personal.state).me?.counts).toEqual({ cccccc: { main: 1 } });
  timer.advance(CONFIRM_MS);
  timer.advance(600);
  await settle();
  expect(reads).toBe(4);
  expect(get(personal.state).me?.counts).toEqual({});
  personal.dispose();
  expect(timer.jobs.size).toBe(0);
});
for (const scenario of [
  "confirmed",
  "another room poked and the right poke was lost",
  "no poke",
  "failed read",
  "cached response",
  "missing counts",
  "missing baseline",
  "cached baseline",
  "another alert already counted",
  "later alert during the read",
  "same thread alerted twice",
]) {
  test(`unread alert confirmation: ${scenario}`, async () => {
    const timer = manualClock();
    const answer = deferred<ReturnType<typeof me>>();
    const counts = { bbbbbb: { e1: 1 } };
    let reads = 0;
    const personal = createPersonalSession(
      homeApi({
        me: async () => {
          reads++;
          if (reads === 1) {
            if (scenario === "missing baseline") return me();
            if (scenario === "cached baseline")
              return me({ cached: true, counts: {} });
            if (scenario === "another alert already counted")
              return me({ counts: { cccccc: { main: 1 } } });
            return me({ counts: {} });
          }
          if (reads === 2) return answer.promise;
          return me({ counts });
        },
      }),
      { clock: timer.clock, waits: createOptimisticWaits(timer.clock) },
    );
    await personal.refresh();
    personal.alerted("bbbbbb", "e1");
    if (scenario === "no poke") void personal.refresh();
    else personal.observe({ kind: "account" });
    timer.advance(600);
    if (
      scenario === "later alert during the read" ||
      scenario === "another alert already counted"
    )
      personal.alerted("cccccc", "main");
    if (scenario === "same thread alerted twice")
      personal.alerted("bbbbbb", "e1");
    if (scenario === "failed read") answer.reject(new Error("offline"));
    else if (scenario === "another room poked and the right poke was lost")
      answer.resolve(me({ counts: {} }));
    else if (scenario === "missing counts") answer.resolve(me());
    else if (scenario === "cached response")
      answer.resolve(me({ counts, cached: true }));
    else answer.resolve(me({ counts }));
    await settle();
    expect(reads).toBe(2);
    timer.advance(CONFIRM_MS);
    await settle();
    expect(reads).toBe(scenario === "confirmed" ? 2 : 3);
    expect(personal.peek()?.counts).toEqual(counts);
    if (scenario === "confirmed") {
      personal.alerted("cccccc", "main");
      timer.advance(CONFIRM_MS + 600);
      await settle();
      expect(reads).toBe(3);
      expect(personal.peek()?.counts).toEqual(counts);
    }
    personal.dispose();
    expect(timer.jobs.size).toBe(0);
  });
}
test("opening the thread during the alert read keeps the fallback when the read poke is lost", async () => {
  const timer = manualClock();
  const waits = createOptimisticWaits(timer.clock);
  const old = deferred<ReturnType<typeof me>>();
  let reads = 0;
  const personal = createPersonalSession(
    homeApi({
      me: async () => (++reads === 2 ? old.promise : me({ counts: {} })),
    }),
    { clock: timer.clock, waits },
  );
  await personal.refresh();
  personal.alerted("bbbbbb", "e1");
  personal.observe({ kind: "account" });
  timer.advance(600);
  expect(reads).toBe(2);
  waits.hideUnread("bbbbbb", "e1").settle("ok");
  old.resolve(me({ counts: { bbbbbb: { e1: 1 } } }));
  await settle();
  expect(personal.peek()?.counts).toEqual({});
  timer.advance(CONFIRM_MS + 600);
  await settle();
  expect(personal.peek()?.counts).toEqual({});
  expect(reads).toBe(3);
  personal.dispose();
  expect(timer.jobs.size).toBe(0);
});
for (const action of ["read", "pending read", "new alert", "reply"]) {
  test(`the original fallback survives a later ${action} without a poke`, async () => {
    const timer = manualClock();
    const waits = createOptimisticWaits(timer.clock);
    let reads = 0;
    const personal = createPersonalSession(
      homeApi({
        me: async () =>
          ++reads === 2
            ? me({
                counts: { bbbbbb: { e1: 1 } },
                waits: [
                  {
                    book_id: "bbbbbb",
                    room: "Test",
                    ref: "ue1",
                    thread: "e1",
                    topic: null,
                    author: "other@example.test",
                    author_name: null,
                    text: "Test",
                    ts: 1,
                  },
                ],
              })
            : me({ counts: {} }),
      }),
      { clock: timer.clock, waits },
    );
    await personal.refresh();
    personal.alerted("bbbbbb", "e1");
    timer.advance(100);
    personal.observe({ kind: "account" });
    timer.advance(600);
    await settle();
    expect(personal.peek()?.counts).toEqual({ bbbbbb: { e1: 1 } });
    timer.advance(1300);
    if (action === "new alert") personal.alerted("cccccc", "main");
    const read =
      action === "new alert"
        ? null
        : action === "reply"
          ? waits.hide(answeredBy("bbbbbb", "e1", undefined))
          : waits.hideUnread("bbbbbb", "e1");
    if (action === "read" || action === "reply") read?.settle("ok");
    if (action === "reply") expect(personal.peek()?.counts).toEqual({});
    timer.advance(CONFIRM_MS + 600 - 2000);
    await settle();
    expect(reads).toBe(3);
    if (action === "pending read") read?.settle("ok");
    timer.advance(CONFIRM_MS);
    await settle();
    expect(personal.peek()?.counts).toEqual({});
    personal.dispose();
    expect(timer.jobs.size).toBe(0);
  });
}
for (const timing of ["during", "after"]) {
  test(`reply ${timing} the confirmation read keeps the fallback when the capped list omits the unread wait`, async () => {
    const timer = manualClock();
    const waits = createOptimisticWaits(timer.clock);
    const answer = deferred<ReturnType<typeof me>>();
    let reads = 0;
    const personal = createPersonalSession(
      homeApi({
        me: async () => (++reads === 2 ? answer.promise : me({ counts: {} })),
      }),
      { clock: timer.clock, waits },
    );
    const reply = () =>
      waits.hide(answeredBy("bbbbbb", "e1", undefined)).settle("ok");
    await personal.refresh();
    personal.alerted("bbbbbb", "e1");
    personal.observe({ kind: "account" });
    timer.advance(600);
    expect(reads).toBe(2);
    if (timing === "during") reply();
    answer.resolve(me({ counts: { bbbbbb: { e1: 1 } }, waits: [] }));
    await settle();
    if (timing === "after") reply();
    expect(personal.peek()?.counts).toEqual({ bbbbbb: { e1: 1 } });
    timer.advance(CONFIRM_MS);
    await settle();
    expect(reads).toBe(3);
    expect(personal.peek()?.counts).toEqual({});
    personal.dispose();
    expect(timer.jobs.size).toBe(0);
  });
}
test("an alert moves its conversation to the top in the same tick as its red number; /api/me keeps it there", async () => {
  const timer = manualClock();
  const dm = (id: string, updated_at: number) =>
    room(id, { dm: 1, updated_at, members: `me@test.com,${id}@test.com` });
  let books = [dm("dmaaaa", 300), dm("dmbbbb", 200), dm("dmcccc", 100)];
  let counts: Record<string, Record<string, number>> = {};
  const personal = createPersonalSession(
    homeApi({ me: async () => me({ books, counts }) }),
    { clock: timer.clock, waits: createOptimisticWaits(timer.clock) },
  );
  await personal.refresh();
  const order = () =>
    dmEntries(get(personal.state).me)?.talked.map((entry) => entry.room.id);
  expect(order()).toEqual(["dmaaaa", "dmbbbb", "dmcccc"]);
  // The chime's tick: the number and the place change together, before any poke or /api/me.
  personal.alerted("dmcccc", "main");
  expect(get(personal.state).me?.counts).toEqual({ dmcccc: { main: 1 } });
  expect(order()).toEqual(["dmcccc", "dmaaaa", "dmbbbb"]);
  const at = get(personal.state).activity["dmcccc/main"]!;
  expect(at).toBeGreaterThan(300);
  // A /api/me read that began before the room wrote it (the old updated_at): no jump back down.
  personal.observe({ kind: "account" });
  timer.advance(600);
  await settle();
  expect(order()).toEqual(["dmcccc", "dmaaaa", "dmbbbb"]);
  // The read that has it (the server's own, older, time): still first.
  books = [dm("dmaaaa", 300), dm("dmbbbb", 200), dm("dmcccc", 350)];
  counts = { dmcccc: { main: 1 } };
  personal.observe({ kind: "account" });
  timer.advance(600);
  await settle();
  expect(order()).toEqual(["dmcccc", "dmaaaa", "dmbbbb"]);
  // ACTIVITY_MS later the guess is gone; the server's order is the same one.
  timer.advance(ACTIVITY_MS);
  expect(get(personal.state).activity).toEqual({});
  personal.observe({ kind: "account" });
  timer.advance(600);
  await settle();
  expect(order()).toEqual(["dmcccc", "dmaaaa", "dmbbbb"]);
  expect(
    get(personal.state).me?.books.find((value) => value.id === "dmcccc")
      ?.updated_at,
  ).toBe(350);
  // The next alert takes the top from it.
  personal.alerted("dmbbbb", "main");
  expect(order()).toEqual(["dmbbbb", "dmcccc", "dmaaaa"]);
  personal.dispose();
  expect(timer.jobs.size).toBe(0);
});
test("a message you send moves its conversation to the top at once, with no red number; a reply in a thread moves the thread and its room", async () => {
  const timer = manualClock();
  const dm = (id: string, updated_at: number) =>
    room(id, { dm: 1, updated_at, members: `me@test.com,${id}@test.com` });
  const books = [dm("dmaaaa", 300), dm("dmbbbb", 200), dm("dmcccc", 100)];
  const personal = createPersonalSession(
    homeApi({ me: async () => me({ books }) }),
    { clock: timer.clock, waits: createOptimisticWaits(timer.clock) },
  );
  await personal.refresh();
  const order = () =>
    dmEntries(get(personal.state).me)?.talked.map((entry) => entry.room.id);
  // You write in the DM's main chat: first now, before the room answers, and it is not unread for you.
  personal.sent("dmcccc", "main");
  expect(order()).toEqual(["dmcccc", "dmaaaa", "dmbbbb"]);
  expect(get(personal.state).me?.counts).toEqual({});
  expect(get(personal.state).me?.waits ?? []).toEqual([]);
  // A reply in one of dmbbbb's threads: the room goes up (the server's updated_at is the room's), and the thread's own
  // key is the one the Inbox sorts by (threadInboxRows).
  personal.sent("dmbbbb", "e7");
  expect(order()).toEqual(["dmbbbb", "dmcccc", "dmaaaa"]);
  const activity = get(personal.state).activity;
  expect(Object.keys(activity).sort()).toEqual(["dmbbbb/e7", "dmcccc/main"]);
  expect(activity["dmbbbb/e7"]!).toBeGreaterThan(activity["dmcccc/main"]!);
  expect(get(personal.state).me?.counts).toEqual({});
  // A send that fails is not undone: its place lasts ACTIVITY_MS, then the server's order is back.
  timer.advance(ACTIVITY_MS);
  expect(get(personal.state).activity).toEqual({});
  personal.observe({ kind: "account" });
  timer.advance(600);
  await settle();
  expect(order()).toEqual(["dmaaaa", "dmbbbb", "dmcccc"]);
  personal.dispose();
  expect(timer.jobs.size).toBe(0);
});
test("ensure skips Me only while the person socket pushes and the account data is recent", async () => {
  const timer = manualClock();
  let reads = 0;
  const personal = createPersonalSession(
    homeApi({
      me: () => {
        reads++;
        return Promise.resolve(me({}));
      },
    }),
    { clock: timer.clock },
  );
  personal.setPushed(true);
  personal.ensure();
  await settle();
  expect(reads).toBe(1);
  personal.ensure();
  await settle();
  expect(reads).toBe(1);
  // An open socket that delivers nothing (after sleep) cannot keep old data for more than a minute.
  const now = Date.now;
  Date.now = () => now() + 61_000;
  try {
    personal.ensure();
    await settle();
    expect(reads).toBe(2);
  } finally {
    Date.now = now;
  }
  personal.setPushed(false);
  personal.ensure();
  await settle();
  expect(reads).toBe(3);
  personal.dispose();
});
test("account identity clears drafts and cancels older agents responses", async () => {
  const timer = manualClock(),
    agents =
      deferred<Awaited<ReturnType<ReturnType<typeof homeApi>["agents"]>>>();
  let next = me();
  const personal = createPersonalSession(
    homeApi({ me: async () => next, agents: () => agents.promise }),
    { clock: timer.clock },
  );
  await personal.refresh();
  personal.editCreate("private room");
  const request = personal.refreshAgents();
  next = me({ email: "other@test.com" });
  await personal.refresh();
  agents.resolve({ agents: [], last_used: 42 });
  await request;
  expect(get(personal.draft)).toEqual({ create: "", unknown: null });
  expect(get(personal.state).agents).toBe(null);
  personal.dispose();
});
for (const pokeAt of [100, 19_400, 19_900]) {
  test(`Me timeout preserves a pending invalidation at ${pokeAt} ms exactly once`, async () => {
    const timer = manualClock();
    const old = deferred<ReturnType<typeof me>>();
    const signals: (AbortSignal | undefined)[] = [];
    const personal = createPersonalSession(
      homeApi({
        me: (signal) => {
          signals.push(signal);
          if (signals.length === 1) return Promise.resolve(me());
          return signals.length === 2
            ? old.promise
            : Promise.resolve(me({ name: "Fresh" }));
        },
      }),
      { clock: timer.clock },
    );
    await personal.refresh();
    const first = personal.refresh();
    timer.advance(pokeAt);
    personal.observe({ kind: "account" });
    personal.invalidate();
    timer.advance(19_999 - pokeAt);
    const queued = [...timer.jobs.values()]
      .filter((job) => job.at === pokeAt + 600)
      .at(-1);
    expect(signals).toHaveLength(2);
    timer.advance(1);
    // A browser can already have queued the callback of the timer the timeout replaced.
    queued?.fn();
    await settle();
    expect(signals).toHaveLength(2);
    expect(get(personal.state).error).toBe("unconfirmed");
    timer.advance(599);
    expect(signals).toHaveLength(2);
    timer.advance(1);
    await settle();
    expect(signals[1]?.aborted).toBe(true);
    expect(signals).toHaveLength(3);
    expect(personal.peek()?.name).toBe("Fresh");
    old.resolve(me({ name: "Late" }));
    await first;
    timer.advance(20_000);
    expect(signals).toHaveLength(3);
    expect(personal.peek()?.name).toBe("Fresh");
    expect(get(personal.state).error).toBe("");
    personal.dispose();
    expect(timer.jobs.size).toBe(0);
  });
}
for (const action of ["explicit read", "dispose", "another invalidation"]) {
  test(`Me recovery debounce handles ${action} before it fires`, async () => {
    const timer = manualClock();
    const old = deferred<ReturnType<typeof me>>();
    let reads = 0;
    const personal = createPersonalSession(
      homeApi({
        me: () => {
          if (++reads === 1) return Promise.resolve(me());
          if (reads === 2) return old.promise;
          return Promise.resolve(me({ name: "Fresh" }));
        },
      }),
      { clock: timer.clock },
    );
    await personal.refresh();
    const stalled = personal.refresh();
    personal.invalidate();
    timer.advance(20_300);
    expect(reads).toBe(2);
    expect(get(personal.state).error).toBe("unconfirmed");
    expect(get(personal.state).loading).toBe(false);
    if (action === "explicit read") await personal.refresh();
    else if (action === "dispose") personal.dispose();
    else personal.invalidate();
    old.resolve(me({ name: "Late" }));
    await stalled;
    timer.advance(299);
    expect(reads).toBe(action === "explicit read" ? 3 : 2);
    timer.advance(1);
    await settle();
    timer.advance(600);
    expect(reads).toBe(action === "dispose" ? 2 : 3);
    expect(personal.peek()?.name).toBe(action === "dispose" ? "Me" : "Fresh");
    if (action !== "dispose") personal.dispose();
    expect(timer.jobs.size).toBe(0);
  });
}
test("a subscriber can retry Me as soon as the timeout appears", async () => {
  const timer = manualClock();
  const old = deferred<ReturnType<typeof me>>();
  let reads = 0;
  const personal = createPersonalSession(
    homeApi({
      me: () => (++reads === 2 ? old.promise : Promise.resolve(me())),
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const stop = personal.state.subscribe((state) => {
    if (state.error === "unconfirmed" && !state.loading)
      void personal.refresh();
  });
  const stalled = personal.refresh();
  personal.invalidate();
  timer.advance(20_000);
  expect(reads).toBe(3);
  await settle();
  old.resolve(me({ name: "Late" }));
  await stalled;
  timer.advance(600);
  expect(reads).toBe(3);
  expect(get(personal.state).error).toBe("");
  expect(personal.peek()?.name).toBe("Me");
  stop();
  personal.dispose();
  expect(timer.jobs.size).toBe(0);
});
for (const repeated of [false, true]) {
  test(`Me recovery keeps the timeout error with a further invalidation: ${repeated}`, async () => {
    const timer = manualClock();
    const pending = deferred<ReturnType<typeof me>>();
    let reads = 0;
    const personal = createPersonalSession(
      homeApi({
        me: () => {
          if (++reads === 1) return Promise.resolve(me());
          return reads <= (repeated ? 4 : 3)
            ? pending.promise
            : Promise.resolve(me({ name: "Fresh" }));
        },
      }),
      { clock: timer.clock },
    );
    await personal.refresh();
    const first = personal.refresh();
    personal.invalidate();
    timer.advance(20_000);
    expect(reads).toBe(2);
    expect(get(personal.state).error).toBe("unconfirmed");
    timer.advance(600);
    expect(reads).toBe(3);
    expect(get(personal.state).error).toBe("unconfirmed");
    if (repeated) personal.invalidate();
    timer.advance(20_000);
    expect(get(personal.state).error).toBe("unconfirmed");
    timer.advance(21_000);
    expect(reads).toBe(repeated ? 4 : 3);
    expect(get(personal.state).loading).toBe(false);
    expect(get(personal.state).error).toBe("unconfirmed");
    personal.observe({ kind: "account" });
    timer.advance(600);
    await settle();
    pending.resolve(me({ name: "Late" }));
    await first;
    await settle();
    expect(reads).toBe(repeated ? 5 : 4);
    expect(personal.peek()?.name).toBe("Fresh");
    personal.dispose();
    expect(timer.jobs.size).toBe(0);
  });
}
test("an obsolete Me recovery keeps the error until the current read succeeds", async () => {
  const timer = manualClock();
  const stalled = deferred<ReturnType<typeof me>>();
  const obsolete = deferred<ReturnType<typeof me>>();
  const current = deferred<ReturnType<typeof me>>();
  const replies = [
    Promise.resolve(me()),
    stalled.promise,
    obsolete.promise,
    current.promise,
  ];
  const personal = createPersonalSession(
    homeApi({ me: () => replies.shift()! }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const first = personal.refresh();
  personal.invalidate();
  timer.advance(20_600);
  personal.invalidate();
  obsolete.resolve(me({ name: "Obsolete" }));
  await settle();
  expect(get(personal.state).error).toBe("unconfirmed");
  expect(personal.peek()?.name).toBe("Me");
  current.resolve(me({ name: "Current" }));
  await settle();
  stalled.resolve(me());
  await first;
  expect(get(personal.state).error).toBe("");
  expect(personal.peek()?.name).toBe("Current");
  personal.dispose();
  expect(timer.jobs.size).toBe(0);
});
test("disposing Me cancels the pending invalidation before timeout", async () => {
  const timer = manualClock();
  const old = deferred<ReturnType<typeof me>>();
  let reads = 0;
  const personal = createPersonalSession(
    homeApi({
      me: () => {
        return ++reads === 1
          ? Promise.resolve(me({ name: "Initial" }))
          : old.promise;
      },
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const first = personal.refresh();
  personal.invalidate();
  timer.advance(600);
  personal.dispose();
  timer.advance(20_000);
  old.resolve(me());
  await first;
  expect(reads).toBe(2);
  expect(personal.peek()?.name).toBe("Initial");
  expect(timer.jobs.size).toBe(0);
});
for (const poke of [false, true]) {
  test(`initial Me timeout keeps explicit retry with an account poke: ${poke}`, async () => {
    const timer = manualClock(),
      late = deferred<ReturnType<typeof me>>();
    let reads = 0;
    const personal = createPersonalSession(
      homeApi({
        me: () =>
          ++reads === 1 ? late.promise : Promise.resolve(me({ name: "Retry" })),
      }),
      { clock: timer.clock },
    );
    const first = personal.refresh();
    timer.advance(100);
    if (poke) personal.observe({ kind: "account" });
    timer.advance(19_900);
    expect(get(personal.state).loading).toBe(false);
    expect(get(personal.state).error).toBe("unconfirmed");
    expect(reads).toBe(1);
    await personal.refresh();
    late.resolve(me({ name: "Late" }));
    await first;
    expect(get(personal.state).me?.name).toBe("Retry");
    personal.dispose();
  });
}
test("new-room close/remount cannot consume account draft or navigate after old response", async () => {
  const timer = manualClock(),
    created = deferred<{
      id: string;
      unknown: string[];
      invited: string[];
      cost: number;
    }>(),
    personal = createPersonalSession(
      homeApi({ startRoom: () => created.promise }),
      { clock: timer.clock },
    );
  await personal.refresh();
  const navigated: unknown[] = [];
  const creator = createNewRoomSession(
    personal,
    (t) => navigated.push(t),
    timer.clock,
  );
  creator.open();
  creator.edit("room request");
  const pending = creator.submit();
  creator.close();
  creator.open();
  creator.edit("new request");
  created.resolve({ id: "bbbbbb", unknown: ["Someone"], invited: [], cost: 0 });
  await pending;
  expect(navigated).toEqual([]);
  expect(get(personal.draft).create).toBe("new request");
  expect(get(personal.draft).unknown).toBe(null);
  creator.dispose();
  personal.dispose();
});
test("post-ACK stale cache and collaborator reversal remain pending, then unconfirmed, without mutation retries", async () => {
  const timer = manualClock();
  let tint: string | null = null,
    writes = 0;
  const personal = createPersonalSession(
    homeApi({
      me: async () => me({ books: [room("aaaaaa", { tint })] }),
      tint: async () => {
        writes++;
        return { ok: true };
      },
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const rooms = createRoomsSession(personal, timer.clock);
  await rooms.tint("aaaaaa", "blue");
  await settle();
  expect(get(rooms.state).pending["tint:aaaaaa"]).toBe(true);
  tint = "green";
  personal.invalidate();
  timer.advance(600);
  await settle();
  expect(get(rooms.state).pending["tint:aaaaaa"]).toBe(true);
  timer.advance(10_000);
  await settle();
  expect(get(rooms.state).issues["tint:aaaaaa"]).toBe("unconfirmed");
  expect(writes).toBe(1);
  tint = "blue";
  await rooms.tint("aaaaaa", "blue");
  await settle();
  expect(get(rooms.state).pending["tint:aaaaaa"]).toBeUndefined();
  expect(get(rooms.state).issues["tint:aaaaaa"]).toBeUndefined();
  expect(writes).toBe(2);
  rooms.dispose();
  personal.dispose();
});
test("canonical archive removal before late HTTP rejection does not resurrect or error", async () => {
  const timer = manualClock(),
    ack = deferred<{ ok: true }>();
  let books = [room()];
  const personal = createPersonalSession(
    homeApi({ me: async () => me({ books }), archive: () => ack.promise }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const rooms = createRoomsSession(personal, timer.clock),
    request = rooms.archive("aaaaaa");
  books = [];
  await personal.refresh();
  ack.reject(Error("late rejection"));
  await request;
  expect(get(rooms.state)).toEqual({ pending: {}, issues: {} });
  expect(get(personal.state).me?.books).toEqual([]);
  rooms.dispose();
  personal.dispose();
});
test("an in-flight search delivers its result after a trailing space and a partial result can be retried", async () => {
  const timer = manualClock(),
    first = deferred<{
      rooms: number;
      failed: number;
      epics: [];
      messages: [];
    }>();
  let calls = 0;
  const personal = createPersonalSession(
    homeApi({
      search: async () => {
        if (++calls === 1) return first.promise;
        return { rooms: 8, epics: [], messages: [] };
      },
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const search = createSearchSession(personal, () => {}, timer.clock);
  search.open();
  search.edit("sample");
  timer.advance(250);
  search.edit("sample ");
  first.resolve({ rooms: 7, failed: 1, epics: [], messages: [] });
  await settle();
  expect(get(search.state).query).toBe("sample ");
  expect(get(search.state).result?.rooms).toBe(7);
  expect(get(search.state).loading).toBe(false);
  expect(calls).toBe(1);
  search.edit("sample ");
  timer.advance(250);
  await settle();
  expect(calls).toBe(2);
  expect(get(search.state).result?.rooms).toBe(8);
  search.dispose();
  personal.dispose();
});

test("search keeps an in-flight request across outer whitespace and cancels a different query", async () => {
  const timer = manualClock(),
    pending = deferred<{ rooms: number; epics: []; messages: [] }>(),
    next = deferred<{ rooms: number; epics: []; messages: [] }>(),
    calls: string[] = [],
    signals: AbortSignal[] = [],
    personal = createPersonalSession(
      homeApi({
        search: (query, signal) => {
          calls.push(query);
          if (signal) signals.push(signal);
          return query === "sample" ? pending.promise : next.promise;
        },
      }),
      { clock: timer.clock },
    );
  await personal.refresh();
  const search = createSearchSession(personal, () => {}, timer.clock);
  search.open();
  search.edit("sample");
  timer.advance(250);
  await settle();
  search.edit(" sample ");
  timer.advance(250);
  expect(get(search.state).query).toBe(" sample ");
  expect(calls).toEqual(["sample"]);
  expect(signals[0]?.aborted).toBe(false);
  search.edit("sample text");
  expect(signals[0]?.aborted).toBe(true);
  pending.resolve({ rooms: 7, epics: [], messages: [] });
  await settle();
  expect(get(search.state).result).toBe(null);
  timer.advance(250);
  await settle();
  expect(calls).toEqual(["sample", "sample text"]);
  next.resolve({ rooms: 7, epics: [], messages: [] });
  await settle();
  expect(get(search.state).result?.rooms).toBe(7);
  search.dispose();
  personal.dispose();
});

test("search keeps the original timeout and allows retry after a whitespace edit", async () => {
  const timer = manualClock(),
    pending = deferred<{ rooms: number; epics: []; messages: [] }>(),
    retry = deferred<{ rooms: number; epics: []; messages: [] }>();
  let calls = 0;
  const personal = createPersonalSession(
    homeApi({
      search: () => {
        return ++calls === 1 ? pending.promise : retry.promise;
      },
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const search = createSearchSession(personal, () => {}, timer.clock);
  search.open();
  search.edit("sample");
  timer.advance(250);
  timer.advance(19_900);
  search.edit("sample ");
  timer.advance(100);
  expect(get(search.state).error).toBe("timeout");
  search.edit("sample");
  timer.advance(250);
  expect(calls).toBe(2);
  pending.resolve({ rooms: 99, epics: [], messages: [] });
  await settle();
  expect(get(search.state).result).toBe(null);
  retry.resolve({ rooms: 7, epics: [], messages: [] });
  await settle();
  expect(get(search.state).result?.rooms).toBe(7);
  search.dispose();
  personal.dispose();
});

test("search debounce/close ignores stale remote results while local room targets remain usable", async () => {
  const timer = manualClock(),
    late = deferred<{ rooms: number; epics: []; messages: [] }>(),
    personal = createPersonalSession(homeApi({ search: () => late.promise }), {
      clock: timer.clock,
    });
  await personal.refresh();
  const navigate: unknown[] = [],
    search = createSearchSession(
      personal,
      (t) => navigate.push(t),
      timer.clock,
    );
  search.open();
  search.edit("Room");
  timer.advance(250);
  search.close();
  late.resolve({ rooms: 99, epics: [], messages: [] });
  await settle();
  expect(get(search.state).result).toBe(null);
  search.open();
  search.activate();
  expect(navigate).toEqual([{ roomId: "aaaaaa" }]);
  search.dispose();
  personal.dispose();
});
test("room→Home→Back activates room lifecycle and same-room targets avoid reconnect", () => {
  let href = "https://vb.test/b/aaaaaa";
  const entries = [href],
    activated: string[] = [],
    same: unknown[] = [];
  let cleanup = 0;
  const history = {
    pushState(_state: unknown, _unused: string, value?: string | URL | null) {
      href = new URL(String(value), href).href;
      entries.push(href);
    },
    replaceState(
      _state: unknown,
      _unused: string,
      value?: string | URL | null,
    ) {
      href = new URL(String(value), href).href;
      entries[entries.length - 1] = href;
    },
  };
  const router = createApplicationRouter({
    current: () => href,
    history,
    activate: (r) => activated.push(r.kind),
    beforeChange: () => {
      cleanup++;
    },
    sameRoom: (t) => {
      same.push(t);
      return false;
    },
    consumePop: () => false,
    document: () => {
      throw Error("unexpected document navigation");
    },
  });
  router.go("/");
  expect(activated).toEqual(["home"]);
  entries.pop();
  href = entries[0]!;
  router.pop();
  expect(activated).toEqual(["home", "room"]);
  expect(same).toEqual([
    {
      roomId: "aaaaaa",
      thread: "main",
      messageId: undefined,
      fileId: undefined,
      document: false,
    },
  ]);
  expect(cleanup).toBe(2);
  expect(router.generation()).toBe(2);
  const connected = createApplicationRouter({
    current: () => href,
    history,
    activate: () => {
      throw Error("same-room navigation must retain transport");
    },
    beforeChange: () => {},
    sameRoom: (target) => target.roomId === "aaaaaa",
    consumePop: () => false,
    document: () => {
      throw Error("unexpected document");
    },
  });
  connected.go({ roomId: "aaaaaa", thread: "epic-2", messageId: 44 });
  expect(href).toContain("t=epic-2");
  expect(href).toContain("#m44");
});
test("typed HTTP client rejects malformed successful data and preserves HTTP errors", async () => {
  const invalid = createHomeApi(
    async () => new Response(JSON.stringify({ books: [] })),
  );
  await expect(invalid.me()).rejects.toThrow();
  const refused = createHomeApi(
    async () =>
      new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }),
  );
  await expect(refused.archived()).rejects.toThrow("forbidden");
});

test("restore waits for canonical Archived absence and exposes bounded explicit recovery", async () => {
  const timer = manualClock();
  let archived = true,
    writes = 0;
  const archivedRoom = {
    id: "aaaaaa",
    title: "Room",
    folder: null,
    summary: null,
    updated_at: 1,
    archived_at: 2,
    members: null,
  };
  const personal = createPersonalSession(
      homeApi({
        archived: async () => ({ books: archived ? [archivedRoom] : [] }),
        archive: async () => {
          writes++;
          return { ok: true };
        },
      }),
      { clock: timer.clock },
    ),
    session = createArchivedSession(personal, timer.clock);
  await session.load();
  await session.restore("aaaaaa");
  await settle();
  expect(get(session.state).books).toHaveLength(1);
  expect(get(session.state).pending).toBe("aaaaaa");
  timer.advance(10_000);
  await settle();
  expect(get(session.state).error).toBe("unconfirmed");
  expect(writes).toBe(1);
  archived = false;
  await session.restore("aaaaaa");
  await settle();
  expect(get(session.state).books).toEqual([]);
  expect(get(session.state).pending).toBe(null);
  expect(writes).toBe(2);
  session.dispose();
  personal.dispose();
});
test("only asks resolve, and obsolete room mutation responses cannot survive account reset", async () => {
  const timer = manualClock(),
    late = deferred<{ ok: true }>();
  let writes = 0;
  const wait = {
    book_id: "aaaaaa",
    room: "Room",
    ref: "t12",
    thread: "epic-1",
    topic: null,
    author: "a@test.com",
    author_name: null,
    text: "Task",
    ts: 1,
  };
  const personal = createPersonalSession(
    homeApi({
      me: async () => me({ waits: [wait] }),
      resolve: async () => {
        writes++;
        return { ok: true };
      },
      tint: () => late.promise,
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const rooms = createRoomsSession(personal, timer.clock);
  rooms.resolve("aaaaaa", "t12");
  expect(writes).toBe(0);
  const pending = rooms.tint("aaaaaa", "blue");
  rooms.reset();
  late.resolve({ ok: true });
  await pending;
  expect(get(rooms.state)).toEqual({ pending: {}, issues: {} });
  expect(timer.jobs.size).toBeLessThanOrEqual(1);
  rooms.dispose();
  personal.dispose();
});

test("personal socket ignores replaced/disposed callbacks and current-room message-only invalidations", async () => {
  const { createPersonalConnection } =
    await import("../web/features/home/connection");
  const timer = manualClock();
  let account = 0,
    agents = 0,
    visible = 0,
    unlistened = false;
  let visibility = () => {};
  function socket(): PersonalSocketFixture & { message(data: unknown): void } {
    return {
      readyState: 0,
      onopen: null,
      onmessage: null,
      onclose: null,
      close() {
        this.readyState = 3;
      },
      message(data: unknown) {
        if (this.onmessage) Reflect.apply(this.onmessage, this, [{ data }]);
      },
    };
  }
  const sockets: ReturnType<typeof socket>[] = [],
    connection = createPersonalConnection({
      url: () => "wss://vb.test/ws-me",
      decode: (raw) =>
        typeof raw === "object" &&
        raw !== null &&
        "kind" in raw &&
        raw.kind === "account"
          ? {
              kind: "account",
              book: "aaaaaa",
              message: "message" in raw && raw.message === true,
            }
          : raw === "agents"
            ? { kind: "agents", book: "*" }
            : null,
      onAccount: () => {
        account++;
      },
      onAgents: () => {
        agents++;
      },
      onVisible: () => {
        visible++;
      },
      currentRoom: () => "aaaaaa",
      visible: () => true,
      listenVisibility: (callback) => {
        visibility = callback;
        return () => {
          unlistened = true;
        };
      },
      createSocket: () => {
        const value = socket();
        sockets.push(value);
        return value;
      },
      clock: timer.clock,
    });
  connection.start();
  connection.start();
  expect(sockets).toHaveLength(1);
  sockets[0]!.message({ kind: "account", message: true });
  expect(account).toBe(0);
  sockets[0]!.message({ kind: "account" });
  expect(account).toBe(1);
  connection.restart();
  sockets[0]!.message({ kind: "account" });
  sockets[1]!.message("agents");
  expect(account).toBe(1);
  expect(agents).toBe(1);
  connection.dispose();
  visibility();
  sockets[1]!.message("agents");
  expect(visible).toBe(0);
  expect(agents).toBe(1);
  expect(unlistened).toBe(true);
  expect(timer.jobs.size).toBe(0);
});

test("remote restoration before HTTP rejection is authoritative and obsoletes its pending callback", async () => {
  const timer = manualClock(),
    ack = deferred<{ ok: true }>();
  let archived = true;
  const archivedRoom = {
    id: "aaaaaa",
    title: "Room",
    folder: null,
    summary: null,
    updated_at: 1,
    archived_at: 2,
    members: null,
  };
  const personal = createPersonalSession(
      homeApi({
        archived: async () => ({ books: archived ? [archivedRoom] : [] }),
        archive: () => ack.promise,
      }),
      { clock: timer.clock },
    ),
    session = createArchivedSession(personal, timer.clock);
  await session.load();
  const request = session.restore("aaaaaa");
  archived = false;
  await session.load();
  ack.reject(Error("late rejected mutation"));
  await request;
  expect(get(session.state).books).toEqual([]);
  expect(get(session.state).pending).toBe(null);
  expect(get(session.state).error).toBe("");
  session.dispose();
  personal.dispose();
});

test("room identity fences the first Me race and obsolete identity cannot publish cached private data", async () => {
  const timer = manualClock(),
    late = deferred<ReturnType<typeof me>>();
  let reads = 0,
    changes = 0;
  const personal = createPersonalSession(
    homeApi({
      me: () =>
        ++reads === 1
          ? late.promise
          : Promise.resolve(me({ email: "b@test.com" })),
    }),
    {
      clock: timer.clock,
      onIdentityChange: () => {
        changes++;
      },
    },
  );
  personal.acceptIdentity("a@test.com");
  personal.editCreate("private A draft");
  const pending = personal.refresh();
  expect(personal.acceptIdentity("b@test.com")).toBe(true);
  expect(get(personal.state).me).toBe(null);
  expect(get(personal.draft).create).toBe("");
  await personal.refresh();
  late.resolve(me({ email: "a@test.com", name: "Private A" }));
  await pending;
  expect(get(personal.state).me?.email).toBe("b@test.com");
  expect(changes).toBe(1);
  personal.dispose();
});

test("first authenticated room state fences an earlier Me response with unknown account ownership", async () => {
  const timer = manualClock(),
    old = deferred<ReturnType<typeof me>>();
  let reads = 0;
  const personal = createPersonalSession(
    homeApi({
      me: () =>
        ++reads === 1
          ? old.promise
          : Promise.resolve(me({ email: "current@test.com" })),
    }),
    { clock: timer.clock },
  );
  const pending = personal.refresh();
  personal.acceptIdentity("current@test.com");
  await settle();
  old.resolve(
    me({ email: "previous@test.com", name: "Previous private data" }),
  );
  await pending;
  expect(get(personal.state).me?.email).toBe("current@test.com");
  expect(reads).toBe(2);
  personal.dispose();
});

test("account revision clears Archived cache and fences late restore before page unmount", async () => {
  const timer = manualClock(),
    restored = deferred<{ ok: true }>();
  let current = me(),
    reads = 0;
  const book = {
    id: "aaaaaa",
    title: "Private A",
    folder: null,
    summary: null,
    updated_at: 1,
    archived_at: 2,
    members: null,
  };
  const personal = createPersonalSession(
    homeApi({
      me: async () => current,
      archived: async () => {
        reads++;
        return { books: [book] };
      },
      archive: () => restored.promise,
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const archive = createArchivedSession(personal, timer.clock);
  await archive.load();
  const pending = archive.restore(book.id);
  current = me({ email: "b@test.com" });
  personal.acceptIdentity(current.email);
  expect(get(archive.state).books).toEqual([]);
  restored.resolve({ ok: true });
  await pending;
  await archive.load();
  timer.advance(10_000);
  await settle();
  expect(reads).toBe(1);
  expect(get(archive.state).pending).toBe(null);
  expect(get(archive.state).error).toBe("");
  archive.dispose();
  personal.dispose();
});
test("search: with nothing typed the three last places come first, the first one selected; typing or a link hides them", async () => {
  const timer = manualClock(),
    personal = createPersonalSession(homeApi(), { clock: timer.clock });
  await personal.refresh();
  const navigate: unknown[] = [],
    places = ["e1", "main", "e2", "e3"].map((thread) => ({
      roomId: thread === "main" ? "aaaaaa" : "bbbbbb",
      thread,
      room: "Room",
      title: thread === "main" ? "" : thread.toUpperCase(),
    })),
    search = createSearchSession(
      personal,
      (t) => navigate.push(t),
      timer.clock,
      () => "http://127.0.0.1:8797",
      () => places,
    );
  search.open();
  expect(get(search.state).recent).toEqual(places.slice(0, 3));
  expect(get(search.state).selected).toBe(0);
  // The recent places, then the rooms the empty dialog lists.
  expect(search.targets()).toEqual([
    { roomId: "bbbbbb", thread: "e1" },
    { roomId: "aaaaaa", thread: "main" },
    { roomId: "bbbbbb", thread: "e2" },
    { roomId: "aaaaaa" },
  ]);
  search.edit("Room");
  expect(search.targets()).toEqual([{ roomId: "aaaaaa" }]);
  search.edit("https://chat.decocms.com/b/cccccc");
  expect(search.targets()).toMatchObject([{ roomId: "cccccc" }]);
  search.edit("");
  expect(search.targets()).toHaveLength(4);
  search.activate();
  expect(navigate).toEqual([{ roomId: "bbbbbb", thread: "e1" }]);
  expect(get(search.state).open).toBe(false);
  // The list is read when the dialog opens: the place you went to is not in the next one.
  places.shift();
  search.open();
  expect(search.targets()[0]).toEqual({ roomId: "aaaaaa", thread: "main" });
  search.dispose();
  personal.dispose();
});
test("search: a pasted link to this app parses with the router, on the app's origins only", () => {
  const page = "http://127.0.0.1:8797";
  expect(
    linkTarget(" https://chat.decocms.com/b/bbbbbb?t=epic-1 ", page),
  ).toEqual({ roomId: "bbbbbb", thread: "epic-1", document: false });
  expect(linkTarget("chat.decocms.com/b/bbbbbb", page)).toMatchObject({
    roomId: "bbbbbb",
    thread: "main",
  });
  expect(linkTarget("127.0.0.1:8797/b/bbbbbb#m12", page)).toMatchObject({
    roomId: "bbbbbb",
    messageId: 12,
  });
  expect(
    linkTarget("http://127.0.0.1:8797/b/bbbbbb?t=epic-1#doc", page),
  ).toMatchObject({ roomId: "bbbbbb", thread: "epic-1", document: true });
  for (const other of [
    "https://example.com/b/bbbbbb",
    "https://chat.decocms.com/settings",
    "https://chat.decocms.com/",
    "see https://chat.decocms.com/b/bbbbbb",
    "bbbbbb",
    "/b/bbbbbb",
    "",
  ])
    expect(linkTarget(other, page)).toBe(null);
});
test("search: a pasted link is the one result, Enter opens it in the app and no room is searched", async () => {
  const timer = manualClock(),
    searched: string[] = [],
    personal = createPersonalSession(
      homeApi({
        search: async (query) => {
          searched.push(query);
          return { rooms: 1, epics: [], messages: [], failed: 1 };
        },
      }),
      { clock: timer.clock },
    );
  await personal.refresh();
  const navigate: unknown[] = [],
    search = createSearchSession(
      personal,
      (t) => navigate.push(t),
      timer.clock,
      () => "http://127.0.0.1:8797",
    );
  search.open();
  // A room that is not in your list: the link still opens.
  search.edit("https://chat.decocms.com/b/bbbbbb?t=epic-1");
  timer.advance(250);
  await settle();
  expect(searched).toEqual([]);
  expect(get(search.state)).toMatchObject({
    loading: false,
    result: null,
    error: "",
    selected: 0,
  });
  expect(search.targets()).toMatchObject([
    { roomId: "bbbbbb", thread: "epic-1" },
  ]);
  search.activate();
  expect(navigate).toMatchObject([{ roomId: "bbbbbb", thread: "epic-1" }]);
  expect(get(search.state).open).toBe(false);
  // Another site's URL is a text search, as before.
  search.open();
  search.edit("https://example.com/b/bbbbbb");
  expect(get(search.state).loading).toBe(true);
  timer.advance(250);
  await settle();
  expect(searched).toEqual(["https://example.com/b/bbbbbb"]);
  expect(search.targets()).toEqual([]);
  search.dispose();
  personal.dispose();
});
test("account revision closes create and search owners without relying on host callback", async () => {
  const timer = manualClock(),
    created = deferred<{
      id: string;
      unknown: string[];
      invited: string[];
      cost: number;
    }>(),
    searched = deferred<{ rooms: number; epics: []; messages: [] }>();
  let current = me();
  const personal = createPersonalSession(
    homeApi({
      me: async () => current,
      startRoom: () => created.promise,
      search: () => searched.promise,
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const navigation: unknown[] = [],
    creator = createNewRoomSession(
      personal,
      (target) => navigation.push(target),
      timer.clock,
    ),
    search = createSearchSession(
      personal,
      (target) => navigation.push(target),
      timer.clock,
    );
  creator.open();
  creator.edit("A room");
  const pending = creator.submit();
  search.open();
  search.edit("private A");
  timer.advance(250);
  current = me({ email: "b@test.com" });
  personal.acceptIdentity(current.email);
  personal.editCreate("B room");
  created.resolve({ id: "aaaaaa", unknown: [], invited: [], cost: 0 });
  searched.resolve({ rooms: 1, epics: [], messages: [] });
  await pending;
  await settle();
  expect(get(personal.draft).create).toBe("B room");
  expect(get(creator.state).open).toBe(false);
  expect(get(search.state).query).toBe("");
  expect(get(search.state).result).toBe(null);
  expect(navigation).toEqual([]);
  creator.dispose();
  search.dispose();
  personal.dispose();
});
test("agent invalidations during a read replay once and do not publish stale grants", async () => {
  const timer = manualClock(),
    old = deferred<{ agents: []; last_used: number | null }>();
  let reads = 0;
  const personal = createPersonalSession(
    homeApi({
      agents: () =>
        ++reads === 1
          ? old.promise
          : Promise.resolve({ agents: [], last_used: 9 }),
    }),
    { clock: timer.clock },
  );
  const pending = personal.refreshAgents();
  personal.observe({ kind: "agents", book: "*" });
  personal.observe({ kind: "agents", book: "aaaaaa" });
  timer.advance(600);
  expect(reads).toBe(1);
  old.resolve({ agents: [], last_used: 1 });
  await pending;
  await settle();
  expect(reads).toBe(2);
  expect(get(personal.state).agents?.last_used).toBe(9);
  personal.dispose();
});
test("room path matching rejects suffixes and encoded separators", () => {
  for (const path of [
    "/b/aaaaaa/extra",
    "/b/aaaaaa%2Fother",
    "/b/aaaaaa-evil",
    "/b/a",
  ])
    expect(applicationRoute("https://vb.test" + path).kind).toBe("document");
  expect(applicationRoute("https://vb.test/b/aaaaaa/").kind).toBe("room");
});
test("each successful personal reconnect reconciles once and old socket open cannot refresh", async () => {
  const { createPersonalConnection } =
    await import("../web/features/home/connection");
  const timer = manualClock();
  let reads = 0;
  function socket(): PersonalSocketFixture & { open(): void; lost(): void } {
    return {
      readyState: 0,
      onopen: null,
      onmessage: null,
      onclose: null,
      close() {
        this.readyState = 3;
      },
      open() {
        this.readyState = 1;
        if (this.onopen) Reflect.apply(this.onopen, this, [{}]);
      },
      lost() {
        this.readyState = 3;
        if (this.onclose) Reflect.apply(this.onclose, this, [{}]);
      },
    };
  }
  const sockets: ReturnType<typeof socket>[] = [],
    connection = createPersonalConnection({
      url: () => "wss://vb.test/ws-me",
      onAccount: () => {},
      onAgents: () => {},
      onConnected: () => {
        reads++;
      },
      onVisible: () => {},
      currentRoom: () => null,
      visible: () => true,
      listenVisibility: () => () => {},
      createSocket: () => {
        const next = socket();
        sockets.push(next);
        return next;
      },
      clock: timer.clock,
    });
  connection.start();
  sockets[0]!.open();
  sockets[0]!.open();
  expect(reads).toBe(1);
  sockets[0]!.lost();
  timer.advance(1000);
  sockets[0]!.open();
  expect(reads).toBe(1);
  sockets[1]!.open();
  expect(reads).toBe(2);
  connection.dispose();
  sockets[1]!.open();
  expect(reads).toBe(2);
});

test("agents timeout releases ownership even when aborted transport never settles", async () => {
  const timer = manualClock(),
    old = deferred<{ agents: []; last_used: number | null }>();
  let reads = 0;
  const personal = createPersonalSession(
    homeApi({
      agents: () =>
        ++reads === 1
          ? old.promise
          : Promise.resolve({ agents: [], last_used: 7 }),
    }),
    { clock: timer.clock },
  );
  const pending = personal.refreshAgents();
  timer.advance(20_000);
  await personal.refreshAgents();
  expect(reads).toBe(2);
  expect(get(personal.state).agents?.last_used).toBe(7);
  old.resolve({ agents: [], last_used: 1 });
  await pending;
  expect(get(personal.state).agents?.last_used).toBe(7);
  personal.dispose();
});

test("navigation account reset releases private rename draft and return-focus reference", async () => {
  const { createAppNavigationSession } =
    await import("../web/features/app-navigation/controller");
  const timer = manualClock();
  let current = me({ books: [room("aaaaaa", { title: "Private A title" })] });
  const personal = createPersonalSession(homeApi({ me: async () => current }), {
    clock: timer.clock,
  });
  await personal.refresh();
  const rooms = createRoomsSession(personal, timer.clock),
    controller = createAppNavigationSession(personal, rooms, {
      navigate: () => {},
      home: () => {},
      archived: () => {},
      rename: async () => ({ ok: true }),
    });
  const trigger = { isConnected: true } as HTMLElement;
  controller.syncPath("https://vb.test/b/aaaaaa/");
  controller.openMenu("aaaaaa", trigger, { x: 10, y: 20 });
  expect(get(controller.state).menu).toEqual({ id: "aaaaaa", x: 10, y: 20 });
  controller.askRename("aaaaaa");
  expect(get(controller.state).menu).toBeNull();
  expect(get(controller.state).renameDraft).toBe("Private A title");
  expect(controller.returnFocus(null)).toBe(trigger);
  current = me({ email: "b@test.com" });
  personal.acceptIdentity(current.email);
  expect(get(controller.state).renameDraft).toBe("");
  expect(controller.returnFocus(null)).toBe(null);
  controller.dispose();
  rooms.dispose();
  personal.dispose();
});

test("Edit room on a room that is not open opens it, then its dialog (Gimenes #6163)", async () => {
  const { createAppNavigationSession } =
    await import("../web/features/app-navigation/controller");
  const timer = manualClock();
  const current = me({
    books: [room("aaaaaa", { title: "A" }), room("bbbbbb", { title: "B" })],
  });
  const personal = createPersonalSession(homeApi({ me: async () => current }), {
    clock: timer.clock,
  });
  await personal.refresh();
  const went: unknown[] = [];
  const rooms = createRoomsSession(personal, timer.clock),
    controller = createAppNavigationSession(personal, rooms, {
      navigate: (target) => went.push(target),
      home: () => {},
      archived: () => {},
      rename: async () => ({ ok: true }),
    });
  controller.syncPath("https://vb.test/b/aaaaaa/");
  controller.askRename("bbbbbb");
  expect(went).toEqual([{ roomId: "bbbbbb" }]);
  expect(get(controller.state).renameId).toBeNull();
  controller.syncPath("https://vb.test/b/bbbbbb/");
  expect(get(controller.state).renameId).toBe("bbbbbb");
  expect(get(controller.state).renameDraft).toBe("B");
  controller.dispose();
  rooms.dispose();
  personal.dispose();
});

test("a room's tooltip lists the three signals in their order, then the cloud sandbox that has no mark", () => {
  const room = {
    id: "r1",
    last_human_id: 9,
    last_agent_id: 12,
    read_id: 4,
    busy_until: 2_000,
    sandboxes_running: 1,
  } as never;
  expect(roomStatus(room, 0, 2, 1_000, "en")).toEqual([
    "2 waiting for you",
    "new messages from people",
    "an agent is working here",
    "cloud sandbox running",
  ]);
  expect(
    roomStatus(
      { ...(room as object), last_human_id: 3 } as never,
      0,
      0,
      3_000,
      "pt",
    ),
  ).toEqual(["só agents escreveram", "sandbox na nuvem rodando"]);
});

test("phone triage groups waits by room: a blocked Claude first, then the newest ask", () => {
  const wait = (book_id: string, ref: string, ts: number) => ({
    book_id,
    room: book_id.toUpperCase(),
    ref,
    thread: "main",
    topic: null,
    author: "a@x.dev",
    author_name: null,
    text: ref,
    ts,
  });
  const groups = waitGroups([
    wait("news", "m1", 50),
    wait("news", "t2", 90),
    wait("calm", "m3", 10),
    wait("blocked", "m4", 5),
    wait("blocked", "a5", 1),
  ]);
  expect(groups.map((g) => [g.roomId, g.blocked])).toEqual([
    ["blocked", true],
    ["news", false],
    ["calm", false],
  ]);
  expect(groups[0]?.waits.map((w) => w.ref)).toEqual(["a5", "m4"]);
  expect(groups[1]?.waits.map((w) => w.ref)).toEqual(["t2", "m1"]);
  expect(groups[0]?.title).toBe("BLOCKED");
});

test("home rows: wait text is one plain line and every wait has a filter kind", () => {
  expect(
    plainWaitText(
      "@gimenes spike do **app** pronto: PR https://github.com/eitri-tech/eitri-shopping-monte-carlo/pull/689\n\nolha `?t=epic`",
    ),
  ).toBe(
    "spike do app pronto: PR github.com/eitri-tech/eitri-shopp… olha ?t=epic",
  );
  expect(
    plainWaitText("⏸ Seu Claude pede permissão: Bash · npx wrangler deploy"),
  ).toBe("Bash · npx wrangler deploy");
  expect(plainWaitText("veja [o doc](#m12) e https://chat.decocms.com/")).toBe(
    "veja o doc e chat.decocms.com",
  );
  const base = {
    book_id: "r",
    room: "R",
    thread: "main",
    topic: null,
    author: "a@x",
    author_name: "A",
    text: "t",
    ts: 1,
  };
  expect(
    ["a1", "b2", "m3", "t4"].map((ref) => waitKind({ ...base, ref })),
  ).toEqual(["claude", "claude", "asks", "reviews"]);
});

const deskWait = (ref: string, ts: number) => ({
  book_id: "aaaaaa",
  room: "Room",
  ref,
  thread: "main",
  topic: null,
  author: "ana@test.com",
  author_name: "Ana",
  text: "Ask " + ref,
  ts,
});
test("desk hand: your Claude first, then asks, then reviews, newest first", () => {
  const order = byImportance([
    deskWait("t1", 50),
    deskWait("m2", 10),
    deskWait("a3", 5),
    deskWait("m4", 40),
    deskWait("b5", 30),
  ]).map((wait) => wait.ref);
  expect(order).toEqual(["b5", "a3", "m4", "m2", "t1"]);
});
test("desk hand: the fan is odd and at most seven", () => {
  expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 12].map(fanSize)).toEqual([
    0, 1, 1, 3, 3, 5, 5, 7, 7, 7,
  ]);
});
test("desk hand: the middle card leads, the rest alternate right and left", () => {
  expect([0, 1, 2, 3, 4, 5, 6].map(fanSlot)).toEqual([0, 1, -1, 2, -2, 3, -3]);
  expect(fanClasses(0, 9)).toContain("z-20");
  expect(fanClasses(1, 9)).toContain("translate-x-[46px]");
  expect(fanClasses(2, 9)).toContain("translate-x-[-46px]");
  // Beyond the seventh, a card waits hidden behind the fan (the grid shows it).
  expect(fanClasses(7, 9)).toContain("opacity-0");
  expect(inFan(6, 9, false)).toBe(true);
  expect(inFan(7, 9, false)).toBe(false);
  // Four waits fan three: the fourth stays behind.
  expect(inFan(3, 4, false)).toBe(false);
  // A phone piles five.
  expect(inFan(4, 9, true)).toBe(true);
  expect(inFan(5, 9, true)).toBe(false);
});
test("DMs: every conversation you've had is listed, named from your rooms' people, newest first", () => {
  const value = me({
    books: [
      room("aaaaaa"),
      room("dm00000000000000000001", {
        dm: 1,
        members: "me@test.com,ana@test.com",
        updated_at: 50,
      }),
      room("dm00000000000000000002", {
        dm: 1,
        members: "me@test.com,stranger@test.com",
        updated_at: 90,
      }),
    ],
    people: [
      { email: "ana@test.com", name: "Ana", avatar: 3, rooms: ["Room aaaaaa"] },
    ],
  });
  const dms = dmEntries(value)!;
  expect(dms.self.self).toBe(true);
  expect(dms.talked.map((dm) => [dm.email, dm.name])).toEqual([
    ["stranger@test.com", "stranger@test.com"],
    ["ana@test.com", "Ana"],
  ]);
  expect(dms.talked[1]!.version).toBe(3);
  expect("untalked" in dms).toBe(false);
});
test("a group conversation is listed with the DMs (its other people, newest first), never with the rooms", () => {
  const value = me({
    books: [
      room("aaaaaaaaaaaa"),
      room("bbbbbbbbbbbb", {
        group: 1,
        title: "Me, Ana e Bia",
        members: "me@test.com,ana@test.com,bia@test.com",
        updated_at: 50,
      }),
      room("cccccccccccc", {
        group: 1,
        members: "me@test.com,bia@test.com,caio@test.com",
        updated_at: 90,
      }),
    ],
    people: [
      { email: "ana@test.com", name: "Ana", avatar: 3, rooms: ["Room aaaaaa"] },
    ],
  });
  expect(roomsOnly(value.books).map((r) => r.id)).toEqual(["aaaaaaaaaaaa"]);
  expect(
    groupEntries(value).map((g) => [g.room.id, g.others.map((p) => p.name)]),
  ).toEqual([
    ["cccccccccccc", ["bia@test.com", "caio@test.com"]],
    ["bbbbbbbbbbbb", ["Ana", "bia@test.com"]],
  ]);
  expect(isGroupRoom(value, "bbbbbbbbbbbb")).toBe(true);
  expect(isGroupRoom(value, "aaaaaaaaaaaa")).toBe(false);
  // The open group draws with a DM's layout: the browser marks its room from /api/me (the socket does not say it).
  expect(isConversationRoom(value, "bbbbbbbbbbbb")).toBe(true);
  expect(isConversationRoom(value, "dm00000000000000000001")).toBe(true);
  expect(isConversationRoom(value, "aaaaaaaaaaaa")).toBe(false);
  const open = { id: "bbbbbbbbbbbb", book: { title: "Me, Ana e Bia" } };
  const marked = markGroup(open, value);
  expect(isGroupBook(marked.book)).toBe(true);
  expect(markGroup(marked, value)).toBe(marked);
  const plain = { id: "aaaaaaaaaaaa", book: { title: "Room" } };
  expect(markGroup(plain, value)).toBe(plain);
  expect(isGroupBook(markGroup(marked, null).book)).toBe(false);
});
test("the rail's DMs: unread by message ids, or by the counts (an alert's number comes before /api/me has the message)", () => {
  const dm = (id: string, extra = {}) =>
    room(id, { dm: 1, members: "me@test.com,ana@test.com", ...extra });
  const value = me({
    books: [
      dm("dm00000000000000000001", { last_human_id: 4, read_id: 3 }),
      dm("dm00000000000000000002", { last_human_id: 4, read_id: 4 }),
      dm("dm00000000000000000003", { last_human_id: 4, read_id: 4 }),
    ],
    counts: { dm00000000000000000002: { main: 1 } },
  });
  expect(unreadDms(value, {}, null).map((e) => [e.room.id, e.count])).toEqual([
    ["dm00000000000000000001", 1],
    ["dm00000000000000000002", 1],
  ]);
  // The open DM is never on the rail.
  expect(
    unreadDms(value, {}, "dm00000000000000000002").map((e) => e.room.id),
  ).toEqual(["dm00000000000000000001"]);
});
test("the rail's DMs: your own (Você) only for your agents' news, never while open, gone once read", () => {
  const own = (extra = {}) =>
    me({
      books: [
        room("dm000000000000000000aa", {
          dm: 1,
          members: "me@test.com",
          updated_at: 90,
          ...extra,
        }),
        room("dm00000000000000000001", {
          dm: 1,
          members: "me@test.com,ana@test.com",
          last_human_id: 4,
          read_id: 3,
          updated_at: 50,
        }),
      ],
      // Every line of your agents is unread for you (u rows): not enough to bring Você up.
      counts: { dm000000000000000000aa: { main: 1 } },
    });
  const ids = (value: ReturnType<typeof me>, current: string | null = null) =>
    unreadDms(value, {}, current).map((e) => [e.room.id, e.count]);
  // A routine line of your agent: Você stays off the rail.
  expect(ids(own({ last_agent_id: 7, read_id: 5 }))).toEqual([
    ["dm00000000000000000001", 1],
  ]);
  // A done post or a reply to you (last_news_id) past what you read: Você is there, newest first.
  expect(ids(own({ last_agent_id: 7, last_news_id: 6, read_id: 5 }))).toEqual([
    ["dm000000000000000000aa", 2],
    ["dm00000000000000000001", 1],
  ]);
  // Not while it is the open DM.
  expect(
    ids(
      own({ last_agent_id: 7, last_news_id: 6, read_id: 5 }),
      "dm000000000000000000aa",
    ),
  ).toEqual([["dm00000000000000000001", 1]]);
  // Read (on the server, or seen here): gone, even with a routine line after it.
  expect(ids(own({ last_agent_id: 7, last_news_id: 6, read_id: 6 }))).toEqual([
    ["dm00000000000000000001", 1],
  ]);
  expect(
    unreadDms(
      own({ last_agent_id: 6, last_news_id: 6, read_id: 5 }),
      {
        dm000000000000000000aa: 6,
      },
      null,
    ).map((e) => e.room.id),
  ).toEqual(["dm00000000000000000001"]);
  // Its entry is your own (RailDm names it "Você"/"You", not with your name).
  expect(unreadDms(own({ last_news_id: 6 }), {}, null)[0]!.self).toBe(true);
});
test("a person's picture URL always carries its version; none without one", () => {
  expect(avatarUrl("ana@test.com", 3)).toBe("/api/avatar/ana%40test.com?v=3");
  expect(avatarUrl("ana@test.com", null)).toBeUndefined();
  expect(avatarUrl("ana@test.com", 0)).toBeUndefined();
});
test("an email names one picture and one face whatever its case or spaces", () => {
  expect(avatarKey(" Ana@Test.COM ")).toBe("ana@test.com");
  expect(avatarUrl("Ana@Test.com", 3)).toBe(avatarUrl("ana@test.com", 3));
});
test("a bot's line asks for its picture in one way: webhook by agent id, channel bot by the id in its email", () => {
  const hook = {
    agent_kind: "webhook",
    agent_id: "a/b",
    author: "hook-x@webhook.invalid",
  };
  expect(botAvatarUrl("r1", hook)).toBe("/api/books/r1/hook-avatar/a%2Fb");
  expect(botAvatarUrl("r1", hook, 5)).toBe(
    "/api/books/r1/hook-avatar/a%2Fb?v=5",
  );
  expect(botAvatarUrl("r1", { agent_kind: "webhook", author: "x" })).toBeNull();
  const id = "0123456789abcdef";
  const bot = { agent_kind: "channel", author: `bot-${id}@channel.invalid` };
  expect(botAvatarUrl("r1", bot)).toBe(`/api/books/r1/bot-avatar/${id}`);
  expect(
    botAvatarUrl("r1", { agent_kind: "channel", author: "ana@test.com" }),
  ).toBeNull();
  expect(
    botAvatarUrl("r1", { agent_kind: "claude", author: "ana@test.com" }),
  ).toBeNull();
});
test("a DM peer you share no room with still gets their name and picture from the DM row", () => {
  const value = me({
    books: [
      room("dm00000000000000000003", {
        dm: 1,
        title: "Me · Bia",
        members: "me@test.com,bia@test.com",
        peer_name: "Bia",
        peer_avatar: 5,
      }),
    ],
  });
  const [bia] = dmEntries(value)!.talked;
  expect([bia!.name, bia!.version]).toEqual(["Bia", 5]);
  expect(personVersion(value, "bia@test.com")).toBe(5);
  // Lists across rooms name a DM after the other person, yours after you.
  expect(roomLabel(value, "dm00000000000000000003", "Me · Bia", "en")).toBe(
    "Bia",
  );
  expect(roomLabel(value, value.dm, "Me", "en")).toBe("You");
  expect(roomLabel(value, "aaaaaa", "Room aaaaaa", "en")).toBe("Room aaaaaa");
});
test("one version rule: yours is your own; anyone else's is the newest any source knows", () => {
  const value = me({
    avatar: 2,
    people: [{ email: "ana@test.com", name: "Ana", avatar: 4, rooms: [] }],
    friends: [
      {
        email: "ana@test.com",
        name: "Ana",
        avatar: 9,
        joined: 1,
        shared: 1,
        dm: "dm00000000000000000004",
      },
    ],
  });
  expect(personVersion(value, "ana@test.com")).toBe(9);
  const scene = (avatars: Record<string, number>) =>
    ({ avatars }) as unknown as Room;
  // The room knows an older picture than your home: the newer wins, both ways.
  expect(
    roomAvatarVersion(scene({ "ana@test.com": 6 }), value, "ana@test.com"),
  ).toBe(9);
  expect(
    roomAvatarVersion(scene({ "ana@test.com": 12 }), value, "ana@test.com"),
  ).toBe(12);
  expect(roomAvatarVersion(null, value, "ana@test.com")).toBe(9);
  expect(
    roomAvatarVersion(scene({}), value, "nobody@test.com"),
  ).toBeUndefined();
  // Yours is always me.avatar, whatever the room says.
  expect(
    roomAvatarVersion(scene({ "me@test.com": 99 }), value, "me@test.com"),
  ).toBe(2);
});
test("person lookups keep source order and use the current account snapshot", () => {
  const email = "ana@test.com";
  const friend = {
    email,
    name: "Ana from contacts",
    avatar: 12,
    joined: 1,
    shared: 1,
    dm: "dm00000000000000000004",
  };
  const initial = me({
    people: [{ email, name: "Ana from rooms", avatar: 4, rooms: [] }],
    friends: [friend],
  });
  expect([personName(initial, email), personVersion(initial, email)]).toEqual([
    "Ana from rooms",
    12,
  ]);

  const updated = {
    ...initial,
    people: [],
    friends: [{ ...friend, name: "Ana updated", avatar: 20 }],
  };
  expect([personName(updated, email), personVersion(updated, email)]).toEqual([
    "Ana updated",
    20,
  ]);
  expect([personName(initial, email), personVersion(initial, email)]).toEqual([
    "Ana from rooms",
    12,
  ]);

  const otherAccount = me({ email: "other@test.com" });
  expect(personName(otherAccount, email)).toBe(email);
  expect(personVersion(otherAccount, email)).toBeUndefined();
});
test("a DM's peer: you only in your own DM, never your face for someone else's", () => {
  const dm = (members: string[], isDm = true) =>
    ({ me: "me@test.com", members, book: { dm: isDm } }) as unknown as Room;
  expect(dmPeer(dm(["me@test.com"]))).toBe("me@test.com");
  expect(dmPeer(dm(["me@test.com", "ana@test.com"]))).toBe("ana@test.com");
  expect(dmPeer(dm([]))).toBeUndefined();
  expect(dmPeer(dm(["me@test.com", "ana@test.com"], false))).toBeNull();
});
test("your own DM is titled in the app's language, not the room's; other rooms keep the server's title", () => {
  const own = {
    me: "me@test.com",
    members: ["me@test.com"],
    book: { title: "Você", dm: true },
  };
  expect(titleOwnDm(own, "en").book.title).toBe("You");
  expect(titleOwnDm(own, "pt")).toBe(own);
  const pair = { ...own, members: ["me@test.com", "ana@test.com"] };
  expect(
    titleOwnDm({ ...pair, book: { title: "Ana", dm: true } }, "en").book.title,
  ).toBe("Ana");
  const solo = { ...own, book: { title: "Você", dm: false } };
  expect(titleOwnDm(solo, "en")).toBe(solo);
});
test("new message search: people from your rooms, then connections, accents ignored, never yourself", () => {
  const value = me({
    people: [
      {
        email: "joao@test.com",
        name: "João Silva",
        avatar: null,
        rooms: ["X"],
      },
      { email: "me@test.com", name: "Me", avatar: null, rooms: ["X"] },
    ],
    friends: [
      {
        email: "old@test.com",
        name: "Old Friend",
        avatar: null,
        joined: 1,
        shared: 0,
        dm: "dm00000000000000000003",
      },
      {
        email: "joao@test.com",
        name: "João Silva",
        avatar: null,
        joined: 1,
        shared: 1,
        dm: "dm00000000000000000004",
      },
    ],
  });
  const list = contacts(value);
  expect(list.map((person) => person.email)).toEqual([
    "joao@test.com",
    "old@test.com",
  ]);
  expect(matchContacts(list, "joao si").map((p) => p.email)).toEqual([
    "joao@test.com",
  ]);
  expect(matchContacts(list, "nobody")).toEqual([]);
  expect(matchContacts(list, "")).toHaveLength(2);
});

test("the tab's name starts with the Inbox count, and stays plain when the Inbox is empty", () => {
  expect(tabTitle("", 0)).toBe("deco.chat");
  expect(tabTitle("Sala", 0)).toBe("Sala · deco.chat");
  expect(tabTitle("Sala", 3)).toBe("(3) Sala · deco.chat");
  expect(tabTitle("", 150)).toBe("(99+) deco.chat");
});

test('the Inbox lists your own DM ("Você") like any other DM once something was written there', async () => {
  const { inboxDms } = await import("../web/features/home/model");
  const own = "dm000000000000000000aa";
  const bia = room(`dm${"b".repeat(20)}`, {
    dm: 1,
    updated_at: 50,
    members: "me@test.com,bia@test.com",
  });
  // Never written: no stand-in row.
  expect(
    inboxDms(me({ books: [room(), bia] })).map((dm) => dm.room.id),
  ).toEqual([bia.id]);
  expect(
    inboxDms(
      me({
        books: [room(), bia, room(own, { dm: 1, members: "me@test.com" })],
      }),
    ).map((dm) => dm.room.id),
  ).toEqual([bia.id]);
  // Written: listed, as yours ("Você").
  const dms = inboxDms(
    me({
      books: [
        room(),
        bia,
        room(own, {
          dm: 1,
          members: "me@test.com",
          updated_at: 80,
          last_text: "lembrar do deploy",
        }),
      ],
    }),
  );
  expect(dms.map((dm) => [dm.room.id, dm.self])).toEqual([
    [own, true],
    [bia.id, false],
  ]);
  expect(inboxDms(null)).toEqual([]);
});

test("the phone's chat list: unread first, then newest, and who wrote the preview", async () => {
  const { chatList, lastLine } = await import("../web/features/home/model");
  const a = room("aaaaaa", {
    updated_at: 100,
    last_by: "me@test.com",
    last_text: "**Oi** [site](https://x.com)",
  });
  const b = room("bbbbbb", {
    updated_at: 300,
    last_by: "ana@test.com",
    last_by_name: "Ana Souza",
    last_text: "Pronto",
  });
  const c = room("cccccc", {
    updated_at: 200,
    last_by: "me@test.com",
    last_agent: 1,
    last_text: "Subi o PR",
  });
  const d = room("dddddd", {
    updated_at: 50,
    last_by: "ai",
    last_agent_id: 7,
    last_text: "Lembrete",
  });
  const e = room("eeeeee", { updated_at: 80, summary: "Sobre o site" });
  const account = me({ books: [a, b, c, d, e] });
  expect(chatList(account).map((row) => row.room.id)).toEqual([
    "dddddd",
    "bbbbbb",
    "cccccc",
    "aaaaaa",
    "eeeeee",
  ]);
  expect(chatList(account, { dddddd: 7 }).map((row) => row.room.id)).toEqual([
    "bbbbbb",
    "cccccc",
    "aaaaaa",
    "eeeeee",
    "dddddd",
  ]);
  expect(lastLine(a, account, "pt")).toBe("Você: Oi site");
  expect(lastLine(b, account, "en")).toBe("Ana: Pronto");
  expect(lastLine(c, account, "pt")).toBe("Claude: Subi o PR");
  expect(lastLine(d, account, "pt")).toBe("chat: Lembrete");
  // No stored line yet (a room from before): its summary.
  expect(lastLine(e, account, "pt")).toBe("Sobre o site");
  // A DM leaves out the other person's name: the row is theirs.
  expect(
    lastLine(b, account, "pt", {
      email: "ana@test.com",
      name: "Ana",
      room: b,
      self: false,
    }),
  ).toBe("Pronto");
});

const artifactFile = (id: string, name: string, ts = 1) => ({
  id,
  name,
  type: name.endsWith(".html") ? "text/html" : "application/pdf",
  size: 10,
  author: "a@test.com",
  ts,
});
const artifactMessage = (
  id: number,
  text: string,
  files?: ReturnType<typeof artifactFile>[],
) => ({ id, thread: "e", author: "b@test.com", ts: id, text, files });

test("mark as read clears the room's dot and waits at once and brings both back when the server refuses", async () => {
  const timer = manualClock(),
    ack = deferred<{ ok: true }>();
  const wait = deskWait("m7", 1) as unknown as ReturnType<
    typeof me
  >["waits"][number];
  const personal = createPersonalSession(
    homeApi({
      me: async () =>
        me({
          books: [room("aaaaaa", { last_human_id: 9 })],
          waits: [wait],
        }),
      read: () => ack.promise,
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const rooms = createRoomsSession(personal, timer.clock),
    request = rooms.read("aaaaaa");
  expect(get(personal.state).me?.waits).toEqual([]);
  expect(get(personal.state).seen.aaaaaa).toBe(9);
  ack.reject(Object.assign(Error("forbidden"), { status: 403 }));
  await request;
  await settle();
  expect(get(personal.state).me?.waits).toEqual([wait]);
  expect(get(personal.state).seen.aaaaaa).toBeUndefined();
  rooms.dispose();
  personal.dispose();
});
test("a lost mark-as-read keeps the room read until the server's copy says otherwise", async () => {
  const timer = manualClock(),
    ack = deferred<{ ok: true }>();
  const wait = deskWait("m7", 1) as unknown as ReturnType<
    typeof me
  >["waits"][number];
  const personal = createPersonalSession(
    homeApi({
      me: async () =>
        me({
          books: [room("aaaaaa", { last_human_id: 9 })],
          waits: [wait],
        }),
      read: () => ack.promise,
    }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const rooms = createRoomsSession(personal, timer.clock),
    request = rooms.read("aaaaaa");
  ack.reject(Error("network"));
  await request;
  await settle();
  expect(get(personal.state).me?.waits).toEqual([]);
  expect(get(personal.state).seen.aaaaaa).toBe(9);
  // A read that began after the answer is the truth: the server still has the wait.
  await personal.refresh();
  expect(get(personal.state).me?.waits).toEqual([wait]);
  rooms.dispose();
  personal.dispose();
});

test("Favoritos: the starred rooms, in the order of the stars; a star on this screen wins until /api/me has it", async () => {
  const { favoriteRooms, isFavorite } =
    await import("../web/features/home/model");
  const { room } = await import("./home-fixtures");
  const books = [
    room("aaaaaa", { favorite_at: 30 }),
    room("bbbbbb"),
    room("cccccc", { favorite_at: 10 }),
    room("dddddd", { favorite_at: 20, dm: 1 }),
  ];
  expect(favoriteRooms(books).map((r) => r.id)).toEqual(["cccccc", "aaaaaa"]);
  expect(
    favoriteRooms(books, { bbbbbb: 40, cccccc: null }).map((r) => r.id),
  ).toEqual(["aaaaaa", "bbbbbb"]);
  expect(isFavorite(books[1]!, { bbbbbb: 40 })).toBe(true);
  expect(isFavorite(books[0]!)).toBe(true);
});

test("Favoritos keeps a new star until the room list confirms the write", async () => {
  const timer = manualClock();
  let books = [room("aaaaaa"), room("bbbbbb")];
  const personal = createPersonalSession(
    homeApi({ me: async () => me({ books }) }),
    { clock: timer.clock },
  );
  await personal.refresh();
  const rooms = createRoomsSession(personal, timer.clock);
  const first = rooms.favorite("bbbbbb", true);
  const second = rooms.favorite("aaaaaa", true);
  await Promise.all([first, second]);
  await settle();
  const pending = get(rooms.starred);
  expect(pending.bbbbbb).toBeGreaterThan(0);
  expect(pending.aaaaaa).toBeGreaterThan(pending.bbbbbb!);
  books = [
    room("aaaaaa", { favorite_at: 20 }),
    room("bbbbbb", { favorite_at: 10 }),
  ];
  await personal.refresh();
  expect(get(rooms.starred)).toEqual({});
  rooms.dispose();
  personal.dispose();
});

test("a room opened from the Home's list is `?inbox=1`: it round-trips, a move in that room and thread keeps it, another thread or ↗ leaves the list", () => {
  const opened = { roomId: "aaaaaa", thread: "e1", inbox: true };
  expect(targetHref(opened)).toBe("/b/aaaaaa?t=e1&inbox=1");
  const route = applicationRoute(`https://vb.test${targetHref(opened)}`);
  expect(route).toMatchObject({ kind: "room", target: opened });
  expect(listPage(route)).toBe(true);
  expect(listPage({ kind: "home" })).toBe(true);
  expect(listPage(applicationRoute("https://vb.test/b/aaaaaa?t=e1"))).toBe(
    false,
  );
  // A message, a file, the doc of the same thread: still beside the list (and the flag reaches its href).
  const jump = keepListFlag(route, {
    roomId: "aaaaaa",
    thread: "e1",
    messageId: 7,
  });
  expect(targetHref(jump)).toBe("/b/aaaaaa?t=e1&inbox=1#m7");
  expect(
    keepListFlag(route, { roomId: "aaaaaa", thread: "e1", document: true })
      .inbox,
  ).toBe(true);
  // Another thread, another room, or ↗ (inbox: false on purpose): the list is left.
  expect(
    keepListFlag(route, { roomId: "aaaaaa", thread: "e2" }).inbox,
  ).toBeUndefined();
  expect(
    keepListFlag(route, { roomId: "bbbbbb", thread: "e1" }).inbox,
  ).toBeUndefined();
  expect(
    targetHref(
      keepListFlag(route, { roomId: "aaaaaa", thread: "e1", inbox: false }),
    ),
  ).toBe("/b/aaaaaa?t=e1");
  // From a room that the list did not open, nothing is added.
  expect(
    keepListFlag(applicationRoute("https://vb.test/b/aaaaaa?t=e1"), {
      roomId: "aaaaaa",
      thread: "e1",
    }).inbox,
  ).toBeUndefined();
  // Between the list and what it opened there is no room transition (the list stays); into a room there is.
  expect(roomTransition({ kind: "home" }, route)).toBe(false);
  expect(
    roomTransition(route, applicationRoute("https://vb.test/b/bbbbbb?inbox=1")),
  ).toBe(false);
  expect(
    roomTransition(
      { kind: "home" },
      applicationRoute("https://vb.test/b/aaaaaa"),
    ),
  ).toBe(true);
});
