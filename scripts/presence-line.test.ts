import { expect, test } from "bun:test";
import {
  deferOff,
  dueOffs,
  GONE_AFTER,
  OFF_GRACE,
  startLine,
  presenceText,
  type PresenceEvent,
} from "../shared/presenceLine";
import { unreadLine } from "../shared/threadForYou";

const NAMES: Record<string, string> = {
  "ana@x.test": "Ana",
  "bia@x.test": "Bia",
  "caio@x.test": "Caio",
};
const name = (email: string) => NAMES[email] ?? email;
const on = (email: string, agent = "claude"): PresenceEvent => ({
  t: "listen",
  email,
  agent,
  on: true,
});
const off = (email: string, agent = "claude"): PresenceEvent => ({
  t: "listen",
  email,
  agent,
  on: false,
});
const join = (email: string): PresenceEvent => ({ t: "join", email });

test("a join is its own line", () => {
  expect(presenceText(join("ana@x.test"), name, false)).toBe(
    "Ana entrou na sala.",
  );
  expect(presenceText(join("bia@x.test"), name, true)).toBe(
    "Bia joined the room.",
  );
});

test("an agent's start and stop, with a full-width ＠ that mentions nobody", () => {
  expect(presenceText(on("ana@x.test"), name, false)).toBe(
    "＠claude de Ana começou a ouvir.",
  );
  expect(presenceText(off("ana@x.test"), name, false)).toBe(
    "＠claude de Ana parou de ouvir.",
  );
  expect(presenceText(on("ana@x.test", "codex"), name, true)).toBe(
    "Ana's ＠codex started listening.",
  );
  expect(presenceText(off("ana@x.test"), name, true)).toBe(
    "Ana's ＠claude stopped listening.",
  );
  expect(presenceText(on("ana@x.test"), name, false)).not.toContain("@");
});

test("events close together are still one line each: Bia joined, Caio joined, Ana's agent started", () => {
  let pending = {};
  const lines: string[] = [];
  for (const [i, e] of [
    join("bia@x.test"),
    join("caio@x.test"),
    on("ana@x.test"),
  ].entries()) {
    const r = deferOff(pending, e, i);
    pending = r.pending;
    if (r.post) lines.push(presenceText(r.post, name, false));
  }
  expect(lines).toEqual([
    "Bia entrou na sala.",
    "Caio entrou na sala.",
    "＠claude de Ana começou a ouvir.",
  ]);
});

test("an on, off, on flap shows the start once", () => {
  let pending = {};
  const posted: PresenceEvent[] = [];
  for (const [i, e] of [
    on("ana@x.test"),
    off("ana@x.test"),
    on("ana@x.test"),
  ].entries()) {
    const r = deferOff(pending, e, i * 1000);
    pending = r.pending;
    if (r.post) posted.push(r.post);
  }
  expect(posted).toEqual([on("ana@x.test")]);
  expect(dueOffs(pending, 10 * OFF_GRACE).due).toEqual([]);
});

test("a stop waits its grace: a start in time cancels it, else the alarm posts it", () => {
  const stop = deferOff({}, off("ana@x.test"), 100);
  expect(stop.post).toBeNull();
  // The listener woke to read the room and listens again: nothing to show.
  expect(deferOff(stop.pending, on("ana@x.test"), 200)).toEqual({
    pending: {},
    post: null,
  });
  // A start with no stop waiting shows; a join is never held.
  expect(deferOff({}, on("ana@x.test"), 200).post).toEqual(on("ana@x.test"));
  expect(
    deferOff(stop.pending, { t: "join", email: "bia@x.test" }, 200).post,
  ).toEqual({ t: "join", email: "bia@x.test" });
  expect(dueOffs(stop.pending, 100 + OFF_GRACE - 1)).toEqual({
    due: [],
    pending: stop.pending,
    next: 100 + OFF_GRACE,
  });
  expect(dueOffs(stop.pending, 100 + OFF_GRACE)).toEqual({
    due: [off("ana@x.test")],
    pending: {},
    next: null,
  });
});

test("a listen after a work cycle is no start: only an agent that was gone gets the line", () => {
  const now = 10 * GONE_AFTER;
  // Never listened in the room, or its stop was seen (the hub's stop deletes the heartbeat row): a start.
  expect(startLine(null, now)).toBe(true);
  // It left listen to work for 15 or 30 min (no stop: its Claude still lives) and listens again: nothing to show.
  expect(startLine(now - 15 * 60_000, now)).toBe(false);
  expect(startLine(now - 30 * 60_000, now)).toBe(false);
  expect(startLine(now - GONE_AFTER + 1, now)).toBe(false);
  // No listen for GONE_AFTER (its machine died without a stop): it was gone.
  expect(startLine(now - GONE_AFTER, now)).toBe(true);
  expect(GONE_AFTER).toBeGreaterThan(OFF_GRACE);
});

test("a presence line is no unread message", () => {
  const line = {
    id: 1,
    author: "ai",
    kind: null,
    tag: "presence",
    text: "Ana entrou na sala.",
  };
  expect(unreadLine(line, "bia@x.test")).toBe(false);
  expect(unreadLine({ ...line, tag: null }, "bia@x.test")).toBe(true);
});
