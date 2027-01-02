// "Espelhar minha imagem" (web/features/call/camera/mirror.ts): who reads it hears a change, and this device keeps it.
import { afterAll, expect, test } from "bun:test";
import { watch } from "../web/lib/cell.svelte";

const page = globalThis as { localStorage?: unknown };
const before = Object.getOwnPropertyDescriptor(page, "localStorage");
afterAll(() => {
  if (before) Object.defineProperty(page, "localStorage", before);
  else delete page.localStorage;
});
const device = (storage: object) =>
  Object.defineProperty(page, "localStorage", {
    configurable: true,
    value: storage,
  });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the mirror is what this device kept, its readers hear a change, and private mode only forgets it", async () => {
  const kept = new Map([["vb-call-mirror", "1"]]);
  device({
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
  const { mirrored, setMirrored } =
    await import("../web/features/call/camera/mirror");
  const seen: boolean[] = [];
  const stop = watch(
    () => mirrored.current,
    (on) => seen.push(on),
  );
  await settle();
  setMirrored(false);
  await settle();
  expect(seen).toEqual([true, false]);
  expect(kept.get("vb-call-mirror")).toBe("0");
  device({
    setItem() {
      throw new Error("private");
    },
  });
  setMirrored(true);
  expect(mirrored.peek()).toBe(true);
  stop();
});
