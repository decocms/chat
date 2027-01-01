// A view whose code comes later (web/features/deferred-view/module.ts): what its state is when its parts are called (the
// import, the clock, the reload for a new build), and what a late answer may still change. The same steps, in the same
// order, passed on a Svelte store.
//   bun test scripts/deferred-order.test.ts
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { createDeferredModule } from "../web/features/deferred-view/module";

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const View = { name: "View" };
function deferred(options: { ready?: typeof View; reload?: boolean } = {}) {
  const log: unknown[] = [],
    open: { yes(view: typeof View): void; no(error: unknown): void }[] = [],
    timers = new Map<number, () => void>();
  let here = true,
    id = 0;
  const now = () => {
    const { phase, component } = get(module.state);
    return component ? `${phase} ${component.name}` : phase;
  };
  const module = createDeferredModule<typeof View>(
    () => {
      log.push(["import", now()]);
      return new Promise((yes, no) => void open.push({ yes, no }));
    },
    {
      current: () => here,
      ready: options.ready,
      onStale: () => (log.push(["stale", now()]), !!options.reload),
      clock: {
        schedule(run: () => void, ms: number) {
          log.push(["wait", ms, now()]);
          timers.set(++id, run);
          return id;
        },
        cancel: (timer: unknown) => {
          if (timers.delete(timer as number)) log.push(["no wait", now()]);
        },
      } as never,
    },
  );
  return {
    log,
    module,
    now,
    open,
    say: (what: string) => log.push([what, now()]),
    leave: () => (here = false),
    late: () => {
      for (const run of timers.values()) run();
      timers.clear();
    },
  };
}

test("one import for many asks, and the view stays the same object", async () => {
  const { log, module, open, say } = deferred();
  say("made");
  const first = module.ensure();
  expect(module.ensure()).toBe(first);
  say("asked");
  await settle();
  open[0]!.yes(View);
  await settle();
  say("here");
  const state = get(module.state);
  await module.ensure();
  await module.retry();
  expect(get(module.state)).toBe(state);
  expect(log).toEqual([
    ["made", "idle"],
    ["wait", 20_000, "loading"],
    ["asked", "loading"],
    ["import", "loading"],
    ["no wait", "loading"],
    ["here", "ready View"],
  ]);
});

test("a view that is here already asks for nothing", async () => {
  const { log, module, now } = deferred({ ready: View });
  await module.ensure();
  expect([now(), log]).toEqual(["ready View", []]);
});

test("too slow: an error, the late answer changes nothing, and a retry asks again", async () => {
  const { log, module, open, say, late } = deferred();
  void module.ensure();
  await settle();
  late();
  say("late");
  open[0]!.yes(View);
  await settle();
  say("its answer");
  await module.ensure();
  void module.retry();
  say("again");
  await settle();
  open[1]!.no(Error("offline"));
  await settle();
  say("refused");
  expect(log.filter((step) => (step as string[])[0] !== "no wait")).toEqual([
    ["wait", 20_000, "loading"],
    ["import", "loading"],
    ["late", "error"],
    ["its answer", "error"],
    ["wait", 20_000, "loading"],
    ["again", "loading"],
    ["import", "loading"],
    ["refused", "error"],
  ]);
});

test("the code of an older build: the page reloads while it still says that it loads", async () => {
  const gone = () =>
    new TypeError("Failed to fetch dynamically imported module: /a.js");
  for (const reload of [true, false]) {
    const { log, module, open, now } = deferred({ reload });
    void module.ensure();
    await settle();
    open[0]!.no(gone());
    await settle();
    expect(log.at(-1)).toEqual(["stale", "loading"]);
    expect(now()).toBe(reload ? "loading" : "error");
  }
});

test("what left the page asks for nothing and takes no answer", async () => {
  const left = deferred();
  void left.module.ensure();
  await settle();
  left.module.dispose();
  left.open[0]!.yes(View);
  await settle();
  expect(left.now()).toBe("loading");
  const away = deferred();
  away.leave();
  await away.module.ensure();
  expect([away.now(), away.log]).toEqual(["idle", []]);
  const going = deferred();
  void going.module.ensure();
  going.leave();
  await settle();
  expect([going.open.length, going.now()]).toEqual([0, "loading"]);
});
