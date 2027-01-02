<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import type { FeedbackCopy } from "./copy";

  /** As the mock: Dex across the top, edge to edge, then the title, the text and the buttons. */
  let {
    onclose,
    onsee,
    t,
  }: {
    onclose: () => void;
    /** Opens your copy. Without it, its button is not there. */
    onsee?: () => void;
    t: FeedbackCopy;
  } = $props();
</script>

<img
  src="/feedback/dex.jpg"
  alt={t.dexAlt}
  width="720"
  height="405"
  loading="eager"
  class="-mx-6 aspect-[12/5] w-[calc(100%+3rem)] max-w-none object-cover"
  data-feedback-sent
/>
<DialogHeader>
  <DialogTitle>{t.receivedTitle}</DialogTitle>
  <DialogDescription>{t.received}</DialogDescription>
</DialogHeader>
<div class="flex justify-end gap-2">
  {#if onsee}<Button variant="outline" onclick={onsee}>{t.seeInChat}</Button
    >{/if}
  <Button onclick={onclose}>{t.close}</Button>
</div>
