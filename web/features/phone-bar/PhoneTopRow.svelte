<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";
  import { cn } from "../../lib/studio/cn";
  import { TOP_ROUND, TOP_ROW } from "./look";

  /** The name, as a button and while the room loads. */
  const NAME =
    "h-auto min-h-11 min-w-0 flex-1 shrink flex-col items-start justify-center gap-0 rounded-xl px-1 text-left font-normal";
  const NAME_ONLY = cn(buttonVariants({ variant: "ghost" }), NAME);
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { BarLine } from "./model";
  /** The row at the top of a conversation on a phone, as it is drawn: Back, where you are, and the search. The room fills
   *  it (PhoneRoomTop), and so does the room that still loads (RoomSkeleton), so nothing moves when the room comes. */
  let {
    t,
    title,
    line,
    searchLabel,
    onback,
    onplace,
    onsearch,
    onnewthread,
    newThreadPlaceholder,
    loading,
    subtitle = false,
    searchButton = $bindable(null),
  }: {
    t: (text: string, vars?: Record<string, string | number>) => string;
    title: string;
    line: BarLine;
    searchLabel: string;
    onback?: (event: MouseEvent) => void;
    /** Opens the map; without it the name is only a name (the room still loads). */
    onplace?: () => void;
    onsearch?: () => void;
    onnewthread?: () => void;
    newThreadPlaceholder?: boolean;
    /** The name is not known yet: a line in its place. */
    loading?: Snippet<[width?: string]>;
    /** The second line is not known yet either. */
    subtitle?: boolean;
    searchButton?: HTMLElement | null;
  } = $props();
</script>

{#snippet name()}{#if title || !loading}<span
      class="flex h-5 max-w-full min-w-0 items-center gap-0.5"
      ><span
        data-phone-bar-title
        class="min-w-0 truncate text-base leading-5 font-semibold">{title}</span
      ><Icon
        icon="chevron-down"
        size={16}
        class="size-4 shrink-0 text-muted-foreground"
      /></span
    >{:else}<span class="flex h-5 items-center">{@render loading("w-32")}</span
    >{/if}{#if line.text}<span
      data-phone-bar-line={line.kind}
      class={[
        "flex max-w-full min-w-0 items-center gap-1 text-xs leading-4",
        line.kind === "waiting"
          ? "font-medium text-brand-purple-text"
          : "text-muted-foreground",
      ]}
      >{#if line.kind === "done"}<Icon
          icon="check-circle"
          size={12}
          class="size-3 shrink-0 text-success"
        />{/if}<span class="min-w-0 truncate">{line.text}</span></span
    >{:else if subtitle && loading}<span class="flex h-4 items-center"
      >{@render loading("w-24")}</span
    >{/if}{/snippet}

<nav data-phone-room-top aria-label={t("Barra da sala")} class={TOP_ROW}>
  <IconButton
    label={t("Voltar")}
    size="icon"
    data-phone-bar-back
    class={TOP_ROUND}
    onclick={onback}
    ><Icon icon="arrow-left" size={22} class="size-5.5" /></IconButton
  >
  {#if onplace}<Button
      variant="ghost"
      data-phone-bar-place="chat"
      aria-haspopup="dialog"
      aria-label={[title, line.text, t("Abrir o mapa da sala")]
        .filter(Boolean)
        .join(". ")}
      class={NAME}
      onclick={onplace}>{@render name()}</Button
    >{:else}<span class={NAME_ONLY}>{@render name()}</span>{/if}
  <IconButton
    bind:ref={searchButton}
    label={searchLabel}
    size="icon"
    data-phone-top-search
    class={TOP_ROUND}
    onclick={onsearch}
    ><Icon icon="search-md" size={22} class="size-5.5" /></IconButton
  >
  {#if onnewthread || newThreadPlaceholder}
    <IconButton
      label={t("Nova thread")}
      size="icon"
      data-phone-top-new-thread
      class={TOP_ROUND}
      disabled={!onnewthread}
      onclick={onnewthread}
      ><Icon icon="plus" size={22} class="size-5.5" /></IconButton
    >
  {/if}
</nav>
