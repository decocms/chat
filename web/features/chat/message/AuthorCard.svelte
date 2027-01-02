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
  const botOf = () => cardBot(message, vb);
  const bot = $derived.by(botOf);
  // By the bot's id only. The room is read when the card asks (after the imports, so nothing follows it): with the room
  // in this derived, an open card asked again at a new copy of the room, also with the same id.
  const made = $derived(channelBotId(message.author));
  const makerOf = (bot: string) => async () => {
    const { createBotsApi } = await import("../../hooks/botsApi");
    const { botInfoOf } = await import("../../profile/botInfo");
    return botInfoOf(await createBotsApi(room.id).list(), bot);
  };
</script>

{#if message.author === "ai"}<CardPopover
    email="ai"
    {label}
    class={className}
    {children}
  />{:else if isBot(message)}<CardPopover
    email={message.author}
    agent={bot}
    picture={botAvatarUrl(room.id, message)}
    botInfo={made ? makerOf(made) : null}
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
