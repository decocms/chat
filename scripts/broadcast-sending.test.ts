/** "Enviar" of a broadcast (web/features/broadcasts/sending.svelte.ts): 5 s of "Desfazer", then one request. */
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import type { BroadcastApi } from "../web/features/broadcasts/api";
import { createBroadcastDraft } from "../web/features/broadcasts/draft.svelte";
import type { BroadcastPreview } from "../web/features/broadcasts/preview.svelte";
import { createBroadcastSending } from "../web/features/broadcasts/sending.svelte";

// The browser build of Svelte, as scripts/svelte-modules.ts compiles our rune modules.
const {
  effect_root: effectRoot,
  flush,
  state,
  get,
  set,
} = await import("svelte/internal/client");

/** A clock that only the test moves. */
type Job = { at: number; every: number; run: () => void };
let now = 0;
let jobs = new Map<number, Job>();
let last = 0;
const start = (run: () => void, ms: number, every: number) => {
  jobs.set(++last, { at: now + ms, every, run });
  return last;
};
function pass(ms: number) {
  const end = now + ms;
  for (;;) {
    const next = [...jobs].sort(([, a], [, b]) => a.at - b.at)[0];
    if (!next || next[1].at > end) break;
    const [id, job] = next;
    now = job.at;
    if (job.every) job.at += job.every;
    else jobs.delete(id);
    job.run();
  }
  now = end;
}
beforeEach(() => {
  now = 1_000_000;
  jobs = new Map();
  const clock = globalThis as unknown as Record<string, () => unknown>;
  const replace = (name: string, by: unknown) =>
    spyOn(clock, name).mockImplementation(by as () => unknown);
  replace("setTimeout", (run: () => void, ms = 0) => start(run, ms, 0));
  replace("setInterval", (run: () => void, ms = 0) => start(run, ms, ms));
  replace("clearTimeout", (id: number) => void jobs.delete(id));
  replace("clearInterval", (id: number) => void jobs.delete(id));
  spyOn(Date, "now").mockImplementation(() => now);
});
afterEach(() => void mock.restore());

/** A written broadcast to three people, ready to go. */
function setup(answer: () => Promise<{ id: string }>) {
  const open = state(true);
  const sent: string[] = [],
    asked: { client_id: string; title: string }[] = [];
  let cleared = 0;
  const api = {
    send: async (message: { client_id: string; title: string }) => {
      asked.push(message);
      return answer();
    },
  } as unknown as BroadcastApi;
  const screen = {
    get open() {
      return get(open) as boolean;
    },
    api,
    t: (text: string) => text,
    sent: (id: string) => void sent.push(id),
  };
  const preview = {
    count: 3,
    over: false,
    clear: () => void cleared++,
  } as unknown as BroadcastPreview;
  let draft!: ReturnType<typeof createBroadcastDraft>;
  let sending!: ReturnType<typeof createBroadcastSending>;
  const stop = effectRoot(() => {
    draft = createBroadcastDraft();
    draft.title = "Recesso";
    draft.body = "Voltamos dia 4.";
    sending = createBroadcastSending(screen, draft, preview);
  });
  flush();
  return {
    draft,
    sending,
    asked,
    sent,
    stop,
    cleared: () => cleared,
    close() {
      set(open, false);
      flush();
    },
  };
}
const ok = async () => ({ id: "b1" });
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

test("the request goes only after the 5 s, once, and the draft starts again", async () => {
  let arrive = (_: { id: string }) => {};
  const { draft, sending, asked, sent, cleared, stop } = setup(
    () => new Promise((resolve) => (arrive = resolve)),
  );
  sending.start();
  sending.start();
  expect(sending.waiting).toBe(true);
  expect(sending.locked).toBe(true);
  expect(sending.left).toBe(5);
  pass(4_900);
  expect(asked).toEqual([]);
  expect(sending.left).toBe(1);
  pass(200);
  expect(sending.waiting).toBe(false);
  expect(sending.sending).toBe(true);
  expect(sending.locked).toBe(true);
  arrive({ id: "b1" });
  await settle();
  expect(asked.map((one) => one.title)).toEqual(["Recesso"]);
  expect(sent).toEqual(["b1"]);
  expect([draft.title, draft.body, draft.step]).toEqual(["", "", "audience"]);
  expect(cleared()).toBe(1);
  expect(sending.sending).toBe(false);
  pass(20_000);
  expect(asked.length).toBe(1);
  stop();
});

test('"Desfazer" sends nothing and keeps the draft', async () => {
  const { draft, sending, asked, stop } = setup(ok);
  sending.start();
  pass(3_000);
  sending.stop();
  expect(sending.waiting).toBe(false);
  pass(20_000);
  await settle();
  expect(asked).toEqual([]);
  expect(draft.title).toBe("Recesso");
  stop();
});

test("closing the dialog, or leaving the page, in the 5 s is a Desfazer", async () => {
  const closed = setup(ok);
  closed.sending.start();
  closed.close();
  expect(closed.sending.waiting).toBe(false);
  const gone = setup(ok);
  gone.sending.start();
  gone.stop();
  pass(20_000);
  await settle();
  expect([...closed.asked, ...gone.asked]).toEqual([]);
  closed.stop();
});

test("a send that failed keeps the draft, and a retry has the same id", async () => {
  let fail = true;
  const { draft, sending, asked, sent, stop } = setup(async () => {
    if (fail) throw new Error("no");
    return { id: "b1" };
  });
  sending.start();
  pass(5_000);
  await settle();
  expect(sending.error).toBe("Comunicado não enviado.");
  expect(draft.title).toBe("Recesso");
  expect(sent).toEqual([]);
  fail = false;
  sending.start();
  expect(sending.error).toBe("");
  pass(5_000);
  await settle();
  expect(asked.length).toBe(2);
  expect(asked[1]!.client_id).toBe(asked[0]!.client_id);
  expect(sent).toEqual(["b1"]);
  stop();
});
