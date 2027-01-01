<script lang="ts">
  import { untrack } from "svelte";
  import type { WelcomeLine, WelcomeReveal } from "../model";
  import type { WelcomeSession } from "../session";
  import WelcomeHeader from "../WelcomeHeader.svelte";
  import { createArrival } from "./arrival.svelte";
  import { messageParts } from "./chatParts";
  import type { Company } from "./company.svelte";
  import LineBlock from "./LineBlock.svelte";
  import { keepNewestInView } from "./newest.svelte";
  import { createNewRoom } from "./newRoom.svelte";
  import { createPace } from "./pace.svelte";
  import { lineMessages, messageBefore, type Listener } from "./speech";
  import { createWait } from "./wait.svelte";
  import WelcomeCard from "./WelcomeCard.svelte";
  /** The first run: the column starts at the top of the page and grows down, as ChatGPT's first run (msg 394). At the
   *  end it fades, and the room you made or picked opens in its place. */
  let {
    listener,
    lines,
    company,
    session,
    onopen,
    onrooms,
    onreveal,
  }: {
    listener: Listener;
    lines: readonly WelcomeLine[];
    company: Company;
    session: WelcomeSession;
    /** Open a room (its id). */
    onopen: (room: string) => void;
    /** A room was made: read your rooms again. */
    onrooms: () => void;
    /** How much of the product shows around the conversation. */
    onreveal?: (reveal: WelcomeReveal) => void;
  } = $props();
  const { pick, skipped } = untrack(() => listener.progress);
  const pace = createPace(() => ({ lines, listener }), !!pick || skipped);
  const visible = $derived(lines.slice(0, pace.shown));
  const messages = $derived(lineMessages(visible, listener));
  const arrival = createArrival(() => ({
    session,
    listener,
    visible,
    said: pace.shown >= lines.length,
    onopen,
    onreveal,
  }));
  const wait = createWait();
  const newRoom = createNewRoom((room, idea) => {
    session.created(room);
    onrooms();
    arrival.land(room, true, idea);
  });
  let scroller = $state.raw<HTMLElement | null>(null);
  keepNewestInView(() => ({ scroller, visible }));
  const parts = $derived(messageParts(listener.me, listener.lang));
</script>

<WelcomeHeader
  lang={listener.lang}
  hidden={arrival.reveal === 0 || arrival.reveal === 1}
  over={false}
/>
<div
  bind:this={scroller}
  data-welcome-leaving={arrival.leaving || undefined}
  class={[
    "min-h-0 flex-1 overflow-y-auto transition-[opacity,translate] duration-250 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
    arrival.leaving && "-translate-y-2 opacity-0",
  ]}
>
  <div class="mx-auto flex max-w-2xl flex-col px-3 pt-9 pb-32">
    {#each visible as item, i (i)}<LineBlock
        index={i}
        kind={item.kind}
        message={messages[i]}
        previous={messageBefore(messages, i)}
        room={parts.room}
        bridge={parts.bridge}
        leaving={arrival.leaving}
        >{#snippet card()}<WelcomeCard
            kind={item.kind}
            {listener}
            {session}
            {company}
            {wait}
            {newRoom}
            {arrival}
          />{/snippet}</LineBlock
      >{/each}
  </div>
</div>
