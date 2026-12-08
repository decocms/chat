import { expect, test } from "bun:test";
import { codexNewsKey, codexWakeFallbackDelay, deliverCodexWake, listenerPresencePid } from "../cli/codexWake";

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

test("the Codex listener registers the Codex pid with the hub, else its own pid", () => {
  const claude = () => 4242;
  expect(listenerPresencePid(true, "777", 100, claude)).toBe(777);
  expect(listenerPresencePid(true, undefined, 100, claude)).toBe(100);
  for (const bad of ["", "0", "1", "-5", "12.5", "abc", "777x"])
    expect(listenerPresencePid(true, bad, 100, claude)).toBe(100);
  expect(listenerPresencePid(false, "777", 100, claude)).toBe(4242);
});
