// The first run's dialog (web/features/onboarding/session.ts): what its state says at each request and at each call to
// another owner. The same steps, in the same order, passed when the state was a Svelte store.
//   bun test scripts/onboarding-order.test.ts
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { createOnboardingSession } from "../web/features/onboarding/session";
import { createCell } from "../web/lib/cell.svelte";
import { fakePersonal } from "./fake-personal";

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function open(email = "ana@example.test") {
  const log: string[] = [],
    waiting = new Map<
      string,
      { yes(value: unknown): void; no(error: unknown): void }
    >();
  const say = () => {
    const v = get(owner.state);
    return [
      v.visible ? v.step : "closed",
      `${v.name || "-"} @${v.handle || "-"}${v.note ? ` ${v.note}` : ""}`,
      v.busy ? "busy" : "-",
      v.error || "-",
      `rooms ${v.rooms?.map((room) => room.id).join("+") ?? "unknown"}`,
      Object.entries(v.joins)
        .map((one) => one.join(" "))
        .join("+") || "-",
      v.creating ? `field${v.creatorBinding ? " bound" : ""}` : "-",
    ].join(" | ");
  };
  const note = (what: string) => log.push(`${what} < ${say()}`);
  const ask = (what: string) => {
    // The first reads go while the owner is being made.
    log.push(what);
    return new Promise<never>((yes, no) => waiting.set(what, { yes, no }));
  };
  const call = (what: string) => {
    note(what);
    return new Promise<never>((yes, no) => waiting.set(what, { yes, no }));
  };
  const draft = createCell({ create: "" }),
    creator = createCell({ busy: false, error: "" });
  const { personal, answer } = fakePersonal(null, {
    draft,
    invalidate: () => note("invalidate"),
    refresh: async () => void note("refresh"),
  });
  const kept = new Map<string, string>();
  const owner = createOnboardingSession(
    personal,
    {
      state: creator,
      openInline: () => (note("open the field"), { id: 1 }),
      close: () => log.push("close the field"),
      edit: (create: string) => draft.set({ create }),
      submit: () => call("create"),
    } as never,
    {
      handle: () => ask("handle"),
      orgRooms: () => ask("rooms"),
      name: (name: string) => call(`name ${name}`),
      setHandle: (handle: string) => call(`set @${handle}`),
      join: (id: string) => call(`join ${id}`),
      forget: () => note("forget"),
    } as never,
    {
      storage: {
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, value) => void kept.set(key, value),
      },
      onTour: () => note("tour"),
      navigate: (target) => note(`go to ${target.roomId}`),
    },
  );
  const me = (name: string | null, who = email) =>
    answer({ email: who, name, books: [] });
  me("Ana");
  const end = async (
    what: string,
    how: "yes" | "no" = "yes",
    value?: unknown,
  ) => {
    waiting.get(what)![how](value);
    await settle();
  };
  return { owner, log, kept, creator, say, me, end, took: () => log.splice(0) };
}

test("your name and @, a room of your company, and the tour", async () => {
  const w = open();
  w.owner.editHandle("a b");
  w.took();
  expect(w.say()).toMatchInlineSnapshot(
    `"welcome | Ana @a b invalid | - | - | rooms unknown | - | -"`,
  );
  w.owner.editHandle("ana.b");
  // The server's @ does not replace what you typed.
  await w.end("handle", "yes", "ana");
  await w.end("rooms", "yes", { rooms: [{ id: "r1" }, { id: "r2" }] });
  w.owner.editName("Ana B");
  w.owner.act("continue");
  // A second press, while it saves, does nothing.
  w.owner.act("continue");
  await settle();
  await w.end("name Ana B", "yes", "Ana B");
  await w.end("set @ana.b", "yes", { error: "taken" });
  expect(w.say()).toMatchInlineSnapshot(
    `"welcome | Ana B @ana.b taken | - | - | rooms r1+r2 | - | -"`,
  );
  w.owner.act("continue");
  await settle();
  await w.end("set @ana.b", "yes", { handle: "ana.b" });
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "name Ana B < welcome | Ana B @ana.b | busy | - | rooms r1+r2 | - | -",
      "set @ana.b < welcome | Ana B @ana.b | busy | - | rooms r1+r2 | - | -",
      "set @ana.b < welcome | Ana B @ana.b taken | busy | - | rooms r1+r2 | - | -",
      "forget < welcome | Ana B @ana.b taken | busy | - | rooms r1+r2 | - | -",
      "invalidate < welcome | Ana B @ana.b taken | busy | - | rooms r1+r2 | - | -",
      "refresh < welcome | Ana B @ana.b taken | busy | - | rooms r1+r2 | - | -",
    ]
  `);
  void w.owner.join("r1");
  void w.owner.join("r2");
  await settle();
  await w.end("join r2", "no", new Error("no"));
  await w.end("join r1");
  w.owner.act("continue");
  await settle();
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "join r1 < rooms | Ana B @ana.b taken | - | - | rooms r1+r2 | r1 joining | -",
      "join r2 < rooms | Ana B @ana.b taken | - | - | rooms r1+r2 | r1 joining+r2 joining | -",
      "invalidate < rooms | Ana B @ana.b taken | - | - | rooms r1+r2 | r1 joined+r2 failed | -",
      "refresh < rooms | Ana B @ana.b taken | - | - | rooms r1+r2 | r1 joined+r2 failed | -",
      "go to r1 < closed | Ana B @ana.b taken | - | - | rooms r1+r2 | r1 joined+r2 failed | -",
      "tour < closed | Ana B @ana.b taken | - | - | rooms r1+r2 | r1 joined+r2 failed | -",
    ]
  `);
  expect(w.say()).toMatchInlineSnapshot(
    `"closed | Ana B @ana.b taken | - | - | rooms r1+r2 | r1 joined+r2 failed | -"`,
  );
  expect([...w.kept.keys()]).toMatchInlineSnapshot(`
    [
      "vb.obDone",
      "vb.welcomed.ana@example.test",
    ]
  `);
});

test("a room of your own: the field, a creation that fails, and one that works", async () => {
  const w = open();
  await w.end("handle", "yes", "ana");
  await w.end("rooms", "no", new Error("no network"));
  w.owner.openCreate();
  w.took();
  w.owner.act("continue");
  w.owner.openCreate();
  w.owner.editRoom("a trip");
  w.owner.act("back");
  w.owner.act("continue");
  w.owner.openCreate();
  w.owner.act("continue");
  await settle();
  w.creator.set({ busy: false, error: "full" });
  await w.end("create", "yes", false);
  expect(w.say()).toMatchInlineSnapshot(
    `"rooms | Ana @ana | - | full | rooms  | - | field bound"`,
  );
  w.owner.act("continue");
  await settle();
  await w.end("create", "yes", true);
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "open the field < rooms | Ana @ana | - | - | rooms  | - | -",
      "close the field",
      "open the field < rooms | Ana @ana | - | - | rooms  | - | -",
      "create < rooms | Ana @ana | busy | - | rooms  | - | field bound",
      "create < rooms | Ana @ana | busy | - | rooms  | - | field bound",
      "close the field",
      "tour < closed | Ana @ana | - | - | rooms  | - | field",
    ]
  `);
});

test("another account, or the end of the page: an old answer changes nothing", async () => {
  const w = open();
  await w.end("handle", "yes", "ana");
  w.owner.editName("Typed");
  w.owner.act("continue");
  await settle();
  w.me("Bia", "bia@example.test");
  expect(w.say()).toMatchInlineSnapshot(
    `"closed | - @- | - | - | rooms unknown | - | -"`,
  );
  await w.end("rooms", "yes", { rooms: [{ id: "old" }] });
  await w.end("name Typed", "yes", "Typed");
  expect(w.say()).toMatchInlineSnapshot(
    `"closed | - @- | - | - | rooms unknown | - | -"`,
  );
  // The next answer of /api/me is the new account's first run.
  w.me(null, "bia@example.test");
  w.me("Bia", "bia@example.test");
  expect(w.say()).toMatchInlineSnapshot(
    `"welcome | Bia @- | - | - | rooms unknown | - | -"`,
  );
  w.owner.dispose();
  await w.end("rooms", "yes", { rooms: [{ id: "late" }] });
  w.owner.editName("late");
  expect(w.say()).toMatchInlineSnapshot(
    `"welcome | Bia @- | - | - | rooms unknown | - | -"`,
  );
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "handle",
      "rooms",
      "name Typed < welcome | Typed @ana | busy | - | rooms unknown | - | -",
      "handle",
      "rooms",
    ]
  `);
});
