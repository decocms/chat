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
import { noteRow } from "../web/features/composer/slotRows";
import { noticeTone, snackIcon } from "../web/features/snackbar/model";
import { createSnackbar, snackbar } from "../web/features/snackbar/store";
import { createInteractiveSession } from "../web/features/chat-interactive/session";
import type { Room } from "../shared/room";

const result = (id: number, more: Partial<SlotResult> = {}): SlotResult => ({
  id,
  left: 5_000,
  waits: true,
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
    const list = [result(1, { waits: false, left: 2_500 })];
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
    now: () => now,
    schedule(fn: () => void, ms: number) {
      timers.set(++next, { at: now + ms, fn });
      return next;
    },
    cancel: (handle: unknown) => void timers.delete(handle as number),
    pending: () => timers.size,
    /** Time goes by and no timer runs. */
    jump: (ms: number) => void (now += ms),
    /** The browser runs the timers once, this late. */
    late(ms: number) {
      now += ms;
      const due = [...timers.values()];
      timers.clear();
      for (const timer of due) timer.fn();
    },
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

describe("while you write the answer of a request", () => {
  const answering: SlotNeed = { id: "ask", kind: "ask", pinned: true };
  test("its row stays over a result, no connection and another request; they wait", () => {
    for (const held of [false, true])
      for (const before of [
        SLOT_EMPTY,
        { ...SLOT_EMPTY, shown: "result:1", pushed: true },
      ])
        expect(
          decide(
            world({
              results: [result(1)],
              link: "offline",
              needs: [stuck, answering],
            }),
            before,
            held,
          ),
        ).toMatchObject({
          shown: "ask",
          waiting: ["result:1", "link:offline", "b1"],
        });
  });
  test("back to a request that only waits, the result shows", () => {
    expect(
      decide(
        world({ results: [result(1)], needs: [ask] }),
        { ...SLOT_EMPTY, shown: "ask", pushed: true },
        false,
      ).shown,
    ).toBe("result:1");
  });
});

describe("an error of the field itself while you write the answer", () => {
  const pinned: SlotNeed = { ...ask, pinned: true };
  const writing = decide(world({ needs: [pinned] }), SLOT_EMPTY, false);
  const during = (...results: SlotResult[]) =>
    decide(world({ needs: [pinned, message], results }), writing, false);
  const error = (id: number, more: Partial<SlotResult> = {}) =>
    result(id, { field: true, ...more });

  test("takes the place of the detail; the row stays, and nothing else shows", () => {
    expect(writing.note).toBeNull();
    expect(during(error(1))).toMatchObject({
      shown: "ask",
      note: "result:1",
      waiting: ["m1"],
    });
  });
  test("another result and Sem conexão still wait", () => {
    expect(during(result(1))).toMatchObject({
      note: null,
      waiting: ["result:1", "m1"],
    });
    expect(
      decide(
        world({
          needs: [pinned],
          results: [result(2), error(1)],
          link: "offline",
        }),
        writing,
        false,
      ),
    ).toMatchObject({
      shown: "ask",
      note: "result:1",
      waiting: ["result:2", "link:offline"],
    });
  });
  test("it is not shown again as a row after you go back", () => {
    const noted = during(error(1));
    const back = decide(
      world({ needs: [ask], results: [error(1)] }),
      noted,
      false,
    );
    expect(back).toMatchObject({ shown: "ask", note: null, waiting: [] });
    // Nor when the slot is decided again, nor while you answer again.
    const again = decide(
      world({ needs: [ask], results: [error(1)] }),
      back,
      false,
    );
    expect(again.shown).toBe("ask");
    expect(
      decide(world({ needs: [pinned], results: [error(1)] }), again, false)
        .note,
    ).toBeNull();
  });
  test("a newer one takes its place, and the older one does not come back", () => {
    const both = decide(
      world({ needs: [pinned], results: [error(2), error(1)] }),
      during(error(1)),
      false,
    );
    expect(both).toMatchObject({ note: "result:2", waiting: [] });
    const ended = decide(
      world({ needs: [pinned], results: [error(1)] }),
      both,
      false,
    );
    expect(ended).toMatchObject({ shown: "ask", note: null, waiting: [] });
  });
  test("when you do not write an answer, it is a row as before", () => {
    expect(
      decide(world({ needs: [ask], results: [error(1)] }), SLOT_EMPTY, false),
    ).toMatchObject({ shown: "result:1", note: null, waiting: ["ask"] });
  });
  test("the row keeps its title and buttons; only the icon and the detail change", () => {
    const row = {
      icon: "clock" as const,
      title: "O texto conta como Negar",
      short: "Conta como Negar",
      detail: "Bash · publicar",
      actions: [{ key: "back", label: "Voltar" }],
    };
    const store = createSnackbar();
    const id = store.show("generic", undefined, "Arquivo grande demais.", {
      field: true,
    });
    const next = noteRow(row, store.current()!, (text) => text);
    expect(next).toEqual({
      ...row,
      icon: snackIcon("failed"),
      tone: "failed",
      detail: "Arquivo grande demais.",
      note: id,
    });
    expect(next.actions).toBe(row.actions);
    store.dismiss();
  });
});

describe("the results", () => {
  const texts = (bar: ReturnType<typeof createSnackbar>) =>
    bar.state.peek().map((snack) => snack.text);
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
    expect(bar.state.peek()).toHaveLength(1);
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
  test("a new failure does not end Desfazer: its action is not sent early", () => {
    const bar = createSnackbar(fakeClock()),
      calls: string[] = [];
    const done = bar.notice(
      "Feito",
      5_000,
      { label: "Desfazer", run: () => calls.push("undo") },
      { tone: "done", onend: () => calls.push("send") },
    );
    bar.fail("boom", "Não deu para mover a sala.");
    expect(calls).toEqual([]);
    expect(texts(bar)).toEqual(["Não deu para mover a sala.", "Feito"]);
    bar.retry(done);
    expect(calls).toEqual(["undo"]);
  });
  test("the time is the clock's, not the number of ticks (a tab in the background)", () => {
    const clock = fakeClock(),
      bar = createSnackbar(clock),
      calls: string[] = [];
    bar.watch(
      bar.notice(
        "Feito",
        5_000,
        { label: "Desfazer", run: () => {} },
        { onend: () => calls.push("send") },
      ),
    );
    clock.late(60_000);
    expect(calls).toEqual(["send"]);
    // One that comes while the timer is late starts with all its time.
    bar.notice("Copiado", 60_000);
    clock.jump(50_000);
    bar.watch(bar.notice("Link copiado", 2_500));
    clock.advance(2_250);
    expect(texts(bar)).toEqual(["Link copiado", "Copiado"]);
    clock.advance(250);
    expect(texts(bar)).toEqual(["Copiado"]);
  });
  test("a failure that nobody saw yet waits; a done line does not", () => {
    const clock = fakeClock(),
      bar = createSnackbar(clock);
    bar.show("generic", undefined, "Até 10 arquivos por mensagem.");
    bar.notice("Copiado");
    bar.watch(null);
    clock.advance(60_000);
    expect(texts(bar)).toEqual(["Até 10 arquivos por mensagem."]);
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
    expect(bar.state.peek()[0]).toMatchObject({ settled: true });
    expect(clock.pending()).toBe(0);
    bar.dismiss({ id });
    expect(bar.state.peek()).toEqual([]);
  });
  test("a slot that went does not stop the watch of the next one", () => {
    const clock = fakeClock(),
      bar = createSnackbar(clock);
    const id = bar.notice("Feito", 1_000, { label: "Desfazer", run: () => {} });
    const stop = bar.watch(id, () => false);
    bar.watch(id, () => false);
    stop();
    clock.advance(1_000);
    expect(bar.state.peek()).toEqual([]);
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
    expect(marks.state.peek()[one]).toEqual({
      picked: [0, 2],
      answer: "Início · Contato",
    });
    marks.clear(one);
    expect(Object.keys(marks.state.peek())).toEqual([two]);
  });
});

describe("a vote that did not go", () => {
  test("its button goes with the poll", async () => {
    const poll = {
      id: "p1",
      author: "ana@example.test",
      question: "Qual cor?",
      options: ["Verde", "Roxo"],
      multi: false,
      closed: false,
      votes: [[], []],
    };
    const session = createInteractiveSession(
      "room",
      1,
      () => {},
      undefined,
      "poll",
    );
    session.sync({
      id: "room",
      me: "ana@example.test",
      members: ["ana@example.test"],
      messages: [
        { id: 1, thread: "main", author: "ana@example.test", poll: "p1" },
      ],
      polls: { p1: poll },
    } as unknown as Room);
    await session.vote(0, async () => ({ ok: false, error: "boom" }));
    const left = () => snackbar.state.peek().map((snack) => snack.text);
    expect(left()).toEqual(["Não deu para registrar o voto."]);
    session.dispose();
    expect(left()).toEqual([]);
  });
});
