<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { Epic } from "../../../../shared/room";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { productionWords } from "./productionWords";
  /** The thread's deploy, at the end of its chat. */
  let {
    prod,
    changes,
    ondismiss,
    vb,
  }: {
    prod: NonNullable<Epic["prod"]>;
    /** You asked for changes after it. */
    changes: boolean;
    ondismiss: () => void;
    vb: Pick<ChatBridge, "t">;
  } = $props();
  const words = $derived.by(() => productionWords(prod, changes, vb));
</script>

<div
  data-chat-production
  class="relative mx-3 mt-3 space-y-1 rounded-surface border border-border p-4"
>
  <IconButton
    label={vb.t("Dispensar")}
    data-chat-production-dismiss
    class="absolute top-2 right-2 text-muted-foreground hover:text-foreground"
    onclick={ondismiss}><Icon icon="x" /></IconButton
  >
  <p class="m-0 pr-8 font-medium">
    {words.title}
  </p>
  {#if words.note}<p
      class="m-0 whitespace-pre-wrap break-words text-xs text-muted-foreground"
    >
      {words.note}
    </p>{:else if words.hint}<p class="m-0 text-xs text-muted-foreground">
      {words.hint}
    </p>{/if}
</div>
