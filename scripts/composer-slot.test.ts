// The composer's one slot (web/features/composer/slotMachine.ts): what shows first, what waits, what stays under the
// finger, how long a result lives, and what you marked and did not send.
import { describe, expect, test } from "bun:test";
import { get } from "svelte/store";
import { askMarkKey, createAskMarks } from "../web/features/composer/askMarks";
import {
  decide,
  pass,
  rank,
  SLOT_EMPTY,
  type SlotNeed,
  type SlotResult,
  type SlotWorld,
} from "../web/features/composer/slotMachine";
import { noticeTone } from "../web/features/snackbar/model";
import { createSnackbar } from "../web/features/snackbar/store";

const result = (id: number, more: Partial<SlotResult> = {}): SlotResult => ({
  id,
  left: 5_000,
  button: true,
  stays: false,
  settled: false,
  ...more,
});
const ask: SlotNeed = { id: "ask", kind: "ask" },
  stuck: SlotNeed = { id: "b1", kind: "stuck" },
  message: SlotNeed = { id: "m1", kind: "message" },
  review: SlotNeed = { id: "review", kind: "review" };
const world = (more: Partial<SlotWorld> = {}): SlotWorld => ({
  results: [],
  link: "hidden",
  needs: [],
  ...more,
});

describe("what shows first", () => {
  test("the whole order, whatever the order it comes in", () => {
    expect(
      rank(
        world({
          results: [result(3), result(2, { settled: true }), result(1)],
          link: "offline",
          needs: [review, message, stuck, ask],
        }),
      ),
    ).toEqual([
      "result:3",
      "result:1",
      "link:offline",
      "ask",
      "b1",
      "m1",
      "review",
      "result:2",
    ]);
  });
  test("Reconectando… only when nothing else is there; Conectado as Sem conexão", () => {
    expect(rank(world({ link: "reconnecting", needs: [review] }))).toEqual([
      "review",
      "link:reconnecting",
    ]);
    expect(rank(world({ link: "back", needs: [ask] }))[0]).toBe("link:back");
  });
  test("one shows, the rest waits, and it comes back when the first goes", () => {
    const first = decide(world({ needs: [message] }), SLOT_EMPTY, false);
    const both = decide(
      world({ needs: [message], results: [result(1)] }),
      first,
      false,
    );
    expect(both).toMatchObject({ shown: "result:1", waiting: ["m1"] });
    expect(decide(world({ needs: [message] }), both, false)).toMatchObject({
      shown: "m1",
      waiting: [],
    });
    expect(decide(world(), both, false)).toEqual(SLOT_EMPTY);
  });
});

describe("nothing swaps under the finger", () => {
  test("an open request stays while the connection drops", () => {
    const open = decide(world({ needs: [ask] }), SLOT_EMPTY, false);
    const drop = world({ needs: [ask], link: "offline" });
    const held = decide(drop, open, true);
    expect(held).toMatchObject({ shown: "ask", waiting: ["link:offline"] });
    expect(decide(drop, held, false).shown).toBe("link:offline");
  });
  test("what is no longer true goes also under the finger", () => {
    const open = decide(world({ needs: [ask, message] }), SLOT_EMPTY, false);
    expect(decide(world({ needs: [message] }), open, true).shown).toBe("m1");
  });
});

describe("the row pushes the conversation once", () => {
  test("a short result alone covers; what lasts pushes and does not go back", () => {
    const copied = decide(world({ results: [result(1)] }), SLOT_EMPTY, false);
    expect(copied.pushed).toBe(false);
    const more = world({ results: [result(1)], needs: [message] });
    const pushed = decide(more, copied, false);
    expect(pushed).toMatchObject({ shown: "result:1", pushed: true });
    // The message goes while the result still shows: the row keeps its place.
    expect(decide(world({ results: [result(1)] }), pushed, false).pushed).toBe(
      true,
    );
    expect(decide(world(), pushed, false).pushed).toBe(false);
  });
  test("a result with no end of its own, or the connection, pushes", () => {
    expect(
      decide(
        world({ results: [result(1, { stays: true })] }),
        SLOT_EMPTY,
        false,
      ).pushed,
    ).toBe(true);
    expect(
      decide(world({ link: "reconnecting" }), SLOT_EMPTY, false).pushed,
    ).toBe(true);
  });
});

describe("the time of a result", () => {
  test("with a button it runs only on screen, and not under the finger", () => {
    const list = [result(1)];
    expect(pass(list, 1_000, null, false).results[0]!.left).toBe(5_000);
    expect(pass(list, 1_000, 1, true).results[0]!.left).toBe(5_000);
    expect(pass(list, 1_000, 1, false).results[0]!.left).toBe(4_000);
    expect(pass(list, 5_000, 1, false)).toEqual({ results: [], ended: list });
  });
  test("without a button it always runs, also in the queue", () => {
    const list = [result(1, { button: false, left: 2_500 })];
    expect(pass(list, 2_500, null, false).ended).toHaveLength(1);
  });
  test("with no end of its own it goes down after its time, and stays", () => {
    const { results, ended } = pass(
      [result(1, { stays: true })],
      5_000,
      1,
      false,
    );
    expect(ended).toHaveLength(0);
    expect(results[0]).toMatchObject({ settled: true });
    expect(rank(world({ results, needs: [message] }))).toEqual([
      "m1",
      "result:1",
    ]);
  });
});

/** A clock the test moves by hand. */
function fakeClock() {
  let now = 0,
    next = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    schedule(fn: () => void, ms: number) {
      timers.set(++next, { at: now + ms, fn });
      return next;
    },
    cancel: (handle: unknown) => void timers.delete(handle as number),
    pending: () => timers.size,
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...timers].find(([, t]) => t.at <= end);
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = end;
    },
  };
}

describe("the results", () => {
  const texts = (bar: ReturnType<typeof createSnackbar>) =>
    get(bar.state).map((snack) => snack.text);
  test("the newest first; the one before comes back with the time it had", () => {
    const clock = fakeClock(),
      bar = createSnackbar(clock);
    const thread = bar.notice("Thread deletada", 5_000, {
      label: "Desfazer",
      run: () => {},
    });
    bar.watch(thread);
    clock.advance(2_000);
    const copied = bar.notice("Copiado");
    bar.watch(copied);
    expect(texts(bar)).toEqual(["Copiado", "Thread deletada"]);
    clock.advance(2_500);
    expect(texts(bar)).toEqual(["Thread deletada"]);
    bar.watch(thread);
    clock.advance(2_750);
    expect(texts(bar)).toEqual(["Thread deletada"]);
    clock.advance(250);
    expect(texts(bar)).toEqual([]);
    expect(clock.pending()).toBe(0);
  });
  test("Desfazer runs it; anything else ends it once", () => {
    const clock = fakeClock(),
      bar = createSnackbar(clock);
    const calls: string[] = [];
    const done = () =>
      bar.notice(
        "Feito",
        5_000,
        { label: "Desfazer", run: () => calls.push("undo") },
        { onend: () => calls.push("send") },
      );
    bar.retry(done());
    expect(calls).toEqual(["undo"]);
    bar.dismiss({ id: done() });
    expect(calls).toEqual(["undo", "send"]);
    bar.watch(done());
    clock.advance(5_000);
    expect(calls).toEqual(["undo", "send", "send"]);
    // A second Feito sends the first.
    done();
    done();
    expect(calls).toHaveLength(4);
    expect(get(bar.state)).toHaveLength(1);
  });
  test("a failure takes away the line that said it was done", () => {
    const bar = createSnackbar(fakeClock());
    bar.notice("Thread deletada", 5_000, { label: "Desfazer", run: () => {} });
    bar.notice("Não deu para deletar a thread.", 8_000, {
      label: "Tentar de novo",
      run: () => {},
    });
    expect(texts(bar)).toEqual(["Não deu para deletar a thread."]);
  });
  test("one until it is solved stays, after what waits", () => {
    const clock = fakeClock(),
      bar = createSnackbar(clock);
    const id = bar.notice("O arquivo não fechou.", null, {
      label: "Recarregar",
      run: () => {},
    });
    bar.watch(id);
    clock.advance(60_000);
    expect(get(bar.state)[0]).toMatchObject({ settled: true });
    expect(clock.pending()).toBe(0);
    bar.dismiss({ id });
    expect(get(bar.state)).toEqual([]);
  });
  test("a slot that went does not stop the watch of the next one", () => {
    const clock = fakeClock(),
      bar = createSnackbar(clock);
    const id = bar.notice("Feito", 1_000, { label: "Desfazer", run: () => {} });
    const stop = bar.watch(id, () => false);
    bar.watch(id, () => false);
    stop();
    clock.advance(1_000);
    expect(get(bar.state)).toEqual([]);
  });
  test("the tone comes from the catalogue's own punctuation", () => {
    expect(noticeTone("Copiado")).toBe("done");
    expect(noticeTone("Buscando a mensagem…")).toBe("info");
    expect(noticeTone("Esta thread não existe mais.")).toBe("failed");
    expect(noticeTone("Couldn't copy the link.", "Try again")).toBe("failed");
    expect(
      noticeTone("Link copiado. Qualquer pessoa vê este app.", "Desativar"),
    ).toBe("done");
  });
});

describe("what you marked and did not send", () => {
  test("stays per question, and goes only when it is cleared", () => {
    const marks = createAskMarks(),
      one = askMarkKey("ana@example.test", "room", 1),
      two = askMarkKey("ana@example.test", "room", 2);
    marks.set(one, { picked: [0, 2] });
    marks.set(one, { answer: "Início · Contato" });
    marks.set(two, { picked: [1] });
    // A send that fails clears nothing: the question comes back with both.
    expect(get(marks.state)[one]).toEqual({
      picked: [0, 2],
      answer: "Início · Contato",
    });
    marks.clear(one);
    expect(Object.keys(get(marks.state))).toEqual([two]);
  });
});
