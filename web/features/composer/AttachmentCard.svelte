<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { composerError, type PendingAttachment } from "./model";
  /** One file above a chat box: a preview for an image, the name, where its upload is, and remove (retry after an
   *  error). */
  let {
    item,
    image,
    t,
    onremove,
    onretry,
  }: {
    item: PendingAttachment;
    image: string | undefined;
    t: ChatBridge["t"];
    onremove: (id: number, event: Event) => void;
    onretry?: (id: number, event: Event) => void;
  } = $props();
  const remove = (event: Event) => onremove(item.id, event);
  const retry = (event: Event) => onretry?.(item.id, event);
</script>

<div
  data-composer-attachment={item.id}
  class="relative flex w-32 flex-col gap-1 rounded-control bg-card p-2 shadow-edge transition-[opacity,scale] duration-150 ease-[var(--vb-ease-out-cubic)] starting:scale-95 starting:opacity-0"
>
  {#if image}<img
      src={image}
      alt={item.name}
      width="112"
      height="80"
      class="h-20 w-full rounded-sm object-cover"
    />{:else}<Icon icon="file-02" size={16} />{/if}<span
    class="break-words text-xs">{item.name}</span
  ><span role="status" class="text-xs text-muted-foreground"
    >{item.phase === "queued" || item.phase === "uploading"
      ? t("Enviando…")
      : item.phase === "error"
        ? composerError(item.error || "failed", t)
        : t("Pronto")}</span
  >{#if item.phase === "error" && onretry}<Button
      size="sm"
      variant="outline"
      onclick={retry}>{t("Tentar de novo")}</Button
    >{/if}<IconButton
    label={t("Remover anexo")}
    size="icon-xs"
    class="absolute right-1 top-1 rounded-full bg-card shadow-edge"
    onclick={remove}><Icon icon="x" size={14} /></IconButton
  >
</div>
