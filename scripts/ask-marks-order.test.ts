// What you marked in a question of your Claude, as it is at the moment that the card acts on it: the next question of
// the slider and "Enviar tudo" read it in the same press. The same steps passed when the marks were a Svelte store.
//   bun test scripts/ask-marks-order.test.ts
import { afterEach, expect, test } from "bun:test";
import type { Message, Room } from "../shared/room";
import type { Reading } from "../web/lib/cell.svelte";
import { AskAnswers } from "../web/features/composer/ask/answers.svelte";
import {
  askMarkKey,
  askMarks,
  createAskMarks,
} from "../web/features/composer/askMarks";

const now = <T>(state: Reading<T>) => state.peek();
const me = "ana@example.test",
  room = { id: "room", me } as unknown as Room;
const question = (id: number, multi = false) =>
  ({
    id,
    thread: "main",
    author: me,
    kind: "agent",
    choices: JSON.stringify({ options: ["Verde", "Roxo"], multi }),
  }) as unknown as Message;
const key = (id: number) => askMarkKey(me, "room", id);
afterEach(() => [1, 2].forEach((id) => askMarks.clear(key(id))));

/** The answers of a card with these questions. `at`: the one on screen. */
function card(asks: Message[]) {
  const log: unknown[] = [];
  let at = 0;
  const answers = new AskAnswers({
    props: {
      asks,
      room,
      sending: false,
      onanswer: (list: { ask: Message; text: string }[]) =>
        log.push(["send", ...list.map(({ ask, text }) => `${ask.id}:${text}`)]),
    } as never,
    get marks() {
      return now(askMarks.state);
    },
    focus: { hold() {} } as never,
    get current() {
      return asks[at];
    },
    next(from) {
      log.push(["next", from, answers.of(asks[at]!), answers.all]);
      at++;
      return asks.length > 1;
    },
  });
  return { answers, log };
}

test("the answer is kept before the slider looks for the next question, and before all are sent", () => {
  const { answers, log } = card([question(1), question(2)]);
  const first = answers.rows.findIndex((row) => row.kind === "option");
  answers.choose(first);
  answers.choose(first + 1);
  answers.sendAll();
  expect(log).toEqual([
    ["next", 1, "Verde", false],
    ["next", 2, "Roxo", true],
    ["send", "1:Verde", "2:Roxo"],
  ]);
});

test("one question alone is sent in the press that answers it", () => {
  const { answers, log } = card([question(1)]);
  answers.choose(answers.rows.findIndex((row) => row.kind === "option"));
  expect(log).toEqual([
    ["next", 1, "Verde", true],
    ["send", "1:Verde"],
  ]);
});

test("options marked one after the other in one turn all stay", () => {
  const { answers } = card([question(1, true)]);
  const first = answers.rows.findIndex((row) => row.kind === "option");
  answers.choose(first);
  answers.choose(first + 1);
  expect(answers.picked).toEqual([0, 1]);
  answers.choose(first);
  expect(answers.picked).toEqual([1]);
});

test("a question with no mark is cleared: the marks are the same object", () => {
  const marks = createAskMarks();
  marks.set(key(1), { picked: [1] });
  const before = now(marks.state);
  marks.clear(key(2));
  expect(now(marks.state)).toBe(before);
});
