<script lang="ts" module>
  /** More than this is a "+N". */
  const SHOWN = 6;
</script>

<script lang="ts">
  import type { ChatActions } from "../../../app/chatTypes";
  import CardFile from "./CardFile.svelte";
  import type { ThreadCardModel } from "./cards";
  /** The thread's files, under its card. */
  let {
    files,
    roomId,
    open,
  }: {
    files: ThreadCardModel["files"];
    roomId: string;
    open: ChatActions["openFileReference"];
  } = $props();
</script>

<div class="flex flex-wrap gap-2 py-2">
  {#each files.slice(0, SHOWN) as file (file.name)}<CardFile
      {roomId}
      id={file.id}
      name={file.name}
      versions={file.n}
      onopen={open}
    />{/each}{#if files.length > SHOWN}<small
      class="text-xs text-muted-foreground">+{files.length - SHOWN}</small
    >{/if}
</div>
