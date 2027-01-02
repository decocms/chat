<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import type { messageAppParts } from "../messageApps";
  import AppText from "./AppText.svelte";
  import { echoesCard, jumboOf } from "./look";
  import type { MessageScene } from "./types";
  /** A few emoji drawn big, or a text with apps in it. Nothing when its card says it. */
  let {
    brief,
    appParts,
    liveApps,
    message,
    room,
    actions,
    vb,
  }: MessageScene & {
    /** chat's summary of the day draws its own greeting. */
    brief: boolean;
    appParts: ReturnType<typeof messageAppParts>;
    liveApps?: ReadonlySet<string>;
  } = $props();
  const jumbo = $derived(jumboOf(message));
  const saidByCard = $derived(echoesCard(message));
</script>

{#if jumbo}<p
    data-jumbo-emoji={jumbo}
    class={cn(
      "m-0 font-sans tracking-normal whitespace-pre-wrap",
      jumbo === 1 ? "text-2xl max-md:text-3xl" : "text-xl max-md:text-2xl",
    )}
  >
    {message.text.trim()}
  </p>{:else if saidByCard || brief}{:else if appParts}<AppText
    parts={appParts}
    {liveApps}
    {message}
    {room}
    {actions}
    {vb}
  />{/if}
