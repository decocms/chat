<script lang="ts">
  import ComposerForm from "../../composer/ComposerForm.svelte";
  import type { BriefRow } from "../brief";
  import { triageDrafts, type TriageRoom } from "../triageReply";
  import type { TriageReply } from "./reply.svelte";
  /** The room's composer, bound to this thread: a new item mounts it again (its draft is that thread's). */
  const props: {
    reply: TriageReply;
    row: BriefRow;
    room: TriageRoom;
    onopen: () => void;
    placeholder: string;
  } = $props();
  const reply = $derived(props.reply);
  const room = $derived(props.room);
</script>

{#if reply.request && reply.vb}<div
    bind:this={reply.host}
    role="presentation"
    data-triage-composer={props.row.book}
    onfocusin={reply.open}
    onkeydown={reply.key}
  >
    {#key props.row.key}<ComposerForm
        room={room.room}
        thread={props.row.thread}
        vb={reply.vb}
        drafts={triageDrafts}
        request={reply.request}
        upload={room.upload}
        navigate={props.onopen}
        agents={room.agents}
        agentsByFull={room.agentsByFull}
        rooms={room.rooms}
        colleagues={room.colleagues}
        placeholder={props.placeholder}
      />{/key}
  </div>{/if}
