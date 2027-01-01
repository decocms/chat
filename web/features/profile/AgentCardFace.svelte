<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { isBotOwner, prettyModel } from "../chat/model";
  import BotTag from "../hooks/BotTag.svelte";
  import AgentCardBotInfo from "./AgentCardBotInfo.svelte";
  import { usageAccount } from "./agentLive";
  import {
    accountTitle,
    agentVia,
    CARD_CHIP,
    CARD_LINE,
    clientLabel,
    type AgentCardProps,
  } from "./card";
  import { profileText } from "./copy";

  /** The top of an agent's card: its face, its @full name, its account (email · plan) and its model and machine. */
  let { card, fullName }: { card: AgentCardProps; fullName: string } = $props();
  // A bot (a channel bot, a webhook) has no person: its own face and @name, the BOT tag, no "by <owner>" (Gimenes,
  // thread 0865958b: the card and the @ list show the same picture as its messages).
  const bot = $derived(isBotOwner(card.owner));
  // The account its plan usage belongs to: every viewer of the card sees it (the owner's decision,
  // docs/agents_deliberate_decisions.md). Only your own agents report usage (`live.usage`).
  const account = $derived(usageAccount(card.live?.usage ?? null));
</script>

<div class="relative flex flex-col items-center gap-1 pt-2 text-center">
  {#if bot}<Avatar
      subject={{ kind: "bot", picture: card.picture ?? null }}
      size="chat"
      data-agent-card-bot
      class={card.large ? "size-20 rounded-2xl" : "size-16 rounded-2xl"}
    />{:else}<Avatar
      subject={{ kind: "agent", via: agentVia(card) }}
      size="xl"
      tint
      spin={card.live?.working}
      class={card.large ? "size-20 text-4xl" : "size-16 text-3xl"}
    />{/if}
  <span
    data-agent-full
    class={[
      "mt-2 max-w-full truncate font-semibold leading-6 tracking-tight [text-shadow:0_0_12px_var(--color-holo-glow)]",
      card.large ? "text-xl" : "text-lg",
    ]}>@{fullName}</span
  >
  {#if bot}<BotTag
      label={profileText(card.lang, "agentBot")}
    />{#if card.botInfo}<AgentCardBotInfo
        load={card.botInfo}
        lang={card.lang}
      />{/if}{/if}
  {#if account}<span
      data-agent-usage-account
      title={accountTitle(card, account.org)}
      class="flex max-w-full min-w-0 items-baseline justify-center gap-1 {CARD_LINE}"
      ><span data-agent-usage-email class="min-w-0 truncate"
        >{account.email}</span
      >{#if account.plan}<span data-agent-usage-plan class="shrink-0"
          >· {account.plan}</span
        >{/if}</span
    >{/if}
  {#if card.live?.model || card.live?.machine}<div
      data-agent-chips
      class="mt-1 flex max-w-full min-w-0 flex-wrap justify-center gap-1"
    >
      {#if card.live.model}<span
          data-agent-model
          title={clientLabel(card)}
          class={CARD_CHIP}>{prettyModel(card.live.model)}</span
        >{/if}
      {#if card.live.machine}<span data-agent-host class={CARD_CHIP}
          >{card.live.machine}</span
        >{/if}
    </div>{/if}
</div>
