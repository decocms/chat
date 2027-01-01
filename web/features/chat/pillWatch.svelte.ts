import type { ChatBridge } from "../../app/chatTypes";
import { coveredTop } from "../chat-viewport/surface";
import { pillLabel } from "./model";

/** The pill stays this long after your last scroll (dayline.rs HOLD). */
const HOLD_MS = 5000;
/** A scroll this soon after a wheel, a touch, a key or a drag of the scrollbar is yours. */
const INPUT_MS = 1000;
/** The pill's line under the chat's top edge (top-2 + h-6 / 2), and its band (top-2, h-6, 8 px under it). */
const LINE = 20,
  BAND = 40;

/** The day pill's words and when it shows. `watch` follows the scroller around the pill's node until it is stopped. */
export function createDayPill(vb: () => Pick<ChatBridge, "t" | "locale">) {
  let label = $state.raw(""),
    shown = $state.raw(false),
    over = $state.raw(false);

  function watch(slot: HTMLElement) {
    // The chat's scroller (RoomLayoutFrame, data-room-chat): the nearest ancestor that scrolls.
    let scroller = slot.parentElement;
    while (
      scroller &&
      !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)
    )
      scroller = scroller.parentElement;
    if (!scroller) return;
    const element = scroller;
    let input = -Infinity,
      frame = 0,
      timer: ReturnType<typeof setTimeout> | undefined;
    const yours = () => (input = performance.now());
    const drag = (event: PointerEvent) => {
      // A press on the scrollbar (the scroller itself), not on a message or a link that jumps.
      if (event.target === element) yours();
    };
    const measure = () => {
      frame = 0;
      // Under the glass top bar the chat's visible top is lower.
      const top = element.getBoundingClientRect().top + coveredTop(element);
      let ts: number | undefined;
      for (const row of element.querySelectorAll<HTMLElement>(
        "[data-chat-ts]",
      )) {
        const box = row.getBoundingClientRect();
        if (!box.height) continue;
        // The last row that starts at or above the pill's line, else the first row.
        if (box.top <= top + LINE || ts === undefined)
          ts = Number(row.dataset.chatTs);
        if (box.top > top + LINE) break;
      }
      over = [
        ...element.querySelectorAll<HTMLElement>("[data-day-divider]"),
      ].some((line) => {
        const box = line.getBoundingClientRect();
        return box.bottom > top && box.top < top + BAND;
      });
      const next =
        ts !== undefined && Number.isFinite(ts)
          ? pillLabel(ts, Date.now(), vb().locale, (text) => vb().t(text))
          : "";
      if (next !== label) label = next;
    };
    const scrolled = () => {
      if (!frame) frame = requestAnimationFrame(measure);
      if (performance.now() - input > INPUT_MS) return;
      if (element.scrollHeight <= element.clientHeight + 1) return;
      shown = true;
      clearTimeout(timer);
      timer = setTimeout(() => (shown = false), HOLD_MS);
    };
    const passive = { passive: true } as const;
    element.addEventListener("wheel", yours, passive);
    element.addEventListener("touchmove", yours, passive);
    element.addEventListener("keydown", yours);
    element.addEventListener("pointerdown", drag);
    element.addEventListener("scroll", scrolled, passive);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      element.removeEventListener("wheel", yours);
      element.removeEventListener("touchmove", yours);
      element.removeEventListener("keydown", yours);
      element.removeEventListener("pointerdown", drag);
      element.removeEventListener("scroll", scrolled);
    };
  }

  return {
    watch,
    get label() {
      return label;
    },
    /** You scrolled just now, and no day divider at the top says the day already. */
    get visible() {
      return shown && !over && !!label;
    },
  };
}
