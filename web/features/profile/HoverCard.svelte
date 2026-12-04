<script lang="ts" module>
  /** How long the pointer rests on a name before its card opens, and how long the card stays after it leaves. */
  export const HOVER_OPEN_MS = 450;
  export const HOVER_CLOSE_MS = 150;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import { fetchProfile } from "./api";
  import { profileText, type ProfileLang } from "./copy";
  import ProfileCard from "./ProfileCard.svelte";

  /** A person (or an agent: its person) wherever the app shows one: an avatar, a message's author name, a mention
   *  chip. The one place their two gestures live (Gimenes #8901): a mouse resting on it opens their card (after a
   *  delay; leaving or Escape closes it), a click goes to your DM with them (`ondm`). Touch has no hover, so a tap
   *  opens the card, which carries a "Send a message" button. Enter does what a click does. The wrapper is an inline
   *  span with no box of its own (no layout shift); the card floats in a portal and takes no focus. With no `ondm`
   *  (no DM here) a click opens the card too. */
  let {
    email,
    lang,
    ondm,
    label,
    class: className = "",
    children,
  }: {
    email: string;
    lang?: ProfileLang;
    /** Your DM with them (an agent's: its person's). */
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
  let open = $state(false);
  let anchor = $state<HTMLElement | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The pointer of the gesture in progress: a click from a mouse goes to the DM, one from touch or pen opens the card.
  let pointer = "mouse";
  const soon = (value: boolean, ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => (open = value), ms);
  };
  const enter = (event: PointerEvent) => {
    if (event.pointerType === "mouse") soon(true, HOVER_OPEN_MS);
  };
  const leave = (event: PointerEvent) => {
    if (event.pointerType === "mouse") soon(false, HOVER_CLOSE_MS);
  };
  const dm = () => {
    clearTimeout(timer);
    open = false;
    ondm?.(email);
  };
  function click(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    clearTimeout(timer);
    if (pointer !== "mouse" || !ondm) open = !open;
    else dm();
    pointer = "mouse";
  }
  $effect(() => () => clearTimeout(timer));
</script>

<span
  bind:this={anchor}
  data-hover-card={email}
  role="button"
  tabindex="0"
  aria-label={label}
  aria-haspopup="dialog"
  aria-expanded={open}
  class={["cursor-pointer", className]}
  onpointerenter={enter}
  onpointerleave={leave}
  onpointerdown={(event) => {
    pointer = event.pointerType || "mouse";
    clearTimeout(timer);
  }}
  onclick={click}
  onkeydown={(event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (ondm) dm();
    else open = !open;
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
      onpointerenter={enter}
      onpointerleave={leave}
      data-hover-card-content={email}
      class="w-72 max-w-[calc(100vw-16px)] border-0 bg-transparent p-0 shadow-none"
    >
      {#await fetchProfile(email)}<div
          class="rounded-2xl bg-popover p-4 text-xs text-muted-foreground"
        >
          …
        </div>{:then p}{#if p}<ProfileCard
            profile={p}
            lang={language}
          />{/if}{/await}
      {#if ondm}<Button
          data-hover-card-dm={email}
          size="sm"
          class="mt-2 w-full"
          onclick={dm}>{profileText(language, "dm")}</Button
        >{/if}
    </PopoverContent>{/if}</Popover
>
