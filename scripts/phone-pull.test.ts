// The pull that opens the drawer of the phone's bar (web/features/phone-bar/pull.ts), with the real engine of the
// drawers (web/lib/studio/drawer.ts) on a small page of its own.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { pullsUp } from "../web/features/phone-bar/pull";
import { startDrawerMotion } from "../web/lib/studio/drawer";

class Node extends EventTarget {
  /** No CSS animation here: the slide runs in time, with nothing to seek. */
  isConnected = false;
  parentElement = null;
  constructor(
    readonly ownerDocument: object,
    readonly height = 0,
  ) {
    super();
  }
  /** How many times something asked for its size. */
  measured = 0;
  getBoundingClientRect = () => {
    this.measured++;
    return { height: this.height, width: 300 };
  };
  querySelectorAll = () => [];
}
/** The page: its window, and the frames that it owes. */
function page() {
  const frames: (() => void)[] = [];
  let now = 1_000;
  const win = Object.assign(new EventTarget(), {
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
    performance: { now: () => now },
    requestAnimationFrame: (run: () => void) => frames.push(run),
    cancelAnimationFrame: (id: number) => (frames[id - 1] = () => {}),
  });
  const doc = { defaultView: win };
  const pointer = (type: string, y: number, more: object = {}) =>
    Object.assign(new Event(type), {
      pointerId: 1,
      pointerType: "touch",
      button: 0,
      isPrimary: true,
      clientX: 100,
      clientY: y,
      ...more,
    });
  return {
    win,
    doc,
    pointer,
    tick(ms: number) {
      now += ms;
    },
    /** The slide to its end. */
    settle() {
      for (let i = 0; i < 200 && frames.length; i++) {
        now += 16;
        for (const run of frames.splice(0)) run();
      }
    },
  };
}
const real = Object.getOwnPropertyDescriptor(Event.prototype, "timeStamp")!;
let stamp = 0;
beforeEach(() => {
  stamp = 1_000;
  Object.defineProperty(Event.prototype, "timeStamp", {
    configurable: true,
    get: () => stamp,
  });
});
afterEach(() => Object.defineProperty(Event.prototype, "timeStamp", real));

/** A bar, and its drawer: 460px tall, 60 of them over the bar already. */
function bar() {
  const at = page(),
    node = new Node(at.doc),
    log: string[] = [];
  let engine: ReturnType<typeof startDrawerMotion> | null = null;
  const element = (height = 0) =>
    new Node(at.doc, height) as unknown as HTMLElement;
  const open = () => {
    log.push("open");
    const surface = element();
    engine = startDrawerMotion({
      side: () => "bottom",
      panel: element(460),
      scrim: element(),
      surface,
      growing: { surface, lift: element() },
      request: (on) => {
        log.push(on ? "ask open" : "ask close");
        engine!.sync(on);
      },
      presented: (on) => log.push(on ? "shown" : "gone"),
    });
    engine.sync(true);
  };
  const action = pullsUp(node as unknown as HTMLElement, open);
  return {
    ...at,
    log,
    action,
    down: (y = 700, more?: object) =>
      node.dispatchEvent(at.pointer("pointerdown", y, more)),
    move: (y: number, more?: object) =>
      at.win.dispatchEvent(at.pointer("pointermove", y, more)),
    up: (y: number, type = "pointerup") =>
      at.win.dispatchEvent(at.pointer(type, y)),
  };
}

test("a tap, a pull down and a swipe to the side open nothing", () => {
  const { down, log, move, up } = bar();
  down();
  move(696);
  up(696);
  down();
  move(740);
  move(600);
  up(600);
  down();
  move(690, { clientX: 130 });
  move(600);
  up(600);
  down(700, { button: 2 });
  move(600);
  up(600);
  expect(log).toEqual([]);
});
test("a pull up opens the drawer, and past 64px it stays open", () => {
  const { down, log, move, settle, up } = bar();
  down();
  move(690);
  expect(log).toEqual(["open", "shown"]);
  move(660);
  stamp += 2_000;
  up(630);
  settle();
  expect(log).toEqual(["open", "shown"]);
});
test("a short pull goes back, and the owner closes its layer", () => {
  const { down, log, move, settle, up } = bar();
  down();
  move(690);
  move(660);
  stamp += 2_000;
  up(660);
  settle();
  expect(log).toEqual(["open", "shown", "ask close", "gone"]);
});
test("a quick tap that moves a little does not open and close it", () => {
  const { down, log, move, settle, up } = bar();
  down();
  move(692);
  up(692);
  expect(log).toEqual([]);
  down();
  move(688);
  stamp += 90;
  up(686);
  settle();
  expect(log).toEqual(["open", "shown"]);
});
test("a flick opens it from 32px", () => {
  const { down, log, move, settle, up } = bar();
  down();
  move(690);
  stamp += 40;
  up(660);
  settle();
  expect(log).toEqual(["open", "shown"]);
});
test("what takes the finger away leaves the drawer open", () => {
  const { down, log, move, settle, up } = bar();
  down();
  move(690);
  up(690, "pointercancel");
  settle();
  expect(log).toEqual(["open", "shown"]);
});
test("a finger that is gone moves no later drawer", () => {
  const first = bar();
  first.down();
  first.up(700);
  const next = bar();
  next.down();
  next.move(690);
  next.up(600);
  next.settle();
  expect(next.log).toEqual(["open", "shown"]);
  next.action.destroy();
  next.down();
  next.move(600);
  expect(next.log).toHaveLength(2);
});
test("a drawer that no finger pulls slides open without a measure of the page", () => {
  const at = page(),
    panel = new Node(at.doc, 460),
    log: boolean[] = [],
    element = (node = new Node(at.doc)) => node as unknown as HTMLElement,
    surface = element(),
    engine = startDrawerMotion({
      side: () => "bottom",
      panel: element(panel),
      scrim: element(),
      surface,
      growing: { surface, lift: element() },
      request: () => {},
      presented: (on) => log.push(on),
    });
  engine.sync(true);
  at.settle();
  expect(log).toEqual([true]);
  expect(panel.measured).toBe(0);
  engine.dispose();
});
