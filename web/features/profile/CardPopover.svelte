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
  import AgentCard from "./AgentCard.svelte";
  import { agentRoom, type AgentLive } from "./agentLive";
  import CardPopoverAgent from "./CardPopoverAgent.svelte";
  import CardPopoverPerson from "./CardPopoverPerson.svelte";
  import { cardKey, type CardSubject } from "./cardPopover";
  import { pageLang, profileText } from "./copy";
  import { SHEET_SURFACE } from "./sheet";

  /** An avatar, name, or mention opens the same card on click, tap, or Enter. The card opens in a
   * bottom drawer on phones and an anchored popover on desktop. The trigger stays inline. */
  let {
    label,
    title,
    side = "bottom",
    class: className = "",
    children,
    ...subject
  }: CardSubject & {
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
  const language = $derived(subject.lang ?? pageLang());
  const room = agentRoom();
  let open = $state(false);
  let restoreFocus = true;
  let anchor = $state.raw<HTMLElement | null>(null);
  // The drawer still draws the card while it slides out: it keeps the last answer, so the card does not shrink.
  let lastLive: AgentLive | null = null;
  const live = $derived.by(() => {
    if (open)
      lastLive = subject.agent
        ? (room?.live(subject.email, subject.agent.name) ?? null)
        : null;
    return lastLive;
  });
  function toggle(event: Event) {
    event.preventDefault();
    event.stopPropagation();
    restoreFocus = true;
    open = !open;
  }
  function keydown(event: KeyboardEvent) {
    if (event.key === "Enter" || event.key === " ") toggle(event);
  }
  function leave() {
    restoreFocus = false;
    open = false;
  }
  const keepFocus = (event: Event) => event.preventDefault();
  function returnFocus(event: Event) {
    event.preventDefault();
    if (restoreFocus) anchor?.focus({ preventScroll: true });
  }
</script>

<span
  bind:this={anchor}
  data-card-trigger={cardKey(subject)}
  role="button"
  tabindex="0"
  aria-label={label}
  {title}
  aria-haspopup="dialog"
  aria-expanded={open}
  class={["cursor-pointer", className]}
  onclick={toggle}
  onkeydown={keydown}>{@render children?.()}</span
><!-- No space here: in a sentence it would show after a mention ("@ana ,"). -->{#if phone.current}<Drawer
    bind:open
  >
    <DrawerContent
      side="bottom"
      closeLabel={profileText(language, "close")}
      data-card-content={cardKey(subject)}
      surfaceClass={SHEET_SURFACE}
      class="overflow-y-auto"
      onCloseAutoFocus={returnFocus}
    >
      <SheetTitle class="sr-only"
        >{label ??
          subject.agent?.name ??
          profileText(language, "profile")}</SheetTitle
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
        onOpenAutoFocus={keepFocus}
        onCloseAutoFocus={keepFocus}
        data-card-content={cardKey(subject)}
        class="w-72 max-w-[calc(100vw-16px)] border-0 bg-transparent p-0 shadow-none"
      >
        {@render card(false)}
      </PopoverContent>{/if}
  </Popover>{/if}

{#snippet card(sheet: boolean)}
  {#if subject.email === "ai"}<AgentCard
      owner="ai"
      name="chat"
      lang={language}
      {sheet}
    />{:else if subject.agent}<CardPopoverAgent
      {subject}
      agent={subject.agent}
      {live}
      lang={language}
      {sheet}
      onleave={leave}
    />{:else}<CardPopoverPerson
      {subject}
      lang={language}
      {sheet}
      onleave={leave}
    />{/if}
{/snippet}
