// "Pedido de ok" (src/reviewAskRules.ts, Pamela, deco.chat thread 3bf05c29): each task in review has its own ask, a
// newer ask about the same task replaces it, the owner's message answers it, and a review with no ask goes back to doing.
import { expect, test } from "bun:test";
import {
  REVIEW_HANDOFF_MS,
  answeredBy,
  approves,
  askOnReview,
  askTarget,
  choiceOptions,
  isReviewAsk,
  reviewAsking,
  reviewGhost,
  type ReviewRow,
} from "../src/reviewAskRules";

const NOW = 1_800_000_000_000;
const AGENT = "agent@example.com";
const row = (p: Partial<ReviewRow> & { id: string }): ReviewRow => ({
  title: `Tarefa ${p.id}`,
  review_by: AGENT,
  review_ts: NOW - 60_000,
  review_msg: null,
  ...p,
});

test("an ask is choices (not the hook's own question) or a delivery", () => {
  expect(isReviewAsk({ choices: true, done: false, hookAsk: false })).toBe(
    true,
  );
  expect(isReviewAsk({ choices: false, done: true, hookAsk: false })).toBe(
    true,
  );
  expect(isReviewAsk({ choices: true, done: false, hookAsk: true })).toBe(
    false,
  );
  expect(isReviewAsk({ choices: false, done: false, hookAsk: false })).toBe(
    false,
  );
});

test("supersede: a newer ask about the same task replaces the older one", () => {
  const tasks = [row({ id: "a", review_msg: 10, ask_text: "PR 1" })];
  expect(askTarget(tasks, { text: "Ajustei, olha de novo" })).toBe("a");
});

test("supersede: with several tasks, the ask goes to the one it is about", () => {
  const tasks = [
    row({
      id: "a",
      title: "Tela de login",
      review_msg: 10,
      ask_text: "https://github.com/o/r/pull/1",
    }),
    row({
      id: "b",
      title: "Chip do pedido",
      review_msg: 12,
      ask_text: "https://github.com/o/r/pull/2",
    }),
  ];
  // The post names it.
  expect(askTarget(tasks, { text: "ok?", task: "a" })).toBe("a");
  // The same pull request.
  expect(
    askTarget(tasks, { text: "CI verde: https://github.com/o/r/pull/2" }),
  ).toBe("b");
  // Its title.
  expect(askTarget(tasks, { text: "A tela de login ficou assim" })).toBe("a");
  // Nothing says which: no task changes, each keeps its own ask.
  expect(askTarget(tasks, { text: "Pode olhar?" })).toBeNull();
});

test("a task with no ask yet takes the agent's next ask", () => {
  const tasks = [
    row({ id: "a", review_msg: 10 }),
    row({ id: "b", review_msg: null, review_ts: NOW }),
  ];
  expect(askTarget(tasks, { text: "Pode olhar?" })).toBe("b");
});

test("on review: the named message, else the newest open ask", () => {
  expect(
    askOnReview({ named: 7, asks: [], held: new Set(), ownerLast: 0 }),
  ).toBe(7);
  expect(
    askOnReview({
      asks: [
        { id: 5, replied: false },
        { id: 9, replied: false },
        { id: 11, replied: true },
      ],
      held: new Set([9]),
      ownerLast: 0,
    }),
  ).toBe(5);
  // The owner wrote after it: that ask is old.
  expect(
    askOnReview({
      asks: [{ id: 5, replied: false }],
      held: new Set(),
      ownerLast: 6,
    }),
  ).toBeNull();
});

test("owner reply resolves: a reply to an ask answers that task only", () => {
  const pending = [
    row({ id: "a", review_msg: 10 }),
    row({ id: "b", review_msg: 20 }),
  ];
  expect(answeredBy(pending, { id: 30, reply_to: 10 })).toEqual(["a"]);
  expect(answeredBy(pending, { id: 30, reply_to: 20 })).toEqual(["b"]);
});

test("owner reply resolves: a loose message answers the one waiting ask", () => {
  const one = [row({ id: "a", review_msg: 10 })];
  expect(answeredBy(one, { id: 30 })).toEqual(["a"]);
  // A reply to another post of the same agent counts as loose.
  expect(
    answeredBy(one, { id: 30, reply_to: 25, replyToAuthor: AGENT }),
  ).toEqual(["a"]);
  // A reply to someone else answers nothing.
  expect(
    answeredBy(one, { id: 30, reply_to: 25, replyToAuthor: "x@y.z" }),
  ).toEqual([]);
  // An ask newer than the message is not answered by it.
  expect(answeredBy(one, { id: 5 })).toEqual([]);
});

test("owner reply resolves: with two asks waiting, a loose message answers none (the agent moves them)", () => {
  const pending = [
    row({ id: "a", review_msg: 10 }),
    row({ id: "b", review_msg: 20 }),
  ];
  expect(answeredBy(pending, { id: 30 })).toEqual([]);
  expect(
    answeredBy(pending, { id: 30, reply_to: 25, replyToAuthor: AGENT }),
  ).toEqual([]);
  // Only the ask older than the message waits: it is the one.
  expect(answeredBy(pending, { id: 15 })).toEqual(["a"]);
});

test("the approving choice makes the task done; any other answer does not", () => {
  const choices = choiceOptions(
    JSON.stringify({
      options: ["Pode mergear", "Quero ajustar"],
      multi: false,
    }),
  );
  expect(approves(choices, { text: "Pode mergear", reply_to: 10 }, 10)).toBe(
    true,
  );
  expect(approves(choices, { text: "Quero ajustar", reply_to: 10 }, 10)).toBe(
    false,
  );
  // Typed, not the choice: the agent reads it (doing).
  expect(
    approves(
      choices,
      { text: "pode mergear mas troca o título", reply_to: 10 },
      10,
    ),
  ).toBe(false);
  expect(approves(choices, { text: "Pode mergear" }, 10)).toBe(false);
  expect(approves(null, { text: "Aprovar", reply_to: 10 }, 10)).toBe(false);
});

test("no ask → doing: an agent's review with no ask after the handoff is a ghost", () => {
  expect(
    reviewGhost(
      {
        review_by: AGENT,
        review_msg: null,
        review_ts: NOW - REVIEW_HANDOFF_MS - 1,
      },
      NOW,
    ),
  ).toBe(true);
  // Still in its handoff.
  expect(
    reviewGhost(
      { review_by: AGENT, review_msg: null, review_ts: NOW - 1000 },
      NOW,
    ),
  ).toBe(false);
  // It has an ask.
  expect(
    reviewGhost({ review_by: AGENT, review_msg: 3, review_ts: 0 }, NOW),
  ).toBe(false);
  // A person chose review.
  expect(
    reviewGhost({ review_by: null, review_msg: null, review_ts: null }, NOW),
  ).toBe(false);
});

test("a task waits on its owner only with an ask, or when a person chose review", () => {
  expect(reviewAsking({ review_by: AGENT, review_msg: null })).toBe(false);
  expect(reviewAsking({ review_by: AGENT, review_msg: 4 })).toBe(true);
  expect(reviewAsking({ review_by: null, review_msg: null })).toBe(true);
});
