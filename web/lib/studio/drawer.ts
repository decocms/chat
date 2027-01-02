// One phone drawer for the whole app (Gimenes #6174, #6221): one engine (createDrawerMotion), one gesture for the
// panel, the grab bar and the scrim, on any side. Drawer + DrawerContent render it; the room's threads drawer is one
// of them. Only the side changes the look.

import { tv } from "tailwind-variants";
import { cn } from "./cn";
import { createSeekPlayback } from "./seekPlayback";

export type DrawerSide = "top" | "bottom" | "left" | "right";

/** The panel of a phone drawer on each side: the room drawer and the Drawer molecule have the same shape. */
// `place` puts it on its edge (and slides in and out); `surface` is what a finger drags.
const drawerPanel = tv({
  slots: {
    place: "flex",
    surface:
      "flex min-h-0 w-full flex-1 flex-col bg-background text-foreground shadow-lg",
  },
  variants: {
    side: {
      top: {
        place: "inset-x-0 top-0 max-h-[88dvh]",
        surface: "rounded-b-surface pt-[env(safe-area-inset-top)]",
      },
      bottom: {
        place: "inset-x-0 bottom-0 max-h-[85dvh]",
        surface:
          "rounded-t-surface pb-[max(0.75rem,env(safe-area-inset-bottom))]",
      },
      left: {
        place: "inset-y-0 left-0 w-[85%] max-w-sm",
        surface:
          "rounded-r-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
      },
      right: {
        place: "inset-y-0 right-0 w-[85%] max-w-sm",
        surface:
          "rounded-l-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
      },
    },
    /** As tall as it may be, not as tall as its content (the room's threads). */
    fill: { true: {}, false: {} },
  },
  compoundVariants: [
    { side: "top", fill: true, class: { place: "h-[88dvh]" } },
    { side: "bottom", fill: true, class: { place: "h-[85dvh]" } },
  ],
});

/** A bottom drawer that grows from a bar 60px tall and shrinks back into it: the classes of its place (the bar's), of
 *  its surface, and of what lifts it off the page (the shadow, which comes when it is open). */
export type DrawerGrow = { place: string; surface: string; lift: string };

/** The surface of the panel, with the owner's own classes over it. */
export const drawerSurfaceClass = (
  side: DrawerSide,
  surfaceClass?: string,
  grow?: DrawerGrow,
) =>
  grow
    ? cn(
        "flex min-h-0 w-full flex-1 animate-drawer-grow flex-col",
        grow.surface,
        surfaceClass,
      )
    : drawerPanel({ side }).surface({ class: surfaceClass });

/** The paused keyframe of each side (web/styles/tailwind.css): progress 0 is closed, 1 is open. */
const DRAWER_ANIMATION = {
  top: "animate-drawer-top",
  bottom: "animate-drawer-bottom",
  left: "animate-drawer-left",
  right: "animate-drawer-right",
} as const;

/** The panel on its edge, with the keyframe that the engine seeks. */
export const drawerPlaceClass = (
  side: DrawerSide,
  fill: boolean,
  grow?: DrawerGrow,
) =>
  grow
    ? cn("fixed inset-x-0 z-50 flex outline-none", grow.place)
    : cn(
        drawerPanel({ side, fill }).place(),
        "fixed z-50 outline-none",
        DRAWER_ANIMATION[side],
      );

/** What `Drawer` gives its content: whether it is open, and how to ask it to close. */
export const DRAWER_CONTEXT = Symbol("drawer");
export type DrawerContext = { open: () => boolean; close: () => void };

/** A full open slide (ms). A drawer is most of the screen, so it needs a bit more than 300 ms to read as a slide. */
export const DRAWER_OPEN_MS = 360;
/** A full close slide (ms): shorter than the open, so closing feels quick. */
export const DRAWER_CLOSE_MS = 260;
/** From a bar to a panel, and back (ms): a shorter way, so a shorter time. */
const DRAWER_GROW_MS = 260;
/** The most that one frame moves it on (ms): the frame that draws the panel is long on a slow phone, and the start of
 *  such a short way is then still seen. */
const GROW_STEP_MS = 32;
/** Pixels a finger moves before it is a drag and not a tap. */
const DRAWER_DRAG_THRESHOLD = 6;
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/** Close on a deliberate pull or a short touch flick towards the closing edge. */
function closesDrawer(distance: number, size: number, travelTime: number) {
  return (
    distance >= Math.max(DRAWER_DRAG_THRESHOLD, size / 4) ||
    (distance >= 32 && distance / Math.max(1, travelTime) >= 0.55)
  );
}

/** The .32,.72,0,1 curve as a function, for playback that seeks a paused animation. */
export function drawerEasing(progress: number) {
  const x = clamp(progress, 0, 1);
  if (x === 0 || x === 1) return x;
  const cubic = (t: number, a: number, b: number) =>
    3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
  let low = 0,
    high = 1;
  for (let i = 0; i < 20; i++) {
    const middle = (low + high) / 2;
    if (cubic(middle, 0.32, 0) < x) low = middle;
    else high = middle;
  }
  return cubic((low + high) / 2, 0.72, 1);
}

/** How far a pointer moved towards closing a drawer on that side (negative: towards opening it more). */
function closingDistance(side: DrawerSide, dx: number, dy: number) {
  return side === "top"
    ? -dy
    : side === "bottom"
      ? dy
      : side === "left"
        ? -dx
        : dx;
}

/** The drawer's size along the axis it slides on. */
const axisSize = (side: DrawerSide, rect: DOMRect) =>
  side === "top" || side === "bottom" ? rect.height : rect.width;

/** A finger that opens a drawer: it pulls up the bar that the drawer grows from, before the drawer is on the page. */
export type DrawerPull = {
  id: number;
  node: HTMLElement;
  x: number;
  y: number;
  startedAt: number;
  touch: boolean;
};
let pulling: DrawerPull | null = null;
/** The next drawer that grows from a bar follows this finger up. Null: the finger is gone. */
export const pullDrawer = (pull: DrawerPull | null) => {
  pulling = pull;
};
/** How far the finger must come for the drawer to open, and no more than a quarter of the drawer. */
const DRAWER_PULL_OPENS = 64;
/** A finger that leaves this soon is a tap that moved a little: what it opened stays open. */
const DRAWER_TAP_MS = 250;
/** The bar's height: that much of the drawer is over the bar already. */
const DRAWER_GROWS_FROM = 60;

/** True when the touch started in content scrolled away from the drawer's closing edge: that drag scrolls. */
function scrolledAway(
  target: EventTarget | null,
  panel: HTMLElement,
  side: DrawerSide,
) {
  for (
    let node = target instanceof Element ? target : null;
    node && node !== panel.parentElement;
    node = node.parentElement
  ) {
    if (!(node instanceof HTMLElement)) continue;
    if (side === "bottom" && node.scrollTop > 0) return true;
    if (
      side === "top" &&
      node.scrollHeight - node.clientHeight - node.scrollTop > 1
    )
      return true;
    if (node === panel) break;
  }
  return false;
}

type DrawerRole = "panel" | "handle" | "scrim";

/**
 * The engine of every phone drawer. One progress value (0 closed, 1 open) seeks the panel's keyframe and the scrim's.
 * `sync(open)` slides it there; a finger on the panel, the grab bar or the scrim drags it the same way, and past a
 * quarter of its size or a quick touch flick, the release asks the owner to close (`request(false)`). The owner decides and calls `sync`
 * again. `presented(false)` says it is fully closed, so the owner can unmount it.
 */
function createDrawerMotion(options: {
  side: () => DrawerSide;
  panel: HTMLElement;
  scrim: HTMLElement | null;
  /** It grows from a bar and shrinks back, in place of the slide from its side: its surface moves inside the panel,
   *  which cuts it (`vb-drawer-grow`), and its shadow comes when it is open (`vb-drawer-lift`). */
  growing?: { surface: HTMLElement; lift: HTMLElement };
  request(open: boolean): void;
  presented(shown: boolean): void;
}) {
  const doc = options.panel.ownerDocument,
    win = doc.defaultView;
  if (!win) throw Error("Missing drawer window");
  const reduced = win.matchMedia("(prefers-reduced-motion: reduce)");
  // No CSS animation (a test DOM): the slide still runs in time; there is just nothing to seek.
  const panel = createSeekPlayback(
    options.growing?.surface ?? options.panel,
    () => `vb-drawer-${options.growing ? "grow" : options.side()}`,
    () => {},
  );
  const lift = options.growing
    ? createSeekPlayback(
        options.growing.lift,
        () => "vb-drawer-lift",
        () => {},
      )
    : null;
  const scrim = options.scrim
    ? createSeekPlayback(
        options.scrim,
        () => "vb-drawer-scrim",
        () => {},
      )
    : null;
  let active = true,
    progress = 0,
    target: 0 | 1 | null = null,
    frame: number | null = null,
    shown = false,
    ownerOpen = false;
  let drag: {
    id: number;
    node: HTMLElement;
    role: DrawerRole;
    x: number;
    y: number;
    size: number;
    initial: number;
    startedAt: number;
    touch: boolean;
    moving: boolean;
    /** This finger opens the drawer. */
    opens?: boolean;
  } | null = null;
  const quiet = new WeakMap<HTMLElement, number>();
  const stops = new Set<() => void>();

  function position(value: number) {
    progress = clamp(value, 0, 1);
    panel.set(progress);
    lift?.set(progress);
    scrim?.set(progress);
  }
  function show(value: boolean) {
    if (shown === value) return;
    shown = value;
    options.presented(value);
  }
  function stop() {
    if (frame !== null) win!.cancelAnimationFrame(frame);
    frame = null;
  }
  // A slide lasts in proportion to the distance it has left, never under 0.4 of a full one.
  function settle(to: 0 | 1) {
    stop();
    target = to;
    if (to) show(true);
    const from = progress,
      start = win!.performance.now(),
      duration = reduced.matches
        ? 0
        : (options.growing
            ? DRAWER_GROW_MS
            : to
              ? DRAWER_OPEN_MS
              : DRAWER_CLOSE_MS) * Math.max(0.4, Math.abs(to - from));
    let last = start,
      elapsed = 0;
    const run = () => {
      frame = null;
      if (!active || target !== to) return;
      const now = win!.performance.now();
      elapsed = options.growing
        ? elapsed + Math.min(now - last, GROW_STEP_MS)
        : now - start;
      last = now;
      const fraction = duration > 0 ? clamp(elapsed / duration, 0, 1) : 1;
      position(from + (to - from) * drawerEasing(fraction));
      if (fraction < 1) frame = win!.requestAnimationFrame(run);
      else if (!to) show(false);
    };
    run();
  }

  function follow() {
    win!.addEventListener("pointermove", move);
    win!.addEventListener("pointerup", up);
    win!.addEventListener("pointercancel", cancel);
  }
  /** The finger that pulled the bar up goes on with the drawer, in place of the slide. */
  function takePull() {
    const pull = options.growing ? pulling : null;
    pulling = null;
    if (!pull) return false;
    const size =
      axisSize(options.side(), options.panel.getBoundingClientRect()) -
      DRAWER_GROWS_FROM;
    if (drag || !(size > 0)) return false;
    drag = {
      ...pull,
      role: "handle",
      size,
      initial: 0,
      moving: true,
      opens: true,
    };
    target = 1;
    show(true);
    position(0);
    follow();
    return true;
  }
  function release() {
    const old = drag;
    drag = null;
    win!.removeEventListener("pointermove", move);
    win!.removeEventListener("pointerup", up);
    win!.removeEventListener("pointercancel", cancel);
    if (old?.node.hasPointerCapture?.(old.id))
      old.node.releasePointerCapture(old.id);
    return old;
  }
  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    const side = options.side(),
      dx = event.clientX - drag.x,
      dy = event.clientY - drag.y,
      distance = closingDistance(side, dx, dy),
      across =
        side === "top" || side === "bottom" ? Math.abs(dx) : Math.abs(dy);
    if (!drag.moving) {
      if (Math.max(Math.abs(distance), across) < DRAWER_DRAG_THRESHOLD) return;
      // Sideways is not ours (a swipe on a row); in the panel, towards opening is a scroll.
      if (
        across > Math.abs(distance) ||
        (drag.role === "panel" && distance < 0)
      ) {
        release();
        return;
      }
      stop();
      drag.moving = true;
      try {
        drag.node.setPointerCapture(drag.id);
      } catch {
        /* A synthetic pointer: window listeners still follow it. */
      }
    }
    position(drag.initial - distance / drag.size);
  }
  function keepClosingTouch(event: TouchEvent) {
    // At the scroll edge, keep the downward pull in the drawer. An upward
    // pull or a touch that starts further inside the scroll range can scroll.
    if (
      !drag?.touch ||
      drag.role !== "panel" ||
      options.side() !== "bottom" ||
      !event.cancelable ||
      event.touches.length !== 1
    )
      return;
    const touch = event.touches[0]!;
    const dy = touch.clientY - drag.y;
    const dx = Math.abs(touch.clientX - drag.x);
    if (drag.moving || (dy >= DRAWER_DRAG_THRESHOLD && dy >= dx))
      event.preventDefault();
  }
  function finish(event: PointerEvent, cancelled: boolean) {
    if (!drag || event.pointerId !== drag.id) return;
    const old = release();
    if (!old?.moving || !active) return;
    quiet.set(old.node, win!.performance.now() + 400);
    if (cancelled || !ownerOpen) {
      settle(ownerOpen ? 1 : 0);
      return;
    }
    const distance = closingDistance(
      options.side(),
      event.clientX - old.x,
      event.clientY - old.y,
    );
    const travelTime = old.touch ? event.timeStamp - old.startedAt : Infinity;
    const shuts = old.opens
      ? travelTime > DRAWER_TAP_MS &&
        -distance < DRAWER_PULL_OPENS &&
        !closesDrawer(-distance, old.size, travelTime)
      : closesDrawer(distance, old.size, travelTime);
    if (shuts) {
      settle(0);
      options.request(false);
    } else settle(1);
  }
  function up(event: PointerEvent) {
    finish(event, false);
  }
  function cancel(event: PointerEvent) {
    finish(event, true);
  }
  const motionChanged = () => {
    if (active && reduced.matches && target !== null) settle(target);
  };
  reduced.addEventListener("change", motionChanged);

  return {
    /** Slide to open or closed; during a drag it waits for the release. */
    sync(open: boolean) {
      ownerOpen = open;
      if (!active || drag?.moving) return;
      const to = open ? 1 : 0;
      if (to === target || (open && takePull())) return;
      settle(to);
    },
    /** The same drag for every part of the drawer. A tap stays a tap (its own click handler acts). */
    bind(node: HTMLElement, role: DrawerRole) {
      const down = (event: PointerEvent) => {
        if (
          !active ||
          drag ||
          target !== 1 ||
          event.button !== 0 ||
          !event.isPrimary
        )
          return;
        const side = options.side();
        if (role === "panel" && scrolledAway(event.target, options.panel, side))
          return;
        const size = axisSize(side, options.panel.getBoundingClientRect());
        if (!(size > 0)) return;
        quiet.delete(node);
        drag = {
          id: event.pointerId,
          node,
          role,
          x: event.clientX,
          y: event.clientY,
          size,
          initial: progress,
          startedAt: event.timeStamp,
          touch: event.pointerType === "touch",
          moving: false,
        };
        follow();
      };
      // The click that ends a drag is not a tap.
      const click = (event: MouseEvent) => {
        if (
          (quiet.get(node) ?? 0) >= win!.performance.now() &&
          event.detail > 0
        ) {
          quiet.delete(node);
          event.preventDefault();
          event.stopPropagation();
        }
      };
      node.addEventListener("pointerdown", down);
      node.addEventListener("click", click, true);
      if (role === "panel" && options.side() === "bottom")
        node.addEventListener("touchmove", keepClosingTouch, {
          passive: false,
        });
      const off = () => {
        if (drag?.node === node) release();
        node.removeEventListener("pointerdown", down);
        node.removeEventListener("click", click, true);
        node.removeEventListener("touchmove", keepClosingTouch);
        stops.delete(off);
      };
      stops.add(off);
      return off;
    },
    dispose() {
      if (!active) return;
      active = false;
      stop();
      release();
      for (const off of [...stops]) off();
      panel.dispose();
      lift?.dispose();
      scrim?.dispose();
      reduced.removeEventListener("change", motionChanged);
    },
  };
}
export type DrawerMotion = ReturnType<typeof createDrawerMotion>;

/** The engine of a drawer on the page: a finger drags it from the panel's surface, the scrim and the grab bar. */
export function startDrawerMotion({
  surface,
  scrim,
  ...options
}: Parameters<typeof createDrawerMotion>[0] & {
  surface: HTMLElement;
  scrim: HTMLElement;
}): DrawerMotion {
  const engine = createDrawerMotion({ ...options, scrim });
  engine.bind(surface, "panel");
  engine.bind(scrim, "scrim");
  // The foot of one that grows from a bar is over its surface (DrawerContent `foot`).
  for (const handle of options.panel.querySelectorAll<HTMLElement>(
    "[data-drawer-handle]",
  ))
    engine.bind(handle, "handle");
  return engine;
}

/**
 * Keeps a panel pinned to the bottom of the screen (a phone's bottom drawer) above the on-screen keyboard. A `fixed
 * bottom-0` panel sits on the layout viewport, and an installed iOS PWA doesn't shrink that one for the keyboard: the
 * New thread drawer's composer ended under the keyboard (Gui #9303). Lifts it by the part of the layout viewport the
 * visual viewport no longer shows, and keeps its height inside what is left. Held Web Animations, like fitViewport.
 */
export function aboveKeyboard(node: HTMLElement) {
  const viewport = window.visualViewport;
  if (!viewport) return () => {};
  const root = document.documentElement;
  let frame = 0,
    lift: Animation | null = null,
    last = -1;
  const measure = () => {
    frame = 0;
    const hidden = Math.max(
      0,
      Math.round(root.clientHeight - viewport.height - viewport.offsetTop),
    );
    if (hidden === last) return;
    last = hidden;
    lift?.cancel();
    lift = hidden
      ? node.animate(
          [
            {
              bottom: `${hidden}px`,
              maxHeight: `${Math.floor(viewport.height) - 12}px`,
            },
          ],
          { duration: 0, fill: "forwards" },
        )
      : null;
  };
  const changed = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  changed();
  viewport.addEventListener("resize", changed);
  viewport.addEventListener("scroll", changed);
  return () => {
    cancelAnimationFrame(frame);
    viewport.removeEventListener("resize", changed);
    viewport.removeEventListener("scroll", changed);
    lift?.cancel();
  };
}
