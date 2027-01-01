<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import type { Translate } from "../../../lib/translate";
  import StateBadge from "../../waits/StateBadge.svelte";
  /** Another room, or the Inbox: its picture, what waits there, and its name. */
  let {
    t,
    id,
    name,
    count,
    onpick,
    children,
  }: {
    t: Translate;
    id: string;
    name: string;
    count: number;
    onpick(id: string): void;
    /** The picture. */
    children: Snippet;
  } = $props();
  const pick = () => onpick(id);
</script>

<Button
  variant="ghost"
  data-phone-map-room={id}
  class="h-auto w-18 shrink-0 flex-col justify-start gap-1 rounded-xl px-1 py-1.5 text-xs font-normal"
  onclick={pick}
  ><span class="relative flex size-10 items-center justify-center"
    >{@render children()}{#if count}<span
        class="absolute -top-1.5 -right-2 flex"
        ><StateBadge
          input={{ count }}
          {t}
          size="tray"
          surface="background"
          tooltip={false}
        /></span
      >{/if}</span
  ><span class="w-full truncate text-center">{name}</span></Button
>
