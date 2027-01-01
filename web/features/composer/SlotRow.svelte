<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/cn";
  import type { SlotRowView } from "./slotRows";
  /** One row of the composer's slot. Every state has this shape and this height (60 px on a phone, 52 px on a
   *  computer), so a swap moves nothing. With no `run`, it is the picture of the row (RoomSkeleton). */
  let { row, enter = false }: { row: SlotRowView; enter?: boolean } = $props();
  const run = (action: SlotRowView["actions"][number]) => () => action.run?.();
  const close = () => row.close?.run();
</script>

<div
  data-slot-row
  class={cn(
    "flex h-15 min-w-0 shrink-0 items-center gap-2.5 px-3 md:h-13 md:px-2",
    enter && "animate-step-in motion-reduce:animate-none",
  )}
>
  <span
    aria-hidden="true"
    class={cn(
      "flex size-9 shrink-0 items-center justify-center rounded-lg bg-input",
      row.tone === "failed"
        ? "text-destructive-text"
        : row.tone === "you"
          ? "text-brand-purple-text"
          : "text-muted-foreground",
    )}
    ><Icon
      icon={row.icon}
      size={18}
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
  {#if row.actions.length}<div class="flex shrink-0 items-center gap-1.5">
      {#each row.actions as action (action.key)}<!-- 32 px to see, 44 px to touch. --><Button
          variant="outline"
          data-slot-action={action.key}
          aria-expanded={action.expanded}
          title={action.hint ?? (action.icon ? action.label : undefined)}
          disabled={action.disabled}
          class={cn(
            "after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] motion-reduce:transition-none",
            action.icon &&
              "max-md:size-8 max-md:px-0 max-md:after:-inset-x-1.5",
          )}
          onclick={run(action)}
          >{#if action.icon}<Icon icon={action.icon} size={16} />{/if}<span
            class={action.icon ? "max-md:sr-only" : ""}>{action.label}</span
          ></Button
        >{/each}
    </div>{/if}
  {#if row.close}<button
      type="button"
      data-slot-close
      aria-label={row.close.label}
      title={row.close.label}
      disabled={row.close.disabled}
      class="relative inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground after:absolute after:-inset-2 after:content-[''] hover:bg-secondary-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-60"
      onclick={close}><Icon icon="x" size={14} /></button
    >{/if}
</div>
