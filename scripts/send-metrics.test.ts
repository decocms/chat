import { expect, test } from "bun:test";
import { get } from "svelte/store";
import {
  CONFIRM_MS,
  newestSends,
  quantile,
  sendAlert,
  sendHealth,
  sendHours,
  sendTrouble,
} from "../shared/sendMetrics";
import { SendRecord, SendReportBody } from "../shared/schemas";
import {
  createSendRecorder,
  type SendEnvironment,
  type SendRecorder,
} from "../web/features/composer/sendMetrics";
import {
  createComposerDrafts,
  sendAnswer,
} from "../web/features/composer/drafts";
import type { ClientClock } from "../web/lib/client/clock";
import type { Message, Room } from "../shared/room";
import type { CommandOutcome, RoomCommand } from "../shared/commands";

const SID = "send-0001";
/** The HTTP path's answer when the Worker did not answer (ws-me-dataflow/dataflow.ts). */
const noAnswer = (transport: string): CommandOutcome =>
  Object.assign({ ok: false as const, error: "offline" }, { transport });
const rec = (patch: Partial<SendRecord> = {}): SendRecord => ({
  sid: SID,
  v: 1,
  book: "room01",
  at: 0,
  ws: "open",
  online: true,
  hidden: false,
  rpc: "ok",
  rpc_ms: 100,
  copy_ms: 50,
  confirm_ms: 150,
  outcome: "confirmed",
  attempts: 1,
  clicks: 0,
  ...patch,
});
const many = (n: number, patch: Partial<SendRecord> = {}, from = 0) =>
  Array.from({ length: n }, (_, i) =>
    rec({ sid: `send-${String(from + i).padStart(4, "0")}`, ...patch }),
  );

test("quantile: nearest rank, any order, null without values", () => {
  expect(quantile([], 0.5)).toBe(null);
  expect(quantile([7], 0.95)).toBe(7);
  const values = Array.from({ length: 100 }, (_, i) => 100 - i); // 100..1
  expect(quantile(values, 0.5)).toBe(50);
  expect(quantile(values, 0.95)).toBe(95);
  expect(quantile([1, 2, 3, 4], 0.5)).toBe(2);
});

test("newestSends: the copy with the highest v wins, a tie goes to the later row", () => {
  const rows = [
    { ts: 1, rec: rec({ v: 2, outcome: "pending", rpc: "pending" }) },
    { ts: 2, rec: rec({ v: 5 }) },
    { ts: 3, rec: rec({ v: 3, outcome: "unconfirmed" }) },
    { ts: 4, rec: rec({ sid: "send-0002", v: 1, clicks: 0 }) },
    { ts: 5, rec: rec({ sid: "send-0002", v: 1, clicks: 1 }) },
  ];
  const out = newestSends(rows);
  expect(out.map((r) => [r.rec.sid, r.rec.v, r.rec.clicks])).toEqual([
    [SID, 5, 0],
    ["send-0002", 1, 1],
  ]);
});

test("sendTrouble: each phase, and a copy in time clears the command's trouble", () => {
  expect(sendTrouble(rec())).toMatchObject({ bad: false });
  // The command never answered (lost, or still pending at the newest copy).
  expect(
    sendTrouble(rec({ rpc: "lost", confirm_ms: undefined, outcome: "failed" })),
  ).toMatchObject({ noAnswer: true, noConfirm: false, bad: true });
  expect(
    sendTrouble(
      rec({ rpc: "pending", confirm_ms: undefined, outcome: "pending" }),
    ),
  ).toMatchObject({ noAnswer: true, bad: true });
  // The copy came before the (late or lost) answer, in time: the person saw it arrive.
  expect(sendTrouble(rec({ rpc: "pending", confirm_ms: 300 }))).toMatchObject({
    bad: false,
  });
  // Answered ok, but the copy did not come in time (never, or late).
  expect(
    sendTrouble(rec({ confirm_ms: undefined, outcome: "unconfirmed" })),
  ).toMatchObject({ noConfirm: true, noAnswer: false, bad: true });
  expect(sendTrouble(rec({ confirm_ms: CONFIRM_MS + 1 }))).toMatchObject({
    noConfirm: true,
  });
  expect(sendTrouble(rec({ confirm_ms: CONFIRM_MS }))).toMatchObject({
    bad: false,
  });
  // Sent twice: retried, even when it ended confirmed.
  expect(sendTrouble(rec({ attempts: 2 }))).toMatchObject({
    retried: true,
    bad: true,
  });
  // The room said no: refused, not slowness.
  expect(
    sendTrouble(
      rec({ rpc: "refused", confirm_ms: undefined, outcome: "failed" }),
    ),
  ).toMatchObject({ refused: true, bad: false });
});

test("sendHealth: counts each send once, its rate and the quantiles per phase", () => {
  const records = [
    ...many(16, {}, 0).map((r, i) => ({
      ...r,
      rpc_ms: 100 + i,
      confirm_ms: 200 + i,
    })),
    rec({
      sid: "send-0100",
      rpc: "lost",
      rpc_ms: 9000,
      err: "timeout",
      confirm_ms: undefined,
      copy_ms: undefined,
      outcome: "failed",
    }),
    rec({
      sid: "send-0101",
      confirm_ms: undefined,
      copy_ms: undefined,
      outcome: "unconfirmed",
    }),
    // Retried and late: one bad send, not two.
    rec({ sid: "send-0102", attempts: 2, clicks: 1, confirm_ms: 25_000 }),
    rec({
      sid: "send-0103",
      rpc: "refused",
      err: "blocked",
      confirm_ms: undefined,
      copy_ms: undefined,
      outcome: "failed",
    }),
    // Never sent (removed before a command left): not a send.
    rec({
      sid: "send-0104",
      attempts: 0,
      rpc: "pending",
      outcome: "discarded",
      rpc_ms: undefined,
      confirm_ms: undefined,
      copy_ms: undefined,
    }),
  ];
  const h = sendHealth(records, "2026-12-08T00:00:00.000Z");
  expect(h).toMatchObject({
    sends: 20,
    confirmed: 17,
    no_answer: 1,
    no_confirm: 2,
    retried: 1,
    refused: 1,
    bad: 3,
    bad_pct: 15,
  });
  // rpc: the answered commands only (the lost one is not a round trip): 100 four times, then 101..115.
  expect(h.rpc_ms.p50).toBe(106);
  expect(h.rpc_ms.p95).toBe(115);
  expect(h.confirm_ms.p95).toBe(25_000);
  expect(sendHealth([], "x")).toMatchObject({ sends: 0, bad_pct: null });
  expect(sendHealth([], "x").confirm_ms).toEqual({ p50: null, p95: null });
});

test("sendHours: 24 UTC hours, oldest first, each send in the hour of its newest copy", () => {
  const H = 3_600_000,
    now = Date.UTC(2026, 11, 8, 12, 30);
  const rows = [
    { ts: now - 10 * 60_000, rec: rec({ sid: "send-a001" }) },
    // Two copies across an hour: it counts once, in the newer hour.
    {
      ts: now - H,
      rec: rec({ sid: "send-a002", v: 1, outcome: "pending", rpc: "pending" }),
    },
    { ts: now - 5 * 60_000, rec: rec({ sid: "send-a002", v: 2 }) },
    {
      ts: now - 3 * H,
      rec: rec({
        sid: "send-a003",
        outcome: "unconfirmed",
        confirm_ms: undefined,
      }),
    },
    // Older than the window: left out.
    { ts: now - 30 * H, rec: rec({ sid: "send-a004" }) },
  ];
  const hours = sendHours(rows, now);
  expect(hours).toHaveLength(24);
  expect(hours[23].from).toBe("2026-12-08T12:00:00.000Z");
  expect(hours[0].from).toBe("2026-12-07T13:00:00.000Z");
  expect(hours[23]).toMatchObject({ sends: 2, bad: 0 });
  expect(hours[22].sends).toBe(0);
  expect(hours[20]).toMatchObject({ sends: 1, no_confirm: 1, bad_pct: 100 });
  expect(hours.reduce((n, h) => n + h.sends, 0)).toBe(3);
});

test("sendAlert: more than 5% bad with at least 20 sends", () => {
  expect(sendAlert({ sends: 19, bad: 19 })).toBe(false);
  expect(sendAlert({ sends: 20, bad: 1 })).toBe(false); // exactly 5%
  expect(sendAlert({ sends: 20, bad: 2 })).toBe(true);
  expect(sendAlert({ sends: 1000, bad: 50 })).toBe(false);
  expect(sendAlert({ sends: 1000, bad: 51 })).toBe(true);
  expect(sendAlert({ sends: 0, bad: 0 })).toBe(false);
});

test("SendReportBody: the schema the route and the beacon share; no message text", () => {
  expect(SendReportBody.safeParse({ sends: [rec()] }).success).toBe(true);
  expect(SendReportBody.safeParse({ sends: [] }).success).toBe(false);
  expect(SendReportBody.safeParse({ sends: many(51) }).success).toBe(false);
  expect(SendRecord.safeParse({ ...rec(), sid: "bad id!" }).success).toBe(
    false,
  );
  const parsed = SendRecord.parse({ ...rec(), text: "secret message" });
  expect("text" in parsed).toBe(false);
});

// ---- The browser's recorder ----

function fakeClock() {
  let next = 0;
  const jobs = new Map<number, { fn: () => void; at: number }>();
  let now = 1_000_000;
  const api: ClientClock = {
    schedule: (fn, ms) => {
      jobs.set(++next, { fn, at: now + ms });
      return next;
    },
    cancel: (ticket) => {
      jobs.delete(ticket as number);
    },
  };
  return {
    api,
    jobs,
    now: () => now,
    /** Moves time on and runs what is due, in order. */
    advance(ms: number) {
      now += ms;
      for (const [id, job] of [...jobs].sort((a, b) => a[1].at - b[1].at))
        if (job.at <= now && jobs.delete(id)) job.fn();
    },
  };
}
function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}
function recorderHarness(
  options: {
    storage?: ReturnType<typeof memoryStorage>;
    post?: boolean;
    beacon?: boolean;
  } = {},
) {
  const clock = fakeClock(),
    storage = options.storage ?? memoryStorage(),
    posts: SendRecord[][] = [],
    beacons: SendRecord[][] = [];
  const ctx = { ws: "open" as SendRecord["ws"], online: true, hidden: false };
  const env: SendEnvironment = {
    now: clock.now,
    clock: clock.api,
    storage,
    context: () => ({ ...ctx }),
    post: async (sends) => {
      posts.push(sends);
      return options.post ?? true;
    },
    beacon: (sends) => {
      beacons.push(sends);
      return options.beacon ?? true;
    },
  };
  const recorder = createSendRecorder(env);
  return { clock, storage, posts, beacons, ctx, env, recorder };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("recorder: a confirmed send goes once, with its context and each phase", async () => {
  const h = recorderHarness();
  h.ctx.ws = "connecting";
  const at = h.clock.now();
  h.clock.advance(5);
  h.recorder.request(SID, "room01", at);
  h.clock.advance(120);
  h.recorder.answer(SID, "ok");
  h.clock.advance(30);
  h.recorder.confirmed(SID);
  // Nothing goes before the send is over, then once after a short wait.
  expect(h.posts).toHaveLength(0);
  h.clock.advance(3000);
  await tick();
  expect(h.posts).toHaveLength(1);
  expect(h.posts[0]).toHaveLength(1);
  expect(h.posts[0][0]).toMatchObject({
    sid: SID,
    book: "room01",
    ws: "connecting",
    online: true,
    hidden: false,
    rpc: "ok",
    start_ms: 5,
    rpc_ms: 120,
    copy_ms: 30,
    confirm_ms: 155,
    outcome: "confirmed",
    attempts: 1,
    clicks: 0,
  });
  expect(SendRecord.safeParse(h.posts[0][0]).success).toBe(true);
  // Taken: a finished send leaves the device.
  expect(JSON.parse(h.storage.map.get("vb:sends")!)).toEqual([]);
  h.clock.advance(60_000);
  await tick();
  expect(h.posts).toHaveLength(1);
});

test("recorder: a lost command records its reason and HTTP status; the retry click and the late copy update it", async () => {
  const h = recorderHarness();
  h.recorder.request(SID, "room01", h.clock.now());
  h.clock.advance(800);
  h.recorder.answer(
    SID,
    ...sendAnswer("refused", noAnswer("http 502"), undefined),
  );
  h.recorder.failed(SID, "offline");
  h.clock.advance(3000);
  await tick();
  expect(h.posts.at(-1)![0]).toMatchObject({
    rpc: "lost",
    err: "http 502",
    status: 502,
    rpc_ms: 800,
    outcome: "failed",
  });
  h.recorder.click(SID);
  h.recorder.request(SID, "room01", h.posts[0][0].at);
  // The retry went out as pending first (it was ready): that post ends before the copy arrives.
  h.clock.advance(15_000);
  await tick();
  h.recorder.confirmed(SID);
  h.clock.advance(3000);
  await tick();
  const last = h.posts.at(-1)![0];
  expect(last).toMatchObject({
    outcome: "confirmed",
    attempts: 2,
    clicks: 1,
    rpc: "lost",
  });
  expect(last.v).toBeGreaterThan(h.posts[0][0].v);
  expect(sendTrouble(last)).toMatchObject({ noAnswer: true, retried: true });
});

test("recorder: a command with no answer in CONFIRM_MS goes as pending, before the end", async () => {
  const h = recorderHarness();
  h.recorder.request(SID, "room01", h.clock.now());
  h.clock.advance(CONFIRM_MS);
  h.clock.advance(3000);
  await tick();
  expect(h.posts).toHaveLength(1);
  expect(h.posts[0][0]).toMatchObject({
    rpc: "pending",
    rpc_ms: CONFIRM_MS,
    outcome: "pending",
  });
});

test("recorder: unconfirmed, and the page hidden sends what is in flight by beacon", async () => {
  const h = recorderHarness();
  h.recorder.request(SID, "room01", h.clock.now());
  h.recorder.answer(SID, "ok");
  h.recorder.failed(SID, "unconfirmed");
  h.recorder.request("send-0002", "room01", h.clock.now());
  h.recorder.hide();
  expect(h.beacons).toHaveLength(1);
  const by = Object.fromEntries(h.beacons[0].map((r) => [r.sid, r]));
  expect(by[SID]).toMatchObject({ outcome: "unconfirmed", rpc: "ok" });
  expect(by[SID].err).toBeUndefined();
  expect(by["send-0002"]).toMatchObject({
    outcome: "pending",
    rpc: "pending",
    bg: true,
  });
  // Queued by the browser: nothing is left to send, and a second hide sends nothing new.
  h.recorder.hide();
  expect(h.beacons).toHaveLength(1);
  h.clock.advance(3000);
  await tick();
  expect(h.posts).toHaveLength(0);
});

test("recorder: a failed post keeps the records (also across a reload) and tries again", async () => {
  const storage = memoryStorage();
  const h = recorderHarness({ storage, post: false, beacon: false });
  h.recorder.request(SID, "room01", h.clock.now());
  h.recorder.answer(SID, "ok");
  h.recorder.confirmed(SID);
  h.clock.advance(3000);
  await tick();
  expect(h.posts).toHaveLength(1);
  h.recorder.hide();
  expect(h.beacons).toHaveLength(1);
  // A send in flight at the reload: the next page sends it at once (that page may never finish it).
  h.recorder.request("send-0002", "room01", h.clock.now());
  const again = recorderHarness({ storage });
  again.clock.advance(3000);
  await tick();
  expect(again.posts).toHaveLength(1);
  expect(again.posts[0].map((r) => [r.sid, r.outcome]).sort()).toEqual([
    [SID, "confirmed"],
    ["send-0002", "pending"],
  ]);
  // The page that continues the send updates the same record.
  again.recorder.answer("send-0002", "ok");
  again.recorder.confirmed("send-0002");
  again.clock.advance(3000);
  await tick();
  expect(again.posts.at(-1)![0]).toMatchObject({
    sid: "send-0002",
    outcome: "confirmed",
  });
});

test("recorder: broken storage never breaks a send", async () => {
  const h = recorderHarness({
    storage: {
      map: new Map(),
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    },
  });
  h.recorder.request(SID, "room01", h.clock.now());
  h.recorder.answer(SID, "ok");
  h.recorder.confirmed(SID);
  h.clock.advance(3000);
  await tick();
  expect(h.posts[0][0]).toMatchObject({ outcome: "confirmed" });
});

test("sendAnswer: no socket and no answer from the Worker are lost for the metrics; the room's refusal stays refused", () => {
  expect(sendAnswer("ok", { ok: true }, undefined)).toEqual(["ok", undefined]);
  expect(
    sendAnswer("refused", { ok: false, error: "offline" }, undefined),
  ).toEqual(["lost", "offline"]);
  expect(sendAnswer("refused", undefined, new Error("offline"))).toEqual([
    "lost",
    "offline",
  ]);
  expect(sendAnswer("refused", noAnswer("network"), undefined)).toEqual([
    "lost",
    "network",
  ]);
  expect(
    sendAnswer("refused", { ok: false, error: "blocked" }, undefined),
  ).toEqual(["refused", "blocked"]);
  expect(
    sendAnswer("lost", { ok: false, error: "timeout" }, undefined),
  ).toEqual(["lost", "timeout"]);
});

// ---- The composer tells the recorder each phase ----

const message = (
  id: number,
  text: string,
  patch: Partial<Message> = {},
): Message => ({
  id,
  thread: "main",
  author: "me@test",
  kind: null,
  text,
  ts: id,
  ...patch,
});
const room = (messages: Message[] = [message(10, "before")]): Room => ({
  id: "abc123",
  me: "me@test",
  book: { title: "Room", owner: "me@test" },
  members: ["me@test"],
  names: {},
  online: [],
  typing: {},
  messages,
  epics: [],
  suggestions: [],
  polls: {},
});
function spyRecorder() {
  const calls: string[] = [];
  const recorder: SendRecorder = {
    request: (sid, book) => void calls.push(`request ${book}`),
    answer: (_sid, outcome, error) =>
      void calls.push(`answer ${outcome}${error ? ` ${error}` : ""}`),
    confirmed: () => void calls.push("confirmed"),
    failed: (_sid, error) => void calls.push(`failed ${error}`),
    click: () => void calls.push("click"),
    discard: () => void calls.push("discard"),
    hide: () => {},
    flush: async () => {},
  };
  return { calls, recorder };
}
function composer(outcomes: CommandOutcome[]) {
  const clock = fakeClock(),
    spy = spyRecorder(),
    drafts = createComposerDrafts(
      clock.api,
      undefined,
      undefined,
      spy.recorder,
    ),
    entry = drafts.entry({
      account: "me@test",
      roomId: "abc123",
      thread: "main",
    }),
    sent: Extract<RoomCommand, { t: "msg" }>[] = [];
  const request = async (command: RoomCommand) => {
    if (command.t === "msg") sent.push(command);
    return outcomes.shift() ?? { ok: true as const };
  };
  const upload = async () => {
    throw new Error("no upload");
  };
  entry.sync(room(), request, upload);
  const echo = (...rows: Message[]) => entry.sync(room(rows), request, upload);
  return { clock, spy, drafts, entry, sent, echo };
}

test("composer: submit, answer and the room's copy reach the recorder", async () => {
  const h = composer([{ ok: true }]);
  h.entry.edit("hello");
  await h.entry.submit();
  h.echo(message(11, "hello", { client_id: h.sent[0].client_id }));
  expect(h.spy.calls).toEqual(["request abc123", "answer ok", "confirmed"]);
  h.drafts.dispose();
});

test("composer: unconfirmed at CONFIRM_MS, then a retry click and its copy", async () => {
  const h = composer([{ ok: true }, { ok: true }]);
  h.entry.edit("wait");
  await h.entry.submit();
  h.clock.advance(CONFIRM_MS);
  const [item] = get(h.entry.outbox);
  expect(item).toMatchObject({ status: "failed", error: "unconfirmed" });
  h.entry.retry(item.clientId);
  await tick();
  h.echo(message(11, "wait", { client_id: item.clientId }));
  expect(h.spy.calls).toEqual([
    "request abc123",
    "answer ok",
    "failed unconfirmed",
    "click",
    "request abc123",
    "answer ok",
    "confirmed",
  ]);
  h.drafts.dispose();
});

test("composer: a lost answer and Apagar", async () => {
  const h = composer([noAnswer("http 503")]);
  h.entry.edit("gone");
  await h.entry.submit();
  const [item] = get(h.entry.outbox);
  h.entry.discard(item.clientId);
  expect(h.spy.calls).toEqual([
    "request abc123",
    "answer lost http 503",
    "failed offline",
    "discard",
  ]);
  h.drafts.dispose();
});

test("composer: an offscreen echo confirms exactly once before the deadline without retrying", async () => {
  const h = composer([{ ok: true }]);
  try {
    const detach = h.entry.attachFocus(() => {});
    h.entry.edit("hello");
    await h.entry.submit();
    const id = h.sent[0].client_id!;
    detach();
    const canonical = room([message(11, "hello", { client_id: id })]);
    h.clock.advance(500);
    for (const snapshot of [
      { ...canonical, id: "another-room" },
      { ...canonical, me: "other@test", members: ["other@test"] },
      { ...canonical, members: ["other@test"] },
      room([message(11, "hello")]),
      room([message(11, "hello", { client_id: id, author: "other@test" })]),
      room([message(11, "hello", { client_id: id, kind: "agent" })]),
    ]) {
      h.drafts.observeRoomEchoes(snapshot, "other");
      expect(get(h.entry.outbox)).toHaveLength(1);
    }
    h.drafts.observeRoomEchoes(canonical, "other");
    h.drafts.observeRoomEchoes(canonical, "other");
    expect(get(h.entry.outbox)).toEqual([]);
    h.clock.advance(CONFIRM_MS);
    expect(h.spy.calls).toEqual(["request abc123", "answer ok", "confirmed"]);
    // The passive observer does not restore the detached request port.
    h.entry.edit("next draft");
    await h.entry.submit();
    expect(h.sent).toHaveLength(1);
    expect(get(h.entry.state).text).toBe("next draft");
  } finally {
    h.drafts.dispose();
  }
});

test("composer: an offscreen echo can confirm before the RPC answer arrives", async () => {
  const h = composer([{ ok: true }]);
  try {
    const detach = h.entry.attachFocus(() => {});
    h.entry.edit("hello");
    const pending = h.entry.submit();
    const id = h.sent[0].client_id!;
    detach();
    h.drafts.observeRoomEchoes(
      room([message(11, "hello", { client_id: id })]),
      "other",
    );
    await pending;
    h.clock.advance(CONFIRM_MS);
    expect(get(h.entry.outbox)).toEqual([]);
    expect(h.sent).toHaveLength(1);
    expect(h.spy.calls).toEqual(["request abc123", "confirmed", "answer ok"]);
  } finally {
    h.drafts.dispose();
  }
});
