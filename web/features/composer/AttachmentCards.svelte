<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import AttachmentCard from "./AttachmentCard.svelte";
  import type { PendingAttachment } from "./model";
  /**
   * The files above a chat box, one card each: a preview for an image, the
   * name, where its upload is, and remove (retry after an error). The room's
   * composer and the Home's ask box both show them.
   */
  let {
    items,
    preview,
    t,
    onremove,
    onretry,
  }: {
    items: readonly PendingAttachment[];
    preview: (item: PendingAttachment) => string | undefined;
    t: ChatBridge["t"];
    onremove: (id: number, event: Event) => void;
    onretry?: (id: number, event: Event) => void;
  } = $props();
</script>

{#if items.length}<div class="flex flex-wrap gap-2 px-2 pt-2">
    {#each items as item (item.id)}<AttachmentCard
        {item}
        image={preview(item)}
        {t}
        {onremove}
        {onretry}
      />{/each}
  </div>{/if}
