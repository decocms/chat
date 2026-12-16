<script lang="ts">
  import type { Snippet } from "svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import { fetchProfile } from "./api";
  import { profileText, type ProfileLang } from "./copy";
  import ProfileCard from "./ProfileCard.svelte";
  import AgentCard from "./AgentCard.svelte";
  import type { BotInfo } from "./botInfo";
  import { channelBotId } from "../../../shared/channelBot";
  import { isBotOwner } from "../chat/model";
  import { agentRoom } from "./agentLive";
  import Self from "./CardPopover.svelte";

  /** A person or an agent wherever the app shows one: an avatar, a message's author name, a mention chip. One gesture
   *  (Gimenes, thread 01699c39): a click or a tap (or Enter) opens their card as a popover; a hover does nothing (a
   *  mention chip only underlines, in its own CSS). Escape or a click outside closes it. A person's card has "Send a
   *  message" (`ondm`); an agent's (`agent`) is its own card (AgentCard), with no message button, whose person's face
   *  opens their card. The wrapper is an inline span with no box of its own (no layout shift); the card floats in a
   *  portal and takes no focus. */
  let {
    email,
    agent,
    picture,
    botInfo,
    lang,
    ondm,
    label,
    class: className = "",
    children,
  }: {
    /** The person (an agent's: its person). */
    email: string;
    /** The agent, when it is one: its @name here and kind. */
    agent?: { name: string; kind?: string | null };
    /** A bot's own picture (its messages' face): its card shows it, not an agent's mark. */
    picture?: string | null;
    /** A bot's card: who made it and when (AgentCard). */
    botInfo?: (() => Promise<BotInfo | null>) | null;
    lang?: ProfileLang;
    /** Your DM with the person (only a person's card has the button). */
    ondm?: (email: string) => void;
    /** The control's name for a screen reader (an avatar has no text of its own). */
    label?: string;
    /** For a box (an avatar): `inline-flex` keeps it the avatar's size. A name or a chip passes none. */
    class?: string;
    children: Snippet;
  } = $props();
  const language = $derived<ProfileLang>(
    lang ??
      (typeof document !== "undefined" &&
      document.documentElement.lang.startsWith("en")
        ? "en"
        : "pt"),
  );
  const room = agentRoom();
  // A channel bot's card has "Gerenciar" where a person's has "Mandar mensagem": any member may manage a bot.
  const botId = $derived(agent ? channelBotId(email) : null);
  let open = $state(false);
  let anchor = $state<HTMLElement | null>(null);
  // A bot's synthetic owner (bot-…@channel.invalid) is internal: it never goes in the page, not even an attribute.
  const key = $derived(
    agent
      ? isBotOwner(email)
        ? `bot/${agent.name}`
        : `${email}/${agent.name}`
      : email,
  );
  const live = $derived(
    open && agent ? (room?.live(email, agent.name) ?? null) : null,
  );
  function toggle(event: Event) {
    event.preventDefault();
    event.stopPropagation();
    open = !open;
  }
</script>

<span
  bind:this={anchor}
  data-card-trigger={key}
  role="button"
  tabindex="0"
  aria-label={label}
  aria-haspopup="dialog"
  aria-expanded={open}
  class={["cursor-pointer", className]}
  onclick={toggle}
  onkeydown={(event) => {
    if (event.key === "Enter" || event.key === " ") toggle(event);
  }}>{@render children()}</span
><Popover bind:open
  >{#if open}<PopoverContent
      customAnchor={anchor}
      side="bottom"
      align="start"
      sideOffset={6}
      trapFocus={false}
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => event.preventDefault()}
      data-card-content={key}
      class="w-72 max-w-[calc(100vw-16px)] border-0 bg-transparent p-0 shadow-none"
    >
      {#if email === "ai"}<AgentCard
          owner="ai"
          name="chat"
          lang={language}
        />{:else if agent}<AgentCard
          owner={email}
          name={agent.name}
          {picture}
          {botInfo}
          kind={agent.kind}
          {live}
          lang={language}
          ago={room?.ago}
          onopen={room?.open
            ? (msg, thread) => {
                open = false;
                room.open?.(msg, thread);
              }
            : undefined}
          ontoggle={room?.toggle && live?.id && email === room.me
            ? (on) => room.toggle?.(live.id!, on)
            : undefined}
          >{#snippet ownerTrigger(face)}<Self
              {email}
              lang={language}
              {ondm}
              class="inline-flex rounded-full focus-visible:outline-2 focus-visible:outline-ring"
              >{@render face()}</Self
            >{/snippet}</AgentCard
        >{#if botId && room?.manageBot}<Button
            data-card-manage={botId}
            size="sm"
            class="mt-2 w-full"
            onclick={() => {
              open = false;
              room.manageBot?.(botId);
            }}>{profileText(language, "manageBot")}</Button
          >{/if}{:else}{#await fetchProfile(email)}<div
            data-card-skeleton
            class="aspect-[5/7] w-full animate-pulse rounded-3xl bg-popover motion-reduce:animate-none"
          ></div>{:then p}{#if p}<ProfileCard
              profile={p}
              lang={language}
            />{/if}{/await}
        {#if ondm}<Button
            data-card-dm={email}
            size="sm"
            class="mt-2 w-full"
            onclick={() => {
              open = false;
              ondm(email);
            }}>{profileText(language, "dm")}</Button
          >{/if}{/if}
    </PopoverContent>{/if}</Popover
>
