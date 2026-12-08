// The rail cube turns with one compositor animation, never a requestAnimationFrame loop.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  RAIL_FRAMES,
  RAIL_TURN_MS,
  turnStrip,
} from "../web/features/home/cube";

type Timing = { iterations?: number };
class FakeAnimation {
  playState: "running" | "paused" | "finished" = "running";
  currentTime = 0;
  timing: Timing;
  onfinish: (() => void) | null = null;
  constructor(
    readonly keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    this.timing = { iterations: options.iterations };
  }
  effect = {
    updateTiming: (timing: Timing) => Object.assign(this.timing, timing),
  };
  pause() {
    this.playState = "paused";
  }
  play() {
    this.playState = "running";
  }
  cancel() {
    this.playState = "finished";
  }
}

const saved = {
  document: globalThis.document,
  matchMedia: globalThis.matchMedia,
  requestAnimationFrame: globalThis.requestAnimationFrame,
};
let frames = 0,
  reduce = false;
const page = Object.assign(new EventTarget(), { hidden: false });
const animations: {
  animation: FakeAnimation;
  options: KeyframeAnimationOptions;
}[] = [];
const strip = {
  animate(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    const animation = new FakeAnimation(keyframes, options);
    animations.push({ animation, options });
    return animation;
  },
} as unknown as Element;
const hide = (hidden: boolean) => {
  page.hidden = hidden;
  page.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  frames = 0;
  reduce = false;
  page.hidden = false;
  animations.length = 0;
  Object.assign(globalThis, {
    document: page,
    matchMedia: () => ({ matches: reduce }),
    requestAnimationFrame: () => ++frames,
  });
});
afterEach(() => {
  Object.assign(globalThis, saved);
});

test("spins with one stepped transform animation and no frame loop", () => {
  const cube = turnStrip(strip);
  cube.spin(true);
  cube.spin(true);
  expect(animations).toHaveLength(1);
  const { animation, options } = animations[0]!;
  expect(options).toMatchObject({
    duration: RAIL_TURN_MS,
    iterations: Infinity,
    easing: `steps(${RAIL_FRAMES})`,
  });
  expect(animation.keyframes.map((frame) => frame.transform)).toEqual([
    "translateX(0)",
    "translateX(-100%)",
  ]);
  // At most 20 drawings a second, and none of them from JavaScript.
  expect((RAIL_FRAMES * 1000) / RAIL_TURN_MS).toBeLessThanOrEqual(20);
  expect(frames).toBe(0);
  cube.stop();
});

test("pauses while the tab is hidden", () => {
  const cube = turnStrip(strip);
  cube.spin(true);
  const { animation } = animations[0]!;
  hide(true);
  expect(animation.playState).toBe("paused");
  hide(false);
  expect(animation.playState).toBe("running");
  cube.stop();
  hide(true);
  expect(animation.playState).toBe("finished");
});

test("starts paused in a hidden tab", () => {
  page.hidden = true;
  const cube = turnStrip(strip);
  cube.spin(true);
  expect(animations[0]!.animation.playState).toBe("paused");
  cube.stop();
});

test("stopping finishes the turn it is in, and spinning again keeps it", () => {
  const cube = turnStrip(strip);
  cube.spin(true);
  const { animation } = animations[0]!;
  animation.currentTime = RAIL_TURN_MS * 2.4;
  cube.spin(false);
  expect(animation.timing.iterations).toBe(3);
  cube.spin(true);
  expect(animation.timing.iterations).toBe(Infinity);
  expect(animations).toHaveLength(1);
  cube.stop();
});

test("reduced motion keeps it still", () => {
  reduce = true;
  const cube = turnStrip(strip);
  cube.spin(true);
  expect(animations).toHaveLength(0);
  cube.stop();
});

test("the strip is RAIL_FRAMES tiles wide", () => {
  const source = readFileSync(
    new URL("../web/features/home/RailCube.svelte", import.meta.url),
    "utf8",
  );
  expect(source).toContain(`w-[${RAIL_FRAMES * 100}%]`);
});
