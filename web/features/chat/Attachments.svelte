<script lang="ts">
  import type { Attachment } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import { soloAudio } from "../voice/solo";
  import MessageFile from "./attachments/MessageFile.svelte";
  let {
    roomId,
    files = [],
    messageThread,
    actions,
    vb,
  }: {
    roomId: string;
    messageThread: string;
    files?: Attachment[];
    actions: ChatActions;
    vb: ChatBridge;
  } = $props();
  soloAudio();
</script>

{#if files.length}<div
    data-message-attachments
    class="mt-2 flex flex-wrap gap-2"
  >
    {#each files as file (file.id)}<MessageFile
        {roomId}
        {file}
        {messageThread}
        {actions}
        {vb}
      />{/each}
  </div>{/if}
