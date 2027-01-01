<script lang="ts">
  import type { Attachment, Room } from "../../../shared/room";
  import Icon from "../../lib/studio/Icon.svelte";
  import ThreadFile from "./ThreadFile.svelte";
  import { threadFiles } from "./threadFiles";
  let {
    room,
    thread,
    lang = "pt",
    onopen,
  }: {
    room: Room;
    thread: string;
    lang?: "pt" | "en";
    onopen: (file: Attachment, trigger: HTMLElement) => void;
  } = $props();
  const files = $derived(threadFiles(room, thread));
</script>

{#if files.length}<div
    data-thread-files
    class="flex items-center gap-2 overflow-x-auto p-2 font-sans text-sm text-foreground [scrollbar-width:none]"
  >
    <!-- One row that scrolls sideways: wrapped, 6 long names covered half a phone's chat (Gui #3402). -->
    <span class="flex shrink-0 items-center gap-1 text-muted-foreground"
      ><Icon icon="file-02" size={16} />{lang === "en"
        ? "Files from this thread"
        : "Arquivos desta thread"}</span
    >{#each files as { file, count } (file.id)}<ThreadFile
        roomId={room.id}
        {file}
        {count}
        {onopen}
      />{/each}
  </div>{/if}
