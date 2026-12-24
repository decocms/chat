<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { SlotRowView } from "./slotRows";
  /** One row of the composer's slot. Every state has this shape and this height (60 px on a phone, 52 px on a
   *  computer), so a swap moves nothing. With no `run`, it is the picture of the row (RoomSkeleton). */
  let { row, enter = false }: { row: SlotRowView; enter?: boolean } = $props();
</script>

<div
  data-slot-row
  class={cn(
    "flex h-15 min-w-0 shrink-0 items-center gap-2 px-3 md:h-13",
    enter && "animate-step-in motion-reduce:animate-none",
  )}
>
  <span
    aria-hidden="true"
    class={cn(
      "flex size-6 shrink-0 items-center justify-center rounded-md bg-background",
      row.tone === "failed"
        ? "text-destructive-text"
        : row.tone === "you"
          ? "text-brand-purple-text"
          : "text-muted-foreground",
    )}
    ><Icon
      icon={row.icon}
      size={14}
      class={row.pulse
        ? "animate-pulse-brightness motion-reduce:animate-none"
        : ""}
    /></span
  >
  <div class="flex max-h-10 min-w-0 flex-1 flex-col overflow-hidden">
    <p data-slot-title class="m-0 line-clamp-2 shrink-0 font-medium leading-5">
      <span class={row.short ? "max-md:hidden" : ""}>{row.title}</span
      >{#if row.short}<span class="md:hidden">{row.short}</span>{/if}
    </p>
    {#key row.note}{#if row.detail}<p
          data-slot-detail
          data-slot-note={row.note}
          role={row.note === undefined ? undefined : "alert"}
          class="m-0 shrink-0 truncate leading-5 text-muted-foreground"
        >
          {row.detail}
        </p>{/if}{/key}
  </div>
  {#if row.actions.length}<div class="flex shrink-0 items-center gap-1">
      {#each row.actions as action (action.key)}<button
          type="button"
          data-slot-action={action.key}
          aria-expanded={action.expanded}
          title={action.hint ?? (action.icon ? action.label : undefined)}
          disabled={action.disabled}
          class="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-transparent bg-background px-2.5 py-2 font-sans text-sm text-foreground transition-colors hover:border-border focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-default disabled:opacity-60 motion-reduce:transition-none md:min-h-9 md:px-3"
          onclick={() => action.run?.()}
          >{#if action.icon}<Icon icon={action.icon} size={16} />{/if}<span
            class={action.icon ? "max-md:sr-only" : ""}>{action.label}</span
          ></button
        >{/each}
    </div>{/if}
  {#if row.close}{@const close = row.close}<button
      type="button"
      data-slot-close
      aria-label={close.label}
      title={close.label}
      disabled={close.disabled}
      class="relative inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground after:absolute after:-inset-2 after:content-[''] hover:bg-secondary-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-60"
      onclick={() => close.run()}><Icon icon="x" size={14} /></button
    >{/if}
</div>
