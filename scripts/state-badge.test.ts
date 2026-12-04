// The one state badge (web/features/waits/badge.ts): the glyph of the highest state (b › a › m › t › r › u › unread › e),
// the number of actions when more than 1, red only for b and a, purple for m, t and r, grey for unread, a hollow ring
// for a thread of yours (orange once stale). A pt-BR tooltip line per state and a screen-reader label.
import { expect, test } from "bun:test";
import {
  BADGE_ICON,
  BADGE_ORDER,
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

test("the highest state wins; the number counts actions", () => {
  expect(stateBadge({ waits: [w("m1"), w("b2"), w("t3")], unread: 4 })).toEqual(
    { kind: "wait", top: "b", tier: "block", count: 3, pulse: true },
  );
  expect(stateBadge({ waits: [w("a1"), w("m2")] })).toMatchObject({
    top: "a",
    tier: "block",
    count: 2,
  });
  expect(stateBadge({ waits: [w("m1"), w("m2"), w("r3")] })).toMatchObject({
    top: "m",
    tier: "you",
    count: 1,
  });
  expect(stateBadge({ waits: [w("t1")] })).toMatchObject({
    top: "t",
    tier: "you",
  });
  expect(stateBadge({ waits: [w("r1")] })).toMatchObject({ top: "r" });
  // The server's number wins (no cap); waits past the list's cap: a number with no glyph.
  expect(stateBadge({ waits: [w("m1")], count: 5 })).toMatchObject({
    count: 5,
  });
  expect(stateBadge({ waits: [], count: 2 })).toMatchObject({
    top: null,
    tier: "you",
    count: 2,
  });
});

test("unread only when nothing waits; a thread of yours is a ring, orange once stale", () => {
  expect(stateBadge({ waits: [], unread: 3 })).toEqual({
    kind: "unread",
    n: 3,
    tier: "news",
  });
  expect(stateBadge({ unread: "dot" })).toMatchObject({ n: "dot" });
  expect(stateBadge({ own: true })).toEqual({ kind: "own", stale: false });
  expect(stateBadge({ waits: [w("e1", "doing|1/2", "ai")] })).toEqual({
    kind: "own",
    stale: true,
  });
  expect(stateBadge({ waits: [w("e1", "review|2/2", "")] })).toEqual({
    kind: "own",
    stale: false,
  });
  expect(
    stateBadge({ waits: [w("e1", "review|2/2", ""), w("m2")] }),
  ).toMatchObject({ kind: "wait", top: "m", count: 1 });
  expect(stateBadge({})).toBeNull();
});

test("a tooltip line per state and a label for a screen reader, in the app's language", () => {
  const input = {
    waits: [w("b1"), w("m2"), w("m3"), w("e4", "doing|0/1", "ai")],
    unread: 3,
  };
  expect(badgeTip(input, pt)).toEqual([
    "Seu agent está travado no terminal, esperando sua permissão",
    "2 mensagens pra você",
    "3 mensagens não lidas",
    "Thread sua parada há 3 dias",
  ]);
  expect(badgeLabel(input, pt)).toBe(
    "Espera você: agent travado, 2 × mensagem pra você; 3 não lidas; sua thread, parada",
  );
  expect(badgeLabel({ waits: [w("a1")] }, en)).toBe(
    "Waiting on you: agent question",
  );
  expect(badgeTip({ own: true }, pt)).toEqual(["Thread sua, aberta"]);
});

// A thread's news (u, Gimenes): a thread that is for you shows a red pill with a message glyph, after r and before
// plain unread; a thread that is not for you shows only a small dot, never a number.
test("u: the news of a thread of yours, after r, before unread; other news is a dot", () => {
  expect(stateBadge({ waits: [w("ue1")], unread: 3 })).toEqual({
    kind: "wait",
    top: "u",
    tier: "you",
    count: 1,
    pulse: false,
  });
  expect(stateBadge({ waits: [w("ue1"), w("r2")] })).toMatchObject({
    top: "r",
    count: 1,
  });
  expect(stateBadge({ waits: [w("ue1"), w("t2")] })).toMatchObject({
    top: "t",
    count: 2,
  });
  expect(BADGE_ICON.u).toBe("message-circle-01");
  expect(BADGE_ORDER.indexOf("u")).toBe(BADGE_ORDER.indexOf("r") + 1);
  expect(stateBadge({ news: true })).toEqual({ kind: "news" });
  expect(stateBadge({ waits: [w("ue1")], news: true })).toMatchObject({
    kind: "wait",
  });
  expect(stateBadge({ news: true, own: true })).toEqual({ kind: "news" });
  expect(badgeTip({ waits: [w("ue1")] }, pt)).toEqual([
    "Novidade numa conversa sua",
  ]);
  expect(badgeLabel({ waits: [w("ue1")] }, pt)).toBe(
    "Espera você: novidade numa conversa sua",
  );
  expect(badgeTip({ waits: [w("ue1"), w("ue2")] }, en)).toEqual([
    "News in 2 conversations of yours",
  ]);
  expect(badgeTip({ news: true }, pt)).toEqual(["Mensagens novas"]);
  expect(badgeLabel({ news: true }, en)).toBe("new messages");
});
