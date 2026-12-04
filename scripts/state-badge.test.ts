// The one state badge (web/features/waits/badge.ts), notification = unread (Gimenes, 04/12): three states. A red number
// of the conversations unread for you (1 per conversation, even 1), else nothing; a conversation unread but not for
// you is bold on its row (the caller's `strong`), never a badge. No glyph, ring or pulse. The tooltip and the
// screen-reader label say why the number is there.
import { expect, test } from "bun:test";
import {
  badgeLabel,
  badgeTip,
  stateBadge,
  type BadgeWait,
} from "../web/features/waits/badge";
import { createApplicationCopy } from "../web/features/application/copy";

const w = (ref: string, text = "", author = ""): BadgeWait => ({
  ref,
  text,
  author,
});
const pt = createApplicationCopy("pt"),
  en = createApplicationCopy("en");

test("a number for what is unread for you, even 1; nothing else is a badge", () => {
  expect(stateBadge({ waits: [w("ue1")] })).toEqual({ kind: "wait", count: 1 });
  expect(stateBadge({ waits: [], count: 3 })).toEqual({
    kind: "wait",
    count: 3,
  });
  // A mention, a task in review, your agent's question, your thread: not the number (they are in "Pra fazer").
  expect(
    stateBadge({ waits: [w("m1"), w("t2"), w("a3"), w("b4"), w("e5")] }),
  ).toBeNull();
  // Unread but not for you is bold on the row, not a badge; nor is a thread of yours a ring any more.
  expect(stateBadge({ unread: 3 })).toBeNull();
  expect(stateBadge({ news: true, own: true })).toBeNull();
  expect(stateBadge({})).toBeNull();
});

test("the tooltip and the label say why, in the app's language", () => {
  expect(badgeTip({ waits: [w("ue1")] }, pt)).toEqual(["Não lida pra você"]);
  expect(badgeTip({ count: 3 }, en)).toEqual([
    "3 conversations unread for you",
  ]);
  expect(badgeLabel({ waits: [w("ue1")] }, pt)).toBe(
    "1 conversa não lida pra você",
  );
  expect(badgeLabel({ count: 2 }, en)).toBe("2 conversations unread for you");
  expect(badgeTip({ news: true }, pt)).toEqual(["Mensagens novas"]);
  expect(badgeLabel({ news: true }, en)).toBe("new messages");
  expect(badgeTip({}, pt)).toEqual([]);
});
