<script lang="ts">
  import { channelBotAvatarUrl } from "../../../shared/avatar";
  import { channelBotId } from "../../../shared/channelBot";
  import type { Room } from "../../../shared/room";
  import CardPopover from "../profile/CardPopover.svelte";
  import { agentMentionLabel } from "./links";
  import type { RichActions, RichNode } from "./types";

  /** A person's @claude is their agent: "@claude" to them, "Gimenes's claude" to everyone else (the name messageAuthor
   *  signs its messages with). A click opens the agent's own card. */
  let {
    node,
    room,
    t,
    ondm,
  }: {
    node: Extract<RichNode, { kind: "agent-mention" }>;
    room: Room | null;
    t: (text: string, vars?: Record<string, string | number>) => string;
    ondm: RichActions["openPerson"];
  } = $props();
  const bot = $derived(channelBotId(node.owner));
  const readBot = (room: Room, bot: string) => async () => {
    const { createBotsApi } = await import("../hooks/botsApi");
    const { botInfoOf } = await import("../profile/botInfo");
    return botInfoOf(await createBotsApi(room.id).list(), bot);
  };
</script>

<CardPopover
  email={node.owner}
  agent={{ name: node.short ?? node.name }}
  picture={bot && room ? channelBotAvatarUrl(room.id, bot) : undefined}
  botInfo={bot && room ? readBot(room, bot) : null}
  {ondm}
  ><span
    data-rich-agent-mention={node.name}
    data-agent-owner={node.owner}
    title={node.text}
    class="rounded-sm bg-brand-purple/12 px-1 font-medium text-brand-purple-text hover:underline"
    >{agentMentionLabel(node, t)}</span
  ></CardPopover
>
