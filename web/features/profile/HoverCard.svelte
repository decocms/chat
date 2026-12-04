<script lang="ts" module>
  /** How long the pointer rests on a name before its card opens, and how long the card stays after it leaves. */
  export const HOVER_OPEN_MS = 450;
  export const HOVER_CLOSE_MS = 150;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import { fetchProfile } from "./api";
  import type { ProfileLang } from "./copy";
  import ProfileCard from "./ProfileCard.svelte";

  /** A name (a message's author, a mention chip) that shows the person's card when a mouse rests on it: the same card
   *  and popover as a click on their avatar (PersonCard), for an agent its person's. The name keeps its own click (a
   *  mention opens the DM) and its layout: the wrapper is an inline span, the card floats in a portal. Only a mouse
   *  opens it (never touch or pen); it takes no focus, and Escape or leaving closes it. */
  let {
    email,
    lang,
    children,
  }: { email: string; lang?: ProfileLang; children: Snippet } = $props();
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
  $effect(() => () => clearTimeout(timer));
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (a mouse-only extra: the name keeps its own role and click) -->
<span
  bind:this={anchor}
  data-hover-card={email}
  onpointerenter={enter}
  onpointerleave={leave}
  onpointerdown={() => clearTimeout(timer)}>{@render children()}</span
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
    </PopoverContent>{/if}</Popover
>
