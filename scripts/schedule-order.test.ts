// "Programar envio" in a composer (web/features/schedule/here.svelte.ts): when it asks the room for the list, and when a
// change that did not happen becomes a result in the slot. The same steps passed when its state was Svelte stores.
//   bun test scripts/schedule-order.test.ts
import { afterEach, expect, test } from "bun:test";
import { get } from "svelte/store";
import type { CommandOutcome } from "../shared/commands";
import type { ScheduledItem } from "../shared/schedule";
import type { ComposerThread } from "../web/features/composer/waiting/thread.svelte";
import { ScheduleHere } from "../web/features/schedule/here.svelte";
import {
  createScheduledStore,
  scheduledRoom,
} from "../web/features/schedule/store";
import { snackbar } from "../web/features/snackbar/store";
import { createCell, watch } from "../web/lib/cell.svelte";

const { effect_root, flush: flushSync } =
  // @ts-expect-error Svelte has no types for its internals; `bun test` takes the server's build of "svelte".
  (await import("svelte/internal/client")) as {
    effect_root(run: () => (() => void) | void): () => void;
    flush(): void;
  };
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  flushSync();
};
const item = (id: string): ScheduledItem =>
  ({ id, thread: "main", text: id, at: 1, state: "waiting" }) as ScheduledItem;
const done: (() => void)[] = [];
afterEach(() => {
  for (const end of done.splice(0)) end();
  const shown = snackbar.current();
  if (shown) snackbar.dismiss({ id: shown.id });
});

function composer() {
  const list = createScheduledStore(),
    asked: string[] = [],
    open: ((out: CommandOutcome) => void)[] = [],
    thread = createCell("main");
  const props = {
    scheduling: true,
    get thread() {
      return thread.current;
    },
    room: { me: "me", id: "r" },
    vb: { t: (text: string) => text },
    request: (command: { t: string }) => {
      asked.push(command.t);
      return command.t === "schedule.list"
        ? Promise.resolve({ ok: true })
        : new Promise<CommandOutcome>((yes) => void open.push(yes));
    },
  };
  const here = {
    props,
    now: 0,
    get scope() {
      return thread.current;
    },
  } as unknown as ComposerThread;
  let schedule!: ScheduleHere;
  done.push(
    effect_root(() => {
      const all = createCell(get(list.state)),
        changes = createCell(0);
      list.state.subscribe((value) => all.set(value));
      schedule = new ScheduleHere(here, {
        get state() {
          void changes.current;
          return get(schedule.desk.state);
        },
        get room() {
          return scheduledRoom(all.current, "k");
        },
      });
      let stop = () => {};
      const follow = watch(
        () => schedule.desk,
        (desk) => {
          stop();
          stop = desk.state.subscribe(() => changes.update((n) => n + 1));
        },
      );
      return () => (stop(), follow());
    }),
  );
  flushSync();
  return {
    list,
    asked,
    thread,
    schedule,
    async answer(out: CommandOutcome) {
      open.shift()!(out);
      await settle();
    },
  };
}
const no = { ok: false, error: "too late" } as CommandOutcome;

test("it asks for the list when the room has a newer one: one time for the changes of one tick", () => {
  const w = composer();
  expect(w.asked).toEqual(["schedule.list"]);
  w.list.expire("k");
  w.list.expire("k");
  flushSync();
  expect(w.asked.length).toBe(2);
  w.list.receive("k", { t: "scheduled", rev: 3, items: [item("a")] });
  flushSync();
  expect(w.schedule.items.map((one) => one.id)).toEqual(["a"]);
  w.list.receive("k", { t: "scheduled", rev: 3 });
  w.list.receive("another", { t: "scheduled", rev: 9 });
  flushSync();
  expect(w.asked.length).toBe(2);
  w.list.receive("k", { t: "scheduled", rev: 4 });
  flushSync();
  expect(w.asked.length).toBe(3);
});

test("a change that did not happen: a result in the slot when nothing is open, else the sheet has it", async () => {
  const w = composer(),
    { desk } = w.schedule;
  void desk.cancel(item("a"));
  await w.answer(no);
  expect(snackbar.current()?.text).toBe("Não deu para cancelar.");
  const first = snackbar.current()!.id;
  // The result took it: closing a sheet later does not say it again.
  desk.open({ kind: "list" });
  flushSync();
  desk.close();
  flushSync();
  expect(snackbar.current()?.id).toBe(first);
  snackbar.dismiss({ id: first });

  desk.open({ kind: "list" });
  void desk.sendNow(item("a"));
  await w.answer(no);
  expect(snackbar.current()).toBeNull();
  desk.close();
  flushSync();
  expect(snackbar.current()).toBeNull();
});

test("another thread has its own desk, and a late answer to the old one shows nothing", async () => {
  const w = composer(),
    old = w.schedule.desk;
  void old.cancel(item("a"));
  w.thread.set("t1");
  flushSync();
  expect(w.schedule.desk).not.toBe(old);
  await w.answer(no);
  expect(snackbar.current()).toBeNull();
  expect(w.schedule.need).toBeNull();
});

test("Desfazer is offered in the slot once the room took the cancel, and not under the open list", async () => {
  const w = composer(),
    { desk } = w.schedule;
  void desk.cancel(item("a"));
  flushSync();
  expect(w.schedule.need).toBeNull();
  await w.answer({ ok: true } as CommandOutcome);
  expect(w.schedule.need).not.toBeNull();
  desk.open({ kind: "list" });
  flushSync();
  expect(w.schedule.need).toBeNull();
});
