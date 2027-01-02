// The rail's cube waits for an idle moment only when the picture of the last start can take its place.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { afterPaint } from "../web/lib/afterPaint";
import type { RailCube } from "../web/features/home/cube";
import { startRailCube } from "../web/features/home/railCubeStart";

const SIZE = 4;
const names = [
  "document",
  "matchMedia",
  "MutationObserver",
  "localStorage",
  "ImageData",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "requestIdleCallback",
  "cancelIdleCallback",
] as const;
const before = new Map(
  names.map((name) => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ]),
);

/** A tile with a cube: the corners are empty and the rest is not. */
const cubePixels = () => {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
  for (const corner of [0, SIZE - 1, SIZE * (SIZE - 1), SIZE * SIZE - 1])
    data[corner * 4 + 3] = 0;
  return data;
};
let frames: Map<number, () => void>,
  idles: Map<number, () => void>,
  stored: Map<string, string>,
  classes: Set<string>,
  themes: Set<() => void>,
  /** What the browser gives for the strip's first tile. */
  tile: Uint8ClampedArray,
  shown: Uint8ClampedArray[],
  mounts: number,
  stops: number,
  ready: RailCube[];
const run = (queue: Map<number, () => void>) => {
  const all = [...queue.values()];
  queue.clear();
  for (const one of all) one();
};
const context = {
  drawImage() {},
  getImageData: () => ({ data: tile }),
  putImageData: ({ data }: { data: Uint8ClampedArray }) => shown.push(data),
};
const strip = { getContext: () => context } as unknown as HTMLCanvasElement;
const start = (works = true) =>
  startRailCube(
    strip,
    SIZE,
    (cube) => ready.push(cube),
    () => {
      mounts++;
      return works ? { spin() {}, stop: () => void stops++ } : null;
    },
  );
/** One start before, so its picture is kept. */
const startBefore = () => {
  stored.clear();
  const stop = start();
  run(frames);
  run(idles);
  stop();
  mounts = stops = 0;
  ready = [];
  shown = [];
};

beforeEach(() => {
  frames = new Map();
  idles = new Map();
  stored = new Map();
  classes = new Set();
  themes = new Set();
  tile = cubePixels();
  shown = [];
  ready = [];
  mounts = stops = 0;
  let id = 0;
  const queue = (list: () => Map<number, () => void>) => (work: () => void) => {
    list().set(++id, work);
    return id;
  };
  const values: Record<(typeof names)[number], unknown> = {
    document: {
      documentElement: {
        classList: { contains: (name: string) => classes.has(name) },
        dataset: {},
      },
      createElement: () => ({ getContext: () => context }),
    },
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    MutationObserver: class {
      constructor(private changed: () => void) {}
      observe = () => void themes.add(this.changed);
      disconnect = () => void themes.delete(this.changed);
    },
    localStorage: {
      getItem: (name: string) => stored.get(name) ?? null,
      setItem: (name: string, value: string) => stored.set(name, value),
    },
    ImageData: class {
      constructor(readonly data: Uint8ClampedArray) {}
    },
    requestAnimationFrame: queue(() => frames),
    cancelAnimationFrame: (at: number) => frames.delete(at),
    requestIdleCallback: queue(() => idles),
    cancelIdleCallback: (at: number) => idles.delete(at),
  };
  for (const name of names)
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: values[name],
    });
});
afterEach(() => {
  for (const [name, old] of before)
    if (old) Object.defineProperty(globalThis, name, old);
    else Reflect.deleteProperty(globalThis, name);
});

test("the first start draws the cube at once, and keeps its picture when idle", () => {
  start();
  expect([mounts, ready.length, stored.size]).toEqual([1, 1, 0]);
  run(frames);
  expect(stored.size).toBe(0);
  run(idles);
  expect([...stored.keys()]).toEqual(["vb_rail_cube:light"]);
});

test("a later start shows the same pixels at once, and the cube comes after the paint, when idle", () => {
  startBefore();
  start();
  expect(shown).toEqual([cubePixels()]);
  expect(mounts).toBe(0);
  run(frames);
  expect(mounts).toBe(0);
  run(idles);
  expect([mounts, ready.length, themes.size]).toEqual([1, 1, 0]);
});

test("a rail that goes away before the idle moment starts nothing", () => {
  for (const painted of [false, true]) {
    startBefore();
    const stop = start();
    if (painted) run(frames);
    stop();
    expect([frames.size, idles.size, themes.size]).toEqual([0, 0, 0]);
    run(frames);
    run(idles);
    expect([mounts, stops, ready.length]).toEqual([0, 0, 0]);
  }
});

test("a rail that goes away later stops its cube once", () => {
  startBefore();
  const stop = start();
  run(frames);
  run(idles);
  stop();
  expect([stops, frames.size, idles.size]).toEqual([1, 0, 0]);
});

test("another theme before the idle moment draws the cube at once", () => {
  startBefore();
  start();
  classes.add("dark");
  for (const changed of [...themes]) changed();
  expect([mounts, frames.size, themes.size]).toEqual([1, 1, 0]);
  // The picture of the light theme is not for a dark start.
  start();
  expect([mounts, shown.length]).toEqual([2, 1]);
});

test("no WebGL at the idle moment: the picture stays", () => {
  startBefore();
  start(false);
  run(frames);
  run(idles);
  expect([mounts, ready.length, shown.length]).toEqual([1, 0, 1]);
  expect([frames.size, idles.size]).toEqual([0, 0]);
});

test("an empty tile, noise, another size or a broken value is no picture", () => {
  for (const pixels of [
    new Uint8ClampedArray(SIZE * SIZE * 4),
    new Uint8ClampedArray(SIZE * SIZE * 4).fill(255),
  ]) {
    tile = pixels;
    start();
    run(frames);
    run(idles);
    expect(stored.size).toBe(0);
  }
  for (const value of [
    "",
    "4",
    "4 ***",
    "4 AAAA",
    `8 ${btoa("x".repeat(64))}`,
  ]) {
    stored.set("vb_rail_cube:light", value);
    mounts = 0;
    start();
    expect([mounts, shown.length]).toEqual([1, 0]);
  }
});

test("a browser with no requestIdleCallback has a time limit, and can cancel it", async () => {
  Reflect.deleteProperty(globalThis, "requestIdleCallback");
  let ran = 0;
  const stop = afterPaint(() => void ran++);
  run(frames);
  stop();
  afterPaint(() => void ran++);
  expect(ran).toBe(0);
  run(frames);
  await Bun.sleep(260);
  expect(ran).toBe(1);
});
