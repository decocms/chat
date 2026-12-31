<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { buttonVariants } from "../../lib/studio/button";
  import { cn } from "../../lib/studio/utils";
  import type { BarLine } from "./model";
  /** The phone's bottom bar as it is drawn: Back, where you are, and the pencil. The room fills it (PhoneRoomBar), and so
   *  does the room that still loads (RoomSkeleton), so it does not move when the room comes. */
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
    root?: HTMLElement | null;
  } = $props();
  const PLACE =
    "h-14 min-w-0 flex-1 shrink justify-between gap-1 rounded-xl px-2 text-left font-normal";
</script>

{#snippet name()}<span class="flex min-w-0 flex-col items-start"
    >{#if title || !loading}<span
        data-phone-bar-title
        class="max-w-full truncate text-base leading-5 font-semibold"
        >{title}</span
      >{:else}<span class="flex h-5 items-center">{@render loading()}</span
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
      >{/if}</span
  ><Icon
    icon="chevron-up"
    size={18}
    class="size-4.5 text-muted-foreground"
  />{/snippet}

<nav
  bind:this={root}
  data-phone-room-bar
  aria-label={t("Barra da sala")}
  class="pointer-events-auto flex items-stretch gap-1 border-t border-border bg-background px-1 pt-0.5 pb-[env(safe-area-inset-bottom)] font-sans text-foreground"
>
  <Button
    variant="ghost"
    data-phone-bar-back
    class="h-14 min-w-11 shrink-0 gap-1 rounded-xl px-2 text-sm font-medium text-muted-foreground"
    onclick={onback}
    ><Icon icon="arrow-left" size={20} class="size-5" />{t("Voltar")}</Button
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
      class="h-14 w-14 shrink-0 rounded-xl px-0"
      onclick={onwrite}
      ><span
        class="relative flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"
        ><Icon
          icon="pencil-01"
          size={20}
          class="size-5"
        />{#if pencil.draft}<span
            data-phone-bar-draft
            class="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-brand ring-2 ring-background"
          ></span>{/if}</span
      ></Button
    >{/if}
</nav>
