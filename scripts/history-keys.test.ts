// The history's keys (web/features/navigation/historyKeys.ts): ⌘[ / ⌘] on a Mac, nothing the app takes elsewhere.
import { describe, expect, test } from "bun:test";
import { historyStep } from "../web/features/navigation/historyKeys";

const key = (fields: Partial<Parameters<typeof historyStep>[0]>) => ({
  key: "",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  defaultPrevented: false,
  ...fields,
});

describe("historyStep", () => {
  test("⌘[ is Back and ⌘] is Forward on a Mac", () => {
    expect(historyStep(key({ key: "[", metaKey: true }), true)).toBe(-1);
    expect(historyStep(key({ key: "]", metaKey: true }), true)).toBe(1);
  });
  test("an editor that took the key (CodeMirror's indent) keeps it", () => {
    expect(
      historyStep(
        key({ key: "[", metaKey: true, defaultPrevented: true }),
        true,
      ),
    ).toBeNull();
  });
  test("not with another modifier, not off a Mac, not Alt+arrows (the browser's)", () => {
    expect(
      historyStep(key({ key: "[", metaKey: true, shiftKey: true }), true),
    ).toBeNull();
    expect(
      historyStep(key({ key: "[", metaKey: true, altKey: true }), true),
    ).toBeNull();
    expect(historyStep(key({ key: "[", ctrlKey: true }), false)).toBeNull();
    expect(historyStep(key({ key: "[", metaKey: true }), false)).toBeNull();
    expect(
      historyStep(key({ key: "ArrowLeft", altKey: true }), false),
    ).toBeNull();
    expect(historyStep(key({ key: "[" }), true)).toBeNull();
  });
});
