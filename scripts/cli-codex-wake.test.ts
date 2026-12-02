import { expect, test } from "bun:test";
import { codexNewsKey, codexWakeFallbackDelay } from "../cli/codexWake";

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
