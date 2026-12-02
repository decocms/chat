import { expect, test } from "bun:test";
import { codexNewsKey, codexWakeFallbackDelay, deliverCodexWake } from "../cli/codexWake";

test("the no-socket listener backs off while Codex reads an already-queued message", () => {
  expect(codexWakeFallbackDelay("room:42", "room:42", 100, 101)).toBe(60_000);
  expect(codexWakeFallbackDelay("room:43", "room:42", 100, 101)).toBe(2_000);
  expect(codexWakeFallbackDelay("room:42", "room:42", 100, 10 * 60_000 + 101)).toBe(2_000);
});

test("separate briefs in the same room wake Codex while unread messages keep a stable key", () => {
  const brief = [{ room_id: "room", brief: true }];
  const unread = [{ room_id: "room", last_id: 42 }];
  expect(codexNewsKey(brief, () => "first")).not.toBe(codexNewsKey(brief, () => "second"));
  expect(codexNewsKey(unread, () => "first")).toBe(codexNewsKey(unread, () => "second"));
});

test("a failed queue attempt retries the consumed brief before polling again", async () => {
  let polls = 0;
  let pending = false;
  let notice = "";
  const delivered: string[] = [];
  const poll = async () => {
    notice = ++polls === 1 ? "brief" : "";
    return !!notice;
  };
  const deliver = async () => {
    delivered.push(notice);
    pending = delivered.length === 1; // first queue attempt fails
    return false;
  };
  await deliverCodexWake(pending, poll, deliver);
  await deliverCodexWake(pending, poll, deliver);
  await deliverCodexWake(pending, poll, deliver);
  expect(delivered).toEqual(["brief", "brief"]);
  expect(polls).toBe(2);
});
