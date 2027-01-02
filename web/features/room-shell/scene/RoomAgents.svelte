<script lang="ts">
  import type { ComponentProps } from "svelte";
  import AgentFoot from "../../agents/AgentFoot.svelte";
  import AgentQueue from "../../agents/AgentQueue.svelte";
  import type { SceneView } from "./types";

  /** Your agents in this room, with the room's own data. Each place adds how it shows them. */
  let {
    view,
    mine = $bindable(false),
    ...look
  }: {
    view: SceneView;
    /** Equipe: your agents with their switches are open. */
    mine?: boolean;
  } & Pick<
    ComponentProps<typeof AgentFoot>,
    "phone" | "connect" | "anchor" | "room" | "faces" | "onsummary"
  > = $props();
</script>

<!-- "Fila e status" at the foot of "Adicionar agent": what you asked here that no agent closed, and your rules. -->
{#snippet queuePanel()}{#if view.agents}<AgentQueue
      {...view.agents}
    />{/if}{/snippet}
{#if view.trigger}<AgentFoot
    {...look}
    owner={view.trigger.owner}
    onopen={view.trigger.onopen}
    origin={view.trigger.origin ?? ""}
    lang={view.trigger.lang}
    queue={view.trigger.queue}
    ago={view.sidebar.vb.ago}
    {queuePanel}
    bind:mine
  />{/if}
