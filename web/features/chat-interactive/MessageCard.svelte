<script lang="ts">
  import BroadcastTracker from "../broadcasts/BroadcastTracker.svelte";
  import SmartBrief from "../smart-inbox/SmartBrief.svelte";
  import AgentCard from "./AgentCard.svelte";
  import { inboxCard } from "./model";
  import OpenedApp from "./OpenedApp.svelte";
  import type { InteractiveProps } from "./types";

  /** A message's card: one of your smart Inbox's own, an app that opened, or the card as the agent wrote it. */
  let { message, room, actions, vb }: InteractiveProps = $props();
  const raw = $derived(message.card);
  const inbox = $derived(
    inboxCard(raw, message.author === "ai" && !!actions.inboxBrief),
  );
</script>

{#if inbox.brief && actions.inboxBrief}<SmartBrief
    brief={inbox.brief}
    {message}
    roomId={room.id}
    port={actions.inboxBrief}
    {vb}
  />{:else if inbox.track && actions.inboxBrief}<BroadcastTracker
    track={inbox.track}
    {message}
    {vb}
    open={actions.inboxBrief.open}
  />{:else if raw && raw.length > 1_000_000}<pre
    data-card-fallback
    class="max-w-full overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{raw}</pre>{:else if raw}<OpenedApp
    {message}
    {room}
    {actions}
    {vb}
    >{#snippet otherwise()}<AgentCard
        {raw}
        {message}
        {room}
        {actions}
        {vb}
      />{/snippet}</OpenedApp
  >{/if}
