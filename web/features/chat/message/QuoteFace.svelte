<script lang="ts">
  import { botAvatarUrl } from "../../../../shared/avatar";
  import { isCallNote } from "../../../../shared/call";
  import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
  import { agentVia } from "../../../lib/components/agent";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { agentPictureOf } from "../../../lib/components/avatar";
  import { isBot } from "../model";
  import CallMark from "./CallMark.svelte";
  /** Who wrote the message that this one answers: an agent with its own picture, or its person. */
  let {
    quote,
    roomId,
    vb,
  }: { quote: ChatMessage; roomId: string; vb: ChatBridge } = $props();
  // Each picture is looked up in `subject`: a tile hears of one that goes away only when its subject is new.
  const picture = () => agentPictureOf(roomId, quote.agent_id, vb.agentsById);
</script>

{#if isCallNote(quote)}<CallMark
    box="size-4"
    px={10}
  />{:else if quote.author === "ai"}<Avatar
    subject={{ kind: "chat" }}
    size="2xs"
  />{:else if isBot(quote)}<Avatar
    subject={{ kind: "bot", picture: botAvatarUrl(roomId, quote) }}
    size="base"
    class="size-4 rounded"
  />{:else if quote.kind === "agent" && picture()}<Avatar
    subject={{ kind: "agent", via: agentVia(quote), picture: picture() }}
    size="2xs"
  />{:else}<Avatar
    subject={{
      kind: "person",
      email: quote.author,
      version: vb.avatarVersion(quote.author),
    }}
    size="2xs"
    class="shrink-0"
  />{/if}
