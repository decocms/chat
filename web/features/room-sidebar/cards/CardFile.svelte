<script lang="ts">
  import type { ChatActions } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { otherClick } from "../row/row";
  /** A file of the thread, under its card: a press opens it beside the chat. */
  let {
    roomId,
    id,
    name,
    versions,
    onopen,
  }: {
    roomId: string;
    id: string;
    name: string;
    versions: number;
    onopen: ChatActions["openFileReference"];
  } = $props();
  const href = () =>
    `/api/books/${encodeURIComponent(roomId)}/files/${encodeURIComponent(id)}`;
  function press(event: MouseEvent & { currentTarget: HTMLElement }) {
    if (!event.currentTarget.isConnected || otherClick(event)) return;
    if (onopen) {
      event.preventDefault();
      onopen({ roomId, id, name });
    }
  }
</script>

<a
  href={href()}
  target="_blank"
  rel="noopener noreferrer"
  title={name}
  class="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-card px-2.5 text-xs text-foreground no-underline shadow-edge hover:bg-accent"
  onclick={press}
  ><Icon icon="file-02" size={14} /><span class="truncate">{name}</span
  >{#if versions > 1}<small>v{versions}</small>{/if}</a
>
