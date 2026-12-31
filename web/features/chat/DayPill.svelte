<script lang="ts">
  import { onMount } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import { coveredTop } from "../chat-viewport/surface";
  import { pillLabel } from "./model";

  /** The floating day pill at the top of the chat while you scroll (Pamela, a87db314 m7046: as the desktop app's,
   *  dayline.rs): the day of the topmost message in view, gone 5 s after your scroll stops (WhatsApp's). Not on a
   *  scroll that you did not make (the room opening at its foot, a jump, a new message), not over a day divider that
   *  already says it, not in a chat that does not scroll. It reads the rows that the chat draws (`data-chat-ts`), so
   *  the window of rows (chat-viewport) stays as it is. */
  let { vb }: { vb: Pick<ChatBridge, "t" | "locale"> } = $props();

  /** The pill stays this long after your last scroll (dayline.rs HOLD). */
  const HOLD_MS = 5000;
  /** A scroll this soon after a wheel, a touch, a key or a drag of the scrollbar is yours. */
  const INPUT_MS = 1000;
  /** The pill's line under the chat's top edge (top-2 + h-6 / 2), and its band (top-2, h-6, 8 px under it). */
  const LINE = 20,
    BAND = 40;

  let slot: HTMLElement;
  let label = $state(""),
    shown = $state(false),
    over = $state(false);

  onMount(() => {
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
          ? pillLabel(ts, Date.now(), vb.locale, (text) => vb.t(text))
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
  });
</script>

<!-- Sticky at the top of the chat's scroller, as the ↓ button is at its foot (JumpToLatest). Always mounted: its text
     and class change, never its nodes, so the chat's growth observer (chat-viewport/surface.ts) does not move the
     reader for it. -->
<div
  bind:this={slot}
  data-day-pill
  aria-hidden="true"
  class="pointer-events-none sticky top-0 z-10 h-0 self-stretch"
>
  <div class="absolute inset-x-0 top-2 flex justify-center">
    <span
      data-day-pill-label
      data-shown={(shown && !over && !!label) || undefined}
      class={[
        "inline-flex h-6 items-center rounded-full bg-background px-3 font-sans text-xs font-semibold text-muted-foreground shadow-edge transition-opacity motion-reduce:transition-none",
        shown && !over && label
          ? "opacity-100 duration-150"
          : "opacity-0 duration-400",
      ]}>{label}</span
    >
  </div>
</div>
