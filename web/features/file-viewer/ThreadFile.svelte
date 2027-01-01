<script lang="ts">
  import type { Attachment } from "../../../shared/room";
  import Icon from "../../lib/studio/Icon.svelte";
  import { fileURL } from "./model";
  /** One file of the thread: a plain press opens it here, a modified one is the browser's own (a new tab). */
  let {
    roomId,
    file,
    count,
    onopen,
  }: {
    roomId: string;
    file: Attachment;
    /** How many versions it has. */
    count: number;
    onopen: (file: Attachment, trigger: HTMLElement) => void;
  } = $props();
  const href = () => fileURL({ roomId, id: file.id });
  const open = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    const { currentTarget, metaKey, ctrlKey, shiftKey, altKey, button } = event;
    if (!currentTarget.isConnected) return;
    if (metaKey || ctrlKey || shiftKey || altKey || button !== 0) return;
    event.preventDefault();
    onopen(file, currentTarget);
  };
</script>

<a
  href={href()}
  target="_blank"
  rel="noopener noreferrer"
  title={file.name}
  onclick={open}
  class="inline-flex max-w-56 shrink-0 items-center gap-1 rounded-control border border-border bg-card px-2 py-1 text-foreground no-underline hover:bg-muted"
  ><Icon icon="file-02" size={16} /><span class="truncate">{file.name}</span
  >{#if count > 1}<span class="text-xs text-muted-foreground">v{count}</span
    >{/if}</a
>
