// The folder of the pinned rooms (web/features/application/pins/pins.svelte.ts): what it does with a click, and when
// it reads what this browser kept.
//   bun test scripts/pinned-folder.test.ts
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createCell } from "../web/lib/cell.svelte";
import { Pins } from "../web/features/application/pins/pins.svelte";
import type { PinnedThreads } from "../web/features/application/pinnedThreads";

// The browser build's, as the module under test (scripts/svelte-modules.ts).
const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
const threads = { read: async () => {} } as unknown as PinnedThreads;
const real = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
let kept: Map<string, string>, writes: boolean;
beforeEach(() => {
  kept = new Map();
  writes = true;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem(key: string, value: string) {
        if (!writes) throw new Error("QuotaExceededError");
        kept.set(key, value);
      },
    },
  });
});
afterEach(() => {
  if (real) Object.defineProperty(globalThis, "localStorage", real);
  else Reflect.deleteProperty(globalThis, "localStorage");
});
/** The folder of an account that changes as the app's does: a new object for each update. */
function folder() {
  const account = createCell({ email: "ana@example.test", online: 0 });
  let pins!: Pins;
  const stop = effect_root(() => {
    pins = new Pins(() => account.current.email, threads);
  });
  flush();
  const set = (change: { email?: string; online?: number }) => {
    account.update((value) => ({ ...value, ...change }));
    flush();
  };
  return { pins, set, stop };
}

test("a closed folder stays closed when the account changes and the storage refuses writes", () => {
  writes = false;
  const { pins, set, stop } = folder();
  pins.toggleFolder();
  set({ online: 1 });
  expect(pins.folderOpen).toBe(false);
  stop();
});

test("another tab that closes its folder does not close this one", () => {
  const { pins, set, stop } = folder();
  kept.set("vb:pins-open:ana@example.test", "0");
  set({ online: 1 });
  expect(pins.folderOpen).toBe(true);
  stop();
});

test("another person gets their own folder", () => {
  kept.set("vb:pins-open:bia@example.test", "0");
  const { pins, set, stop } = folder();
  expect(pins.folderOpen).toBe(true);
  set({ email: "bia@example.test" });
  expect(pins.folderOpen).toBe(false);
  stop();
});
