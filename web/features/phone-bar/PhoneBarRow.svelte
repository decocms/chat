<script lang="ts" module>
  /** The name, as a button and while the room loads. */
  const PLACE =
    "h-12 min-w-0 flex-1 shrink flex-col justify-center gap-0 rounded-3xl px-1 text-center font-normal";
  /** What is on each side of it: 60px. With very large text the sides stay narrow, so that the name has room. */
  const SIDE = "h-12 w-[min(3.75rem,18vw)] shrink-0 rounded-3xl";
  const BACK = `${SIDE} flex-col gap-0.5 px-0 text-[0.6875rem] leading-3.5 font-semibold`;
  const WRITE = `${SIDE} justify-end px-0.5 hover:bg-transparent`;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { buttonVariants } from "../../lib/studio/button";
  import { cn } from "../../lib/studio/cn";
  import {
    PILL,
    PILL_FOOT,
    PILL_GLASS,
    PILL_RETURNS,
    PILL_WIDTH,
  } from "./look";
  import type { BarLine } from "./model";
  /** The phone's bottom bar as it is drawn: Back, where you are, and the pencil. The room fills it (PhoneRoomBar), and so
   *  does the room that still loads (RoomSkeleton), so it does not move when the room comes. A pill over the conversation
   *  (look.ts): what is around it is the chat's, to see and to touch. */
  let {
    t,
    title,
    line,
    place,
    pencil = null,
    onback,
    onplace,
    onwrite,
    loading,
    subtitle = false,
    returns = false,
    root = $bindable(null),
  }: {
    t: (text: string, vars?: Record<string, string | number>) => string;
    title: string;
    line: BarLine;
    /** What is on screen (tests read it). */
    place?: string;
    /** The pencil's name; null: there is nothing to write here. */
    pencil?: { label: string; draft: boolean } | null;
    onback?: (event: MouseEvent) => void;
    /** Opens the map; without it the name is only a name (the room still loads). */
    onplace?: () => void;
    onwrite?: () => void;
    /** The name is not known yet: a line in its place. */
    loading?: Snippet<[width?: string]>;
    /** The second line is not known yet either. */
    subtitle?: boolean;
    /** It comes back in the place of the composer that closed. */
    returns?: boolean;
    root?: HTMLElement | null;
  } = $props();
</script>

{#snippet name()}{#if title || !loading}<span
      class="flex h-5 max-w-full min-w-0 items-center gap-0.5"
      ><span
        data-phone-bar-title
        class="min-w-0 truncate text-base leading-5 font-semibold">{title}</span
      ><Icon
        icon="chevron-up"
        size={16}
        class="size-4 shrink-0 text-muted-foreground"
      /></span
    >{:else}<span class="flex h-5 items-center">{@render loading("w-24")}</span
    >{/if}{#if line.text}<span
      data-phone-bar-line={line.kind}
      class={[
        "max-w-full truncate text-xs leading-4",
        line.kind === "waiting"
          ? "font-medium text-brand-purple-text"
          : line.kind === "failed"
            ? "font-medium text-destructive-text"
            : "text-muted-foreground",
      ]}>{line.text}</span
    >{:else if subtitle && loading}<span class="flex h-4 items-center"
      >{@render loading("w-24")}</span
    >{/if}{/snippet}

<div class={["pt-2", PILL_FOOT]}>
  <nav
    bind:this={root}
    data-phone-room-bar
    aria-label={t("Barra da sala")}
    class={[
      "pointer-events-auto flex h-15 items-center gap-1 px-1.5 font-sans select-none",
      PILL,
      PILL_GLASS,
      PILL_WIDTH,
      returns && PILL_RETURNS,
    ]}
  >
    <Button variant="ghost" data-phone-bar-back class={BACK} onclick={onback}
      ><Icon icon="arrow-left" size={22} class="size-5.5" />{t(
        "Voltar",
      )}</Button
    >
    {#if onplace}<Button
        variant="ghost"
        data-phone-bar-place={place}
        aria-haspopup="dialog"
        aria-label={[title, line.text, t("Abrir o mapa da sala")]
          .filter(Boolean)
          .join(". ")}
        class={PLACE}
        onclick={onplace}>{@render name()}</Button
      >{:else}<span class={cn(buttonVariants({ variant: "ghost" }), PLACE)}
        >{@render name()}</span
      >{/if}
    {#if pencil}<Button
        variant="ghost"
        data-phone-bar-write
        aria-label={pencil.label}
        class={WRITE}
        onclick={onwrite}
        ><span
          class="relative flex size-[min(2.75rem,14vw)] items-center justify-center rounded-full bg-primary text-primary-foreground"
          ><Icon
            icon="pencil-01"
            size={20}
            class="size-5"
          />{#if pencil.draft}<span
              data-phone-bar-draft
              class="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-brand ring-2 ring-background"
            ></span>{/if}</span
        ></Button
      >{:else}<!-- The name stays in the middle. --><span
        aria-hidden="true"
        class={SIDE}
      ></span>{/if}
  </nav>
</div>
