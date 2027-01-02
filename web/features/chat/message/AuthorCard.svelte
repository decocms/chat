<script lang="ts">
  import type { Snippet } from "svelte";
  import { botAvatarUrl } from "../../../../shared/avatar";
  import { channelBotId } from "../../../../shared/channelBot";
  import CardPopover from "../../profile/CardPopover.svelte";
  import { isBot } from "../model";
  import { cardAgent, cardBot, cardLang } from "./look";
  import type { MessageScene } from "./types";
  /** The author's avatar and name open the same card (Gimenes): a person's, an agent's own, chat's, or a bot's own, as
   *  one on its @mention does (Gimenes #12343). */
  let {
    message,
    room,
    actions,
    vb,
    label,
    class: className,
    children,
  }: MessageScene & {
    label?: string;
    class?: string;
    children: Snippet;
  } = $props();
  // By the message only: an open card asks for its agent's state again when this object is new.
  const agentOf = () => cardAgent(message);
  const agent = $derived.by(agentOf);
  const roomId = $derived(room.id);
  const botOf = () => cardBot(roomId, message, vb);
  const bot = $derived.by(botOf);
  // By its id only: a new copy of the message does not ask an open card's maker again.
  const made = $derived(channelBotId(message.author));
  const makerOf = (id: string, bot: string) => async () => {
    const { createBotsApi } = await import("../../hooks/botsApi");
    const { botInfoOf } = await import("../../profile/botInfo");
    return botInfoOf(await createBotsApi(id).list(), bot);
  };
  const botInfo = $derived(made ? makerOf(roomId, made) : null);
</script>

{#if message.author === "ai"}<CardPopover
    email="ai"
    {label}
    class={className}
    {children}
  />{:else if isBot(message)}<CardPopover
    email={message.author}
    agent={bot}
    picture={botAvatarUrl(roomId, message)}
    {botInfo}
    lang={cardLang(vb)}
    {label}
    class={className}
    {children}
  />{:else}<CardPopover
    email={message.author}
    {agent}
    lang={cardLang(vb)}
    ondm={actions.openPerson}
    {label}
    class={className}
    {children}
  />{/if}
