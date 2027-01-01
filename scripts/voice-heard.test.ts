// The voice messages that you played (web/features/voice/heard.ts): kept on this device in the same step, the newest
// 500, and one that you played before changes nothing. The same steps passed on a Svelte store.
//   bun test scripts/voice-heard.test.ts
import { afterAll, expect, test } from "bun:test";
import { get } from "svelte/store";

const KEY = "vb:heard";
const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
let kept = JSON.stringify(["old", 7, null]),
  writes = 0,
  refused = false;
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => (key === KEY ? kept : null),
    setItem: (_: string, value: string) => {
      if (refused) throw Error("full");
      writes++;
      kept = value;
    },
  },
});
afterAll(() => {
  if (before) Object.defineProperty(globalThis, "localStorage", before);
  else Reflect.deleteProperty(globalThis, "localStorage");
});
// After the storage is there: the module reads it when it loads. Its own copy, as another test can load it first.
const source = "../web/features/voice/heard?kept";
const { hearVoice, heardVoices } = (await import(
  source
)) as typeof import("../web/features/voice/heard");
const heard = () => get(heardVoices);

test("what you played is there and saved on the next line, and only once", () => {
  expect([...heard()]).toEqual(["old"]);
  hearVoice("new");
  expect([[...heard()], JSON.parse(kept), writes]).toEqual([
    ["old", "new"],
    ["old", "new"],
    1,
  ]);
  const same = heard();
  hearVoice("old");
  expect(heard()).toBe(same);
  expect(writes).toBe(1);
});

test("with no place to save, it is heard until the page goes", () => {
  refused = true;
  hearVoice("unsaved");
  refused = false;
  expect(heard().has("unsaved")).toBe(true);
  expect(JSON.parse(kept)).not.toContain("unsaved");
});

test("only the newest 500 stay", () => {
  for (let at = 0; at < 500; at++) hearVoice(`v${at}`);
  expect([heard().size, heard().has("old"), heard().has("v0")]).toEqual([
    500,
    false,
    true,
  ]);
  expect(JSON.parse(kept)).toEqual([...heard()]);
});
