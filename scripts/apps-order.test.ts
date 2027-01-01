// The apps of a room (web/features/apps): what the session, a pin, a question, the way of a connection's calls and the
// wait for an upload's message say at the moment that somebody is called. The same steps, in the same order, passed
// when their state was Svelte stores.
//   bun test scripts/apps-order.test.ts
import { expect, test } from "bun:test";
import type { Room } from "../shared/room";
import type { Connection } from "../shared/schemas";
import { AppsFailure, type AppsApi } from "../web/features/apps/api";
import { createAppConsent } from "../web/features/apps/consent";
import { createDirectMcp } from "../web/features/apps/direct";
import { createAppPinOwner } from "../web/features/apps/pin";
import { createAppsSession } from "../web/features/apps/session";
import { uploadMessage } from "../web/features/apps/uploadMessage";
import type { Reading } from "../web/lib/cell.svelte";

const now = <T>(state: Reading<T>) => state.peek();

const settle = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
function stopped() {
  let id = 0;
  const due = new Map<number, { run: () => void; ms: number }>();
  return {
    schedule(run: () => void, ms: number) {
      due.set(++id, { run, ms });
      return id;
    },
    cancel: (timer: unknown) => void due.delete(timer as number),
    waiting: () => due.size,
    async pass(ms: number) {
      for (const [timer, one] of [...due])
        if (one.ms === ms) {
          due.delete(timer);
          one.run();
        }
      await settle();
    },
  };
}
function answers() {
  const open: { yes(value: unknown): void; no(error: unknown): void }[] = [];
  return {
    ask: () => new Promise<never>((yes, no) => void open.push({ yes, no })),
    waiting: () => open.length,
    async yes(value: unknown) {
      open.shift()!.yes(value);
      await settle();
    },
    async no(error: unknown) {
      open.shift()!.no(error);
      await settle();
    },
  };
}
const room = (more: object = {}) =>
  ({
    id: "r",
    me: "me",
    members: ["me"],
    messages: [],
    files: [],
    pins: [],
    ...more,
  }) as unknown as Room;
const connection = (id: string, more: object = {}) =>
  ({
    id,
    title: id,
    host: `${id}.test`,
    mine: true,
    apps: [{ tool: "board", title: "Board" }],
    ...more,
  }) as unknown as Connection;

function open() {
  const log: string[] = [],
    reply = answers(),
    clock = stopped();
  const say = () => {
    const v = now(apps.state);
    return [
      v.room ? "room" : v.denied ? "denied" : "-",
      v.connections?.map((one) => one.id).join("+") ?? "unknown",
      v.loading ? "loading" : "-",
      v.pending ? "pending" : v.unconfirmed ? "unconfirmed" : "-",
      v.error || "-",
      v.form ? `form ${v.url}` : "-",
      v.target
        ? `${v.target.connection}/${v.target.tool}${v.chosen ? " chosen" : ""}${v.requireOpeningConsent ? " asks" : ""}`
        : "no app",
      v.frameRevision,
    ].join(" | ");
  };
  const call = (what: string) => () => {
    log.push(`${what} < ${say()}`);
    return reply.ask();
  };
  const apps = createAppsSession(
    {
      list: call("list"),
      create: call("create"),
      refresh: call("refresh"),
      remove: call("remove"),
      signout: call("signout"),
    } as unknown as AppsApi,
    {
      current: () => true,
      navigate: (url) => log.push(`navigate ${url} < ${say()}`),
      changed: () => log.push(`changed < ${say()}`),
      denied: () => log.push(`denied < ${say()}`),
    },
    clock,
  );
  apps.sync(room());
  return { apps, reply, clock, say, call, took: () => log.splice(0) };
}

test("a link that opens an app reads the connections one time, and each change shows before its request", async () => {
  const w = open();
  w.apps.open(
    { connection: "a", tool: "board" },
    { requireOpeningConsent: true },
  );
  w.apps.load("activate");
  await settle();
  await w.reply.yes({ connections: [connection("a")] });
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "list < room | unknown | loading | - | - | - | a/board asks | 1",
      "changed < room | a | - | - | - | - | a/board asks | 1",
    ]
  `);
  const { target, frameRevision } = now(w.apps.state);
  expect(w.apps.ownsTarget(target!, frameRevision)).toBe(true);
  w.apps.reload();
  expect(w.apps.ownsTarget(target!, frameRevision)).toBe(false);
  w.apps.open({ connection: "a", tool: "board" }, { chosen: true });
  await settle();
  expect(w.took()).toEqual([]);
  expect(w.say()).toMatchInlineSnapshot(
    `"room | a | - | - | - | - | a/board chosen | 3"`,
  );
  // A second press while the first one goes does nothing.
  w.apps.remove("a");
  w.apps.signout("a");
  await settle();
  await w.reply.yes({ ok: true });
  await w.reply.yes({ connections: [] });
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "remove < room | a | - | pending | - | - | a/board chosen | 3",
      "list < room | a | loading | - | - | - | no app | 3",
      "changed < room |  | - | - | - | - | no app | 3",
    ]
  `);
  expect(w.say()).toMatchInlineSnapshot(
    `"room |  | - | - | - | - | no app | 3"`,
  );
  w.apps.dispose();
  expect(w.clock.waiting()).toBe(0);
});

test("a new connection: sign in at its server, a change that nobody knows, and the review", async () => {
  const w = open();
  w.apps.load();
  await settle();
  await w.reply.yes({ connections: [] });
  w.took();
  w.apps.form(true);
  w.apps.draft(" https://b.test ", "room");
  w.apps.connect();
  await settle();
  await w.reply.yes({ connection: { id: "b", needs_sign_in: true } });
  await w.reply.yes({ connections: [connection("b")] });
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "create < room |  | - | pending | - | form  https://b.test  | no app | 0",
      "navigate /api/books/r/connections/b/signin < room |  | - | - | - | form  https://b.test  | no app | 0",
      "list < room |  | loading | - | - | form  https://b.test  | no app | 0",
      "changed < room | b | - | - | - | form  https://b.test  | no app | 0",
    ]
  `);
  w.apps.refresh("b");
  await settle();
  await w.reply.no(new AppsFailure("down", 502));
  expect(w.say()).toMatchInlineSnapshot(
    `"room | b | - | unconfirmed | down | form  https://b.test  | no app | 0"`,
  );
  w.took();
  w.apps.refresh("b");
  expect(w.took()).toEqual([]);
  w.apps.review();
  await settle();
  await w.reply.yes({ connections: [connection("b")] });
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "list < room | b | loading | - | - | form  https://b.test  | no app | 0",
      "changed < room | b | - | - | - | form  https://b.test  | no app | 0",
    ]
  `);
  // You are not in the room any more: all goes before its owner hears it, and nothing comes back.
  w.apps.load();
  await settle();
  w.took();
  await w.reply.no(new AppsFailure("forbidden", 403));
  w.apps.sync(room());
  w.apps.load();
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "denied < denied | unknown | - | - | - | - | no app | 0",
    ]
  `);
});

test("a pin: on its way, taken by the room, and with no news for 10 s", async () => {
  const log: string[] = [],
    reply = answers(),
    clock = stopped(),
    pin = createAppPinOwner(() => true, clock);
  const say = () => `${now(pin.state).phase} ${now(pin.state).ref}`;
  const request = ((command: { t: string }) => {
    log.push(`${command.t} < ${say()}`);
    return reply.ask();
  }) as never;
  pin.sync(room());
  pin.toggle("plan", request);
  pin.toggle("other", request);
  await reply.yes({ ok: true });
  log.push(say());
  pin.sync(room({ pins: [{ id: 1, kind: "app", ref: "plan" }] }));
  log.push(say());
  pin.toggle("plan", request);
  await reply.yes({ ok: true });
  await clock.pass(10_000);
  log.push(say());
  pin.review();
  log.push(say());
  pin.toggle("plan", request);
  await reply.no(new Error("no network"));
  log.push(say());
  pin.dispose();
  log.push(say());
  expect(log).toMatchInlineSnapshot(`
    [
      "pin.add < pending plan",
      "waiting plan",
      "idle ",
      "pin.del < pending plan",
      "unconfirmed plan",
      "idle ",
      "pin.del < pending plan",
      "unconfirmed plan",
      "idle ",
    ]
  `);
});

test("questions of an app: one at a time, and a button answers only the one that it shows", async () => {
  const consent = createAppConsent(() => true),
    given: string[] = [];
  const ask = (what: string) =>
    void consent
      .ask(what, "x".repeat(700))
      .then((yes) => given.push(`${what} ${yes}`));
  ask("one");
  ask("two");
  ask("three");
  const one = now(consent.question)!;
  expect([one.what, one.detail.length, one.cut]).toEqual(["one", 600, true]);
  expect(consent.choose(one, true)).toBe(true);
  expect(now(consent.question)!.what).toBe("two");
  expect(consent.choose(one, true)).toBe(false);
  consent.cancel();
  expect(now(consent.question)).toBeNull();
  await settle();
  expect(given).toEqual(["one true", "two false", "three false"]);
  consent.dispose();
  expect(await consent.ask("late", "")).toBe(false);
  expect(now(consent.question)).toBeNull();
});

test("the way of a connection's calls is known before the call goes", async () => {
  const log: string[] = [];
  const say = () =>
    [...now(direct.state)].map((entry) => entry.join(" ")).join(", ") || "-";
  let served: "direct" | "no" | "down" = "direct";
  const direct = createDirectMcp({
    current: () => true,
    identity: async (cid) => {
      log.push(`identity ${cid} < ${say()}`);
      if (served === "down") throw new Error("down");
      return (
        served === "direct"
          ? {
              direct: true,
              url: `https://${cid}.test/mcp`,
              identity: "me",
              expires_in: 600,
            }
          : { direct: false }
      ) as never;
    },
    proxy: async (cid) => (log.push(`proxy ${cid} < ${say()}`), { result: 1 }),
    fetcher: (() => {}) as never,
    clock: stopped(),
    now: () => 0,
    load: async () => ({
      connectDirectSdk: async () => ({
        call: async () => (log.push(`direct < ${say()}`), 2),
        dispose: () => log.push(`closed < ${say()}`),
      }),
    }),
  });
  const call = (cid: string) =>
    direct.call(cid, "t", {}, new AbortController().signal);
  const [a, b, c] = ["a", "b", "c"].map((id) => connection(id)) as [
    Connection,
    Connection,
    Connection,
  ];
  direct.sync([a, b, c]);
  await call("a");
  await call("a");
  served = "no";
  await call("b");
  served = "down";
  await call("c");
  direct.invalidate("b");
  log.push(say());
  direct.sync([connection("a", { title: "new" }), c]);
  log.push(say());
  direct.dispose();
  log.push(say());
  expect(log).toMatchInlineSnapshot(`
    [
      "identity a < -",
      "direct < a direct",
      "direct < a direct",
      "identity b < a direct",
      "proxy b < a direct, b proxy",
      "identity c < a direct, b proxy",
      "proxy c < a direct, b proxy, c proxy",
      "a direct, c proxy",
      "closed < a direct, c proxy",
      "c proxy",
      "-",
    ]
  `);
});

test("an upload's message: there already, later, or asked for", async () => {
  const w = open(),
    file = { id: "f", ts: 10 },
    message = { id: 7, ts: 1 };
  const real = [globalThis.setTimeout, globalThis.clearTimeout] as const;
  const clock = stopped();
  globalThis.setTimeout = ((run: () => void, ms: number) =>
    clock.schedule(run, ms)) as never;
  globalThis.clearTimeout = clock.cancel as never;
  try {
    const log: string[] = [],
      wait = (name: string) =>
        void uploadMessage(w.apps.state, file, async (one) => {
          log.push(`${name} asks ${one.id}`);
        }).then(() => log.push(`${name} ends`));
    const named = { fileMsgs: { f: { id: 7, thread: "main" } } };
    w.apps.sync(room({ ...named, messages: [message] }));
    wait("there");
    await settle();
    expect(log.splice(0)).toEqual(["there ends"]);
    expect(clock.waiting()).toBe(0);

    w.apps.sync(room());
    wait("later");
    w.apps.sync(room(named));
    await settle();
    expect(log).toEqual([]);
    w.apps.sync(room({ ...named, messages: [message] }));
    await settle();
    expect(log.splice(0)).toEqual(["later ends"]);
    expect(clock.waiting()).toBe(0);

    w.apps.sync(room(named));
    wait("lost");
    await clock.pass(5000);
    expect(log.splice(0)).toEqual(["lost asks 7", "lost ends"]);

    wait("left");
    w.apps.dispose();
    await settle();
    expect(log).toEqual(["left ends"]);
    expect(clock.waiting()).toBe(0);
  } finally {
    [globalThis.setTimeout, globalThis.clearTimeout] = real;
  }
});
