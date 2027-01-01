<script lang="ts">
  import { botAvatarUrl } from "../../../../shared/avatar";
  import { agentVia } from "../../../lib/components/agent";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { agentPictureOf } from "../../../lib/components/avatar";
  import { isBot } from "../model";
  import type { AgentPictures, Hit, SearchWords } from "./hits";
  /** Who wrote it, drawn as in the chat: the chat icon, an agent's tile with its person in the corner, or the person. */
  let {
    hit,
    roomId,
    agentsById,
    vb,
  }: {
    hit: Hit;
    roomId: string;
    /** An agent's own picture comes from it. Looked up in `subject`: a prop with the address alone does not change
     *  with the room, and the tile then keeps its mark hidden when the picture goes away. */
    agentsById: AgentPictures | undefined;
    vb: Pick<SearchWords, "avatarVersion">;
  } = $props();
</script>

{#if hit.author === "ai"}<Avatar
    subject={{ kind: "chat" }}
    size="sm"
    class="text-sm"
  />{:else if isBot(hit)}<Avatar
    subject={{ kind: "bot", picture: botAvatarUrl(roomId, hit) }}
    size="base"
    class="size-8 rounded-lg"
  />{:else if hit.kind === "agent"}<span class="relative size-8 shrink-0"
    ><Avatar
      subject={{
        kind: "agent",
        via: agentVia(hit),
        picture: agentPictureOf(roomId, hit.agent_id, agentsById),
      }}
      size="sm"
      tint
      class="text-base"
    /><Avatar
      subject={{
        kind: "person",
        email: hit.author,
        version: vb.avatarVersion(hit.author),
      }}
      size="2xs"
      class="absolute -right-1 -bottom-1 size-4 ring-2 ring-background"
    /></span
  >{:else}<Avatar
    subject={{
      kind: "person",
      email: hit.author,
      version: vb.avatarVersion(hit.author),
    }}
    size="sm"
  />{/if}
