<script module lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";

  const phone = new MediaQuery(MOBILE_QUERY);
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import { fetchProfile } from "./api";
  import { profileText, type ProfileLang } from "./copy";
  import ProfileCard from "./ProfileCard.svelte";
  import AgentCard from "./AgentCard.svelte";
  import ProfileSheetSkeleton from "./ProfileSheetSkeleton.svelte";
  import { SHEET_SIDES, SHEET_SURFACE } from "./sheet";
  import type { BotInfo } from "./botInfo";
  import { channelBotId } from "../../../shared/channelBot";
  import { isBotOwner } from "../chat/model";
  import { agentRoom, type AgentLive } from "./agentLive";
  import Self from "./CardPopover.svelte";

  /** An avatar, name, or mention opens the same card on click, tap, or Enter. The card opens in a
   * bottom drawer on phones and an anchored popover on desktop. The trigger stays inline. */
  let {
    email,
    agent,
    picture,
    botInfo,
    lang,
    ondm,
    label,
    title,
    side = "bottom",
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
    /** The trigger's tooltip. */
    title?: string;
    /** Where the card opens on a computer: under the trigger, or beside it (a row at the foot of the sidebar). */
    side?: "bottom" | "right";
    /** For a box (an avatar): `inline-flex` keeps it the avatar's size. A name or a chip passes none. */
    class?: string;
    /** What opens the card; none when the control only lies over its row (the agents' rows). */
    children?: Snippet;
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
  let restoreFocus = true;
  let anchor = $state<HTMLElement | null>(null);
  // A bot's synthetic owner (bot-…@channel.invalid) is internal: it never goes in the page, not even an attribute.
  const key = $derived(
    agent
      ? isBotOwner(email)
        ? `bot/${agent.name}`
        : `${email}/${agent.name}`
      : email,
  );
  // The drawer still draws the card while it slides out: it keeps the last answer, so the card does not shrink.
  let lastLive: AgentLive | null = null;
  const live = $derived.by(() => {
    if (open) lastLive = agent ? (room?.live(email, agent.name) ?? null) : null;
    return lastLive;
  });
  function toggle(event: Event) {
    event.preventDefault();
    event.stopPropagation();
    restoreFocus = true;
    open = !open;
  }
  function closeForNavigation() {
    restoreFocus = false;
    open = false;
  }
</script>

<span
  bind:this={anchor}
  data-card-trigger={key}
  role="button"
  tabindex="0"
  aria-label={label}
  {title}
  aria-haspopup="dialog"
  aria-expanded={open}
  class={["cursor-pointer", className]}
  onclick={toggle}
  onkeydown={(event) => {
    if (event.key === "Enter" || event.key === " ") toggle(event);
  }}>{@render children?.()}</span
><!-- No space here: in a sentence it would show after a mention ("@ana ,"). -->{#if phone.current}<Drawer
    bind:open
  >
    <DrawerContent
      side="bottom"
      closeLabel={profileText(language, "close")}
      data-card-content={key}
      surfaceClass={SHEET_SURFACE}
      class="overflow-y-auto"
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (restoreFocus) anchor?.focus({ preventScroll: true });
      }}
    >
      <SheetTitle class="sr-only"
        >{label ?? agent?.name ?? profileText(language, "profile")}</SheetTitle
      >
      {@render card(true)}
    </DrawerContent>
  </Drawer>{:else}<Popover bind:open
    >{#if open}<PopoverContent
        customAnchor={anchor}
        {side}
        align={side === "right" ? "end" : "start"}
        sideOffset={6}
        trapFocus={false}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        data-card-content={key}
        class="w-72 max-w-[calc(100vw-16px)] border-0 bg-transparent p-0 shadow-none"
      >
        {@render card(false)}
      </PopoverContent>{/if}
  </Popover>{/if}

{#snippet card(sheet: boolean)}
  {#if email === "ai"}<AgentCard
      owner="ai"
      name="chat"
      lang={language}
      {sheet}
    />{:else if agent}<AgentCard
      owner={email}
      name={agent.name}
      {picture}
      {botInfo}
      kind={agent.kind}
      {live}
      lang={language}
      {sheet}
      ago={room?.ago}
      onopen={room?.open
        ? (msg, thread) => {
            closeForNavigation();
            room.open?.(msg, thread);
          }
        : undefined}
      ontoggle={room?.toggle && live?.id && email === room.me
        ? (on) => room.toggle?.(live.id!, on)
        : undefined}
      >{#snippet ownerTrigger(face)}<Self
          {email}
          lang={language}
          ondm={ondm
            ? (person) => {
                // Their card is over this one: both close.
                closeForNavigation();
                ondm(person);
              }
            : undefined}
          class="inline-flex rounded-full focus-visible:outline-2 focus-visible:outline-ring"
          >{@render face()}</Self
        >{/snippet}</AgentCard
    >{#if botId && room?.manageBot}{@render action(
        sheet,
        { "data-card-manage": botId },
        profileText(language, "manageBot"),
        () => room.manageBot?.(botId),
      )}{/if}{:else}{#await fetchProfile(email)}{#if sheet}<ProfileSheetSkeleton
        />{:else}<div
          data-card-skeleton
          class="aspect-[5/7] w-full animate-pulse rounded-3xl bg-popover motion-reduce:animate-none"
        ></div>{/if}{:then p}{#if p}<ProfileCard
          profile={p}
          lang={language}
          {sheet}
        />{/if}{/await}
    {#if ondm}{@render action(
        sheet,
        { "data-card-dm": email },
        profileText(language, "dm"),
        () => ondm(email),
      )}{/if}{/if}
{/snippet}

{#snippet action(
  sheet: boolean,
  data: Record<`data-${string}`, string>,
  text: string,
  run: () => void,
)}{#snippet button(size: "sm" | "lg", look: string)}<Button
      {...data}
      {size}
      class={look}
      onclick={() => {
        closeForNavigation();
        run();
      }}>{text}</Button
    >{/snippet}{#if sheet}<!-- On the card's dark surface in both themes: a light button, over the foil. -->
    <div class={["relative z-20 w-full shrink-0 pt-2 pb-1", SHEET_SIDES]}>
      {@render button(
        "lg",
        "w-full bg-holo-foreground text-holo-from hover:bg-holo-foreground/90",
      )}
    </div>{:else}{@render button("sm", "mt-2 w-full")}{/if}{/snippet}
