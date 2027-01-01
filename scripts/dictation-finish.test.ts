// What sending waits for while a dictation is finished (web/features/composer/dictation.ts `finish`): the words, or the
// answer that they did not come in time, so the phone's composer keeps the draft and does not send half of it.
import { expect, test } from "bun:test";
import { createDictationController } from "../web/features/composer/dictation";

function dictation() {
  let text = "Fechado.",
    revision = 1,
    ended = () => {},
    answer = (_text: string) => {};
  const timers = new Map<number, { run: () => void; ms: number }>();
  let last = 0;
  const errors: string[] = [];
  const controller = createDictationController({
    capture: async () => ({
      type: "audio/webm",
      start(chunk, done) {
        chunk(new Blob([new Uint8Array(4_000)]));
        ended = done;
      },
      stop: () => ended(),
      dispose() {},
    }),
    transcribe: () => new Promise((done) => (answer = done)),
    clock: {
      schedule: (run: () => void, ms: number) => {
        timers.set(++last, { run, ms });
        return last;
      },
      cancel: (id: unknown) => void timers.delete(id as number),
    },
    locale: "pt-BR",
    read: () => ({ text, start: 0, end: 0, revision }),
    write: (next) => {
      text = next;
      revision++;
    },
    current: () => true,
    canStart: () => true,
    recording() {},
    refining() {},
    error: (value) => void (value && errors.push(value)),
    ended() {},
  });
  return {
    controller,
    errors,
    text: () => text,
    answer: (value: string) => answer(value),
    pass: (ms: number) =>
      [...timers.values()]
        .filter((one) => one.ms === ms)
        .forEach((one) => one.run()),
  };
}
const settled = () => new Promise((done) => setTimeout(done, 5));

test("the words that come are in what is sent", async () => {
  const one = dictation();
  await one.controller.start();
  const sent = one.controller.finish();
  await settled();
  one.answer("Pode publicar.");
  expect(await sent).toEqual({ text: "Fechado. Pode publicar.", revision: 2 });
  expect(one.errors).toEqual([]);
});

test("words that do not come in time say so, and the draft stays", async () => {
  const one = dictation();
  await one.controller.start();
  const sent = one.controller.finish();
  await settled();
  one.pass(8_000);
  expect(await sent).toEqual({ text: "Fechado.", revision: 1, late: true });
  expect(one.text()).toBe("Fechado.");
});

test("closing the composer ends the recording, and its words still come", async () => {
  const one = dictation();
  await one.controller.start();
  one.controller.stop();
  await settled();
  one.answer("Amanhã eu vejo.");
  await settled();
  expect(one.text()).toBe("Fechado. Amanhã eu vejo.");
  expect(one.controller.working()).toBe(false);
});
