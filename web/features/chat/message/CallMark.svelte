<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  /** A line of the call itself (shared/call.ts isCallNote): a phone, as the call's line in the chat (CallLine), not the
   *  chat icon. */
  let { box, px }: { box: string; px: number } = $props();
</script>

<span
  aria-hidden="true"
  data-call-note-avatar
  class={cn(
    "inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground",
    box,
  )}><Icon icon="phone" size={px} /></span
>
