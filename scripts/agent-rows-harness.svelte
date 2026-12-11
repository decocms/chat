<script lang="ts">
  import type { Readable } from "svelte/store";
  import AgentRows from "../web/features/agents/AgentRows.svelte";
  import type { RoomAgentSession } from "../web/features/agents/room";
  import type { AgentsResult } from "../shared/schemas";
  let {
    owner,
    data,
    onedit = () => {},
  }: {
    owner: RoomAgentSession;
    data: Readable<AgentsResult>;
    onedit?: (id: string) => void;
  } = $props();
</script>

<AgentRows {owner} data={$data} lang="pt" {onedit} />
