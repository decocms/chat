<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import { mentionAuthor } from "../model";
  import type { messageAppParts } from "../messageApps";
  import AppText from "./AppText.svelte";
  import { echoesCard, jumboOf, textMode } from "./look";
  import Rich from "./Rich.svelte";
  import type { MessageScene } from "./types";
  /** What a message says: a few emoji drawn big, a text with apps in it, or a text. Nothing when its card says it. */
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
  />{:else}<Rich
    text={message.text}
    mode={textMode(message)}
    author={mentionAuthor(message, vb)}
    {room}
    {actions}
    {vb}
  />{/if}
