<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";
  import { cn } from "../../lib/studio/cn";
  import {
    PILL_ACTION,
    PILL_FOOT,
    PILL_RETURNS,
    PILL_ROOM,
    PILL_ROUND,
    PILL_SIDE,
  } from "./look";

  /** The name, as a button and while the room loads. */
  const PLACE =
    "h-12 min-w-0 flex-1 shrink flex-col justify-center gap-0 rounded-3xl px-1 text-center font-normal";
  const PLACE_ONLY = cn(buttonVariants({ variant: "ghost" }), PLACE);
  const BACK = `${PILL_SIDE} flex-col gap-0.5 px-0 text-[0.6875rem] leading-3.5 font-semibold`;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { Translate } from "../../lib/translate";
  import { placeLabel, type BarLine } from "./model";
  /** The phone's bottom bar as it is drawn: Back, where you are, and the pencil. The room fills it (PhoneRoomBar), and so
   *  does the room that still loads (RoomSkeleton), so it does not move when the room comes. A pill over the conversation
   *  (look.ts): what is around it is the chat's, to see and to touch. */
  let {
    root = $bindable(null),
    ...props
  }: {
    t: Translate;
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

{#snippet name()}{#if props.title || !props.loading}<span
      class="flex h-5 max-w-full min-w-0 items-center gap-0.5"
      ><span
        data-phone-bar-title
        class="min-w-0 truncate text-base leading-5 font-semibold"
        >{props.title}</span
      ><Icon
        icon="chevron-up"
        size={16}
        class="size-4 shrink-0 text-muted-foreground"
      /></span
    >{:else}<span class="flex h-5 items-center"
      >{@render props.loading("w-24")}</span
    >{/if}{#if props.line.text}<span
      data-phone-bar-line={props.line.kind}
      class={[
        "max-w-full truncate text-xs leading-4",
        props.line.kind === "waiting"
          ? "font-medium text-brand-purple-text"
          : props.line.kind === "failed"
            ? "font-medium text-destructive-text"
            : "text-muted-foreground",
      ]}>{props.line.text}</span
    >{:else if props.subtitle && props.loading}<span
      class="flex h-4 items-center">{@render props.loading("w-24")}</span
    >{/if}{/snippet}

<div class={["pt-2", PILL_FOOT]}>
  <nav
    bind:this={root}
    data-phone-room-bar
    aria-label={props.t("Barra da sala")}
    class={[PILL_ROOM, props.returns && PILL_RETURNS]}
  >
    <Button
      variant="ghost"
      data-phone-bar-back
      class={BACK}
      onclick={props.onback}
      ><Icon icon="arrow-left" size={22} class="size-5.5" />{props.t(
        "Voltar",
      )}</Button
    >
    {#if props.onplace}<Button
        variant="ghost"
        data-phone-bar-place={props.place}
        aria-haspopup="dialog"
        aria-label={placeLabel(props.title, props.line, props.t)}
        class={PLACE}
        onclick={props.onplace}>{@render name()}</Button
      >{:else}<span class={PLACE_ONLY}>{@render name()}</span>{/if}
    {#if props.pencil}<Button
        variant="ghost"
        data-phone-bar-write
        aria-label={props.pencil.label}
        class={PILL_ACTION}
        onclick={props.onwrite}
        ><span class={PILL_ROUND}
          ><Icon
            icon="pencil-01"
            size={20}
            class="size-5"
          />{#if props.pencil.draft}<span
              data-phone-bar-draft
              class="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-brand ring-2 ring-background"
            ></span>{/if}</span
        ></Button
      >{:else}<!-- The name stays in the middle. --><span
        aria-hidden="true"
        class={PILL_SIDE}
      ></span>{/if}
  </nav>
</div>
