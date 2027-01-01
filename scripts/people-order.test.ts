// What the sessions of the people, of the decisions and of the pinned rooms' threads say at the moment that they call
// somebody: a request, a timer, the clipboard, the thread map. Who is called reads the state at once, so it must be the
// new one by then, and not one turn later. The same steps, in the same order, passed when these were Svelte stores.
//   bun test scripts/people-order.test.ts
import { afterEach, expect, test } from "bun:test";
import type { Decision } from "../shared/room";
import { createPinnedThreads } from "../web/features/application/pinnedThreads";
import { createDecisionsSession } from "../web/features/decisions/model";
import { HomeFailure } from "../web/features/home/api";
import type { PeopleRoom } from "../web/features/people/model";
import { useRoomOrg } from "../web/features/people/roomOrg";
import { createPeopleSession } from "../web/features/people/session";
import type { Reading } from "../web/lib/cell.svelte";

const now = <T>(state: Reading<T>) => state.peek();

/** An answer that a test gives later. */
function answers<T>() {
  const open: { yes(value: T): void; no(error: unknown): void }[] = [];
  return {
    ask: () => new Promise<T>((yes, no) => void open.push({ yes, no })),
    yes: (value: T) => open.shift()!.yes(value),
    no: (error: unknown) => open.shift()!.no(error),
  };
}
/** A clock that moves only when a test says so, and logs what it is asked. */
function clock(log: unknown[], say: () => unknown) {
  let id = 0;
  const due = new Map<number, { run: () => void; ms: number }>();
  return {
    schedule(run: () => void, ms: number) {
      log.push(["wait", ms, say()]);
      due.set(++id, { run, ms });
      return id;
    },
    cancel(timer: unknown) {
      if (due.delete(timer as number)) log.push(["cancel", say()]);
    },
    pass() {
      const all = [...due.values()];
      due.clear();
      for (const one of all) one.run();
    },
  };
}
const room = (change: Partial<PeopleRoom> = {}) =>
  ({
    id: "r",
    me: "me@x.test",
    book: { owner: "me@x.test", title: "Sala" },
    members: ["me@x.test", "ana@x.test"],
    online: [],
    pending: [],
    invited: [],
    declined: [],
    requests: [{ email: "bia@x.test", ts: 1 }],
    ...change,
  }) as unknown as PeopleRoom;
const people = () => {
  const log: unknown[] = [];
  const time = clock(log, () => {
    const { pending, issues, notices } = now(session.state);
    return { pending, issues, notices };
  });
  const session = createPeopleSession("r", time);
  session.sync(room());
  return { log, time, session, reply: answers<void>() };
};
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("people: an invite says that it waits before the request, and ends with the room's answer", async () => {
  const { log, time, session, reply } = people();
  session.edit(" Caio@x.test ");
  const sent = session.mutate("invite", " Caio@x.test ", (action, email) => {
    log.push(["request", action, email, now(session.state).pending]);
    return reply.ask();
  });
  log.push([
    "after",
    session.isPending("caio@x.test"),
    await session.mutate("invite", "caio@x.test", async () => {}),
  ]);
  reply.yes();
  expect(await sent).toBe(true);
  log.push(["draft", now(session.state).draft]);
  session.sync(room({ invited: ["caio@x.test"], pending: ["caio@x.test"] }));
  log.push(["end", now(session.state)]);
  time.pass();
  expect(log).toEqual([
    [
      "wait",
      20_000,
      { pending: { "caio@x.test": "invite" }, issues: {}, notices: {} },
    ],
    ["request", "invite", "caio@x.test", { "caio@x.test": "invite" }],
    ["after", true, false],
    [
      "cancel",
      { pending: { "caio@x.test": "invite" }, issues: {}, notices: {} },
    ],
    [
      "wait",
      10_000,
      {
        pending: { "caio@x.test": "invite" },
        issues: {},
        notices: { "caio@x.test": "invite" },
      },
    ],
    ["draft", ""],
    [
      "cancel",
      {
        pending: { "caio@x.test": "invite" },
        issues: {},
        notices: { "caio@x.test": "invite" },
      },
    ],
    [
      "end",
      {
        draft: "",
        pending: {},
        issues: {},
        notices: { "caio@x.test": "invite" },
        clipboard: null,
      },
    ],
  ]);
});

test("people: a refusal, an answer that does not come, and the same person again", async () => {
  const { time, session, reply } = people();
  const refused = session.mutate("remove", "ana@x.test", reply.ask);
  reply.no(new Error("no"));
  expect(await refused).toBe(false);
  expect(session.issue("ana@x.test")).toBe("no");
  expect(session.isPending("ana@x.test")).toBe(false);

  const late = session.mutate("approve", "bia@x.test", reply.ask);
  time.pass();
  expect(session.issue("bia@x.test")).toBe("unconfirmed");
  expect(session.isPending("bia@x.test")).toBe(true);
  // It answers after its time: the room's list ends it.
  session.sync(room({ requests: [], members: ["me@x.test", "bia@x.test"] }));
  expect(now(session.state).pending).toEqual({});
  expect(now(session.state).issues).toEqual({ "ana@x.test": "no" });
  reply.yes();
  expect(await late).toBe(false);

  expect(await session.mutate("invite", "not an email", reply.ask)).toBe(false);
  expect(await session.mutate("invite", "bia@x.test", reply.ask)).toBe(false);
  expect(now(session.state).issues).toEqual({
    "ana@x.test": "no",
    "not an email": "invalid-email",
    "bia@x.test": "already-member",
  });
});

test("people: only the last copy counts, and nothing after the end", async () => {
  const { session } = people(),
    first = answers<void>(),
    second = answers<void>();
  const one = session.copy("a@x.test", first.ask),
    two = session.copy("b@x.test", second.ask);
  second.no(new Error("no"));
  await two;
  first.yes();
  await one;
  expect(now(session.state).clipboard).toEqual({
    email: "b@x.test",
    status: "failed",
  });
  session.dispose();
  session.edit("x");
  await session.copy("c@x.test", async () => {});
  expect(now(session.state).draft).toBe("");
  expect(now(session.state).clipboard?.email).toBe("b@x.test");
});

test("who enters: two switches of one room say the same, flip at once and go back on a refusal", async () => {
  const log: unknown[] = [],
    reply = answers<Response>();
  let seen = () => null as unknown;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(new URL(String(input), "http://x.test"), init);
    log.push([request.method, new URL(request.url).pathname, seen()]);
    return reply.ask();
  }) as typeof fetch;
  const result = {
    org: null,
    domain: "x.test",
    org_id: "o",
    org_name: "Org",
    org_open: false,
    org_main: false,
  };
  const pane = useRoomOrg("r"),
    dialog = useRoomOrg("r");
  const short = (state: typeof pane.state) => {
    const { org, orgOpen, loaded, busy, error } = now(state);
    return { org, orgOpen, loaded, busy, error };
  };
  seen = () => short(dialog.state);
  log.push(["first", short(pane.state)]);
  reply.yes(Response.json(result));
  await new Promise((done) => setTimeout(done));
  log.push(["read", short(dialog.state)]);
  const change = pane.set(true, "x.test");
  void dialog.set(false, "x.test");
  reply.no(new Error("no"));
  await change;
  log.push(["refused", short(dialog.state)]);
  const open = dialog.setOrgOpen(true);
  reply.yes(Response.json({ ...result, org_open: true }));
  await open;
  log.push(["open", short(pane.state)]);
  pane.release();
  dialog.release();
  useRoomOrg("r").release();
  const base = { org: null, orgOpen: false, loaded: true, busy: false };
  expect(log).toEqual([
    ["GET", "/api/books/r/org", null],
    ["first", { ...base, loaded: false, error: "" }],
    ["read", { ...base, error: "" }],
    [
      "POST",
      "/api/books/r/org",
      { ...base, org: "x.test", busy: true, error: "" },
    ],
    ["refused", { ...base, error: "no" }],
    [
      "POST",
      "/api/books/r/org-open",
      { ...base, orgOpen: true, busy: true, error: "" },
    ],
    ["open", { ...base, orgOpen: true, error: "" }],
    // Nobody uses it any more: the next one reads again.
    ["GET", "/api/books/r/org", { ...base, orgOpen: true, error: "" }],
  ]);
});

test("decisions: a delete waits for the room, not for the answer", async () => {
  const log: unknown[] = [],
    reply = answers<{ ok: true } | { ok: false; error: string }>();
  const time = clock(log, () => now(session.state));
  const session = createDecisionsSession("r", time);
  const rows = [{ id: 1 }, { id: 2 }] as Decision[];
  const request = ((command: unknown) => {
    log.push(["request", command, now(session.state)]);
    return reply.ask();
  }) as unknown as Parameters<typeof session.remove>[2];
  session.sync(rows);
  const first = session.remove("r", 1, request);
  await session.remove("r", 1, request);
  await session.remove("other", 2, request);
  reply.yes({ ok: true });
  await first;
  time.pass();
  log.push(["late", now(session.state)]);
  session.sync(rows.slice(1));
  log.push(["gone", now(session.state)]);
  const second = session.remove("r", 2, request);
  reply.yes({ ok: false, error: "no" });
  await second;
  log.push(["refused", now(session.state)]);
  session.dispose();
  session.sync([]);
  log.push(["end", now(session.state)]);
  const waits = (id: number) => ({ pending: { [id]: true }, issues: {} }),
    empty = { pending: {}, issues: {} },
    no = { pending: {}, issues: { 2: "no" } };
  expect(log).toEqual([
    ["request", { t: "decision.del", id: 1 }, waits(1)],
    ["wait", 10_000, waits(1)],
    ["late", { pending: {}, issues: { 1: "unconfirmed" } }],
    ["gone", empty],
    ["request", { t: "decision.del", id: 2 }, waits(2)],
    ["refused", no],
    ["end", no],
  ]);
});

test("pinned threads: loading before the read, the thread map before the list, one read per 30 s", async () => {
  const log: unknown[] = [],
    reply = answers<{ threads: { book_id: string; thread: string }[] }>();
  let revision = 1,
    at = 0;
  const say = () => {
    const { keys, phase } = now(pinned.state);
    return [phase, [...keys]];
  };
  const pinned = createPinnedThreads(
    {
      active: () => true,
      personal: {
        state: { peek: () => ({ identityRevision: revision }) },
        api: {
          inboxThreads: (_a: unknown, _b: unknown, via: string) => {
            log.push(["read", via, ...say()]);
            return reply.ask();
          },
        },
      },
      actions: { sessionLost: () => log.push(["lost", ...say()]) },
      stateModule: { setThreads: () => log.push(["map", ...say()]) },
    } as unknown as Parameters<typeof createPinnedThreads>[0],
    () => at,
  );
  const first = pinned.read();
  await pinned.read();
  reply.yes({ threads: [{ book_id: "r", thread: "t" }] });
  await first;
  log.push(["ready", ...say()]);
  at = 30_000;
  const second = pinned.read(false, "folder");
  reply.no(new Error("no"));
  await second;
  log.push(["failed", ...say()]);
  revision = 2;
  const third = pinned.read();
  reply.no(new HomeFailure("no", 401));
  await third;
  const old = pinned.read(true);
  revision = 3;
  reply.yes({ threads: [] });
  await old;
  log.push(["other account", ...say()]);
  expect(log).toEqual([
    ["read", "pins", "loading", []],
    ["map", "loading", []],
    ["ready", "ready", ["r/t"]],
    ["read", "folder", "loading", ["r/t"]],
    ["failed", "error", ["r/t"]],
    ["read", "pins", "loading", []],
    ["lost", "loading", []],
    ["read", "pins", "loading", []],
    ["other account", "loading", []],
  ]);
});
