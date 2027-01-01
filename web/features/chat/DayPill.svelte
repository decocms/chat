<script lang="ts">
  import { untrack } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import { createDayPill } from "./pillWatch.svelte";

  /** The floating day pill at the top of the chat while you scroll (Pamela, a87db314 m7046: as the desktop app's,
   *  dayline.rs): the day of the topmost message in view, gone 5 s after your scroll stops (WhatsApp's). Not on a
   *  scroll that you did not make (the room opening at its foot, a jump, a new message), not over a day divider that
   *  already says it, not in a chat that does not scroll. It reads the rows that the chat draws (`data-chat-ts`), so
   *  the window of rows (chat-viewport) stays as it is. */
  let { vb }: { vb: Pick<ChatBridge, "t" | "locale"> } = $props();

  const pill = createDayPill(() => vb);
  let slot: HTMLElement;
  const watchScroll = () => pill.watch(slot);
  $effect(() => untrack(watchScroll));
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
      data-shown={pill.visible || undefined}
      class={[
        "inline-flex h-6 items-center rounded-full bg-background px-3 font-sans text-xs font-semibold text-muted-foreground shadow-edge transition-opacity motion-reduce:transition-none",
        pill.visible ? "opacity-100 duration-150" : "opacity-0 duration-400",
      ]}>{pill.label}</span
    >
  </div>
</div>
