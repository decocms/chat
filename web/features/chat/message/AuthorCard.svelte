<script lang="ts">
  import type { Snippet } from "svelte";
  import { botAvatarUrl } from "../../../../shared/avatar";
  import { channelBotId } from "../../../../shared/channelBot";
  import CardPopover from "../../profile/CardPopover.svelte";
  import { isBot } from "../model";
  import { cardAgent, cardLang } from "./look";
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
  function botInfo() {
    const bot = channelBotId(message.author),
      { id } = room;
    return bot
      ? async () => {
          const { createBotsApi } = await import("../../hooks/botsApi");
          const { botInfoOf } = await import("../../profile/botInfo");
          return botInfoOf(await createBotsApi(id).list(), bot);
        }
      : null;
  }
</script>

{#if message.author === "ai"}<CardPopover
    email="ai"
    {label}
    class={className}
    {children}
  />{:else if isBot(message)}<CardPopover
    email={message.author}
    agent={cardAgent(room.id, message, vb)}
    picture={botAvatarUrl(room.id, message)}
    botInfo={botInfo()}
    lang={cardLang(vb)}
    {label}
    class={className}
    {children}
  />{:else}<CardPopover
    email={message.author}
    agent={cardAgent(room.id, message, vb)}
    lang={cardLang(vb)}
    ondm={actions.openPerson}
    {label}
    class={className}
    {children}
  />{/if}
