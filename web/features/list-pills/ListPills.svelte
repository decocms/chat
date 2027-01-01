<script lang="ts" generics="Id extends string">
  import FilterChip from "../../lib/components/FilterChip.svelte";
  import { cn } from "../../lib/studio/cn";
  /**
   * The row of pills under a list's top bar (version B; Gimenes, deco.chat df22340d msgs 4726, 4745): the Inbox's
   * Pra você, DMs, Não lidas, Esperando você and Abertas, a room's Pra você, Todas and Não lidas. Each pill is
   * the room sidebar's filter pill (FilterChip, the chosen one filled), as wide as its label and its number, never
   * squeezed: the row scrolls sideways when it does not fit, with no scrollbar. One pill is chosen (a tablist). On a
   * phone the row is 44px high (4px above and under a 36px pill), so the pill's 44px hit area is not clipped.
   */
  let {
    pills,
    active,
    onpick,
    label,
    class: className,
    still = false,
  }: {
    /** A picture of the row: its chosen pill is the first one, already in view. */
    still?: boolean;
    pills: readonly {
      id: Id;
      label: string;
      tooltip: string;
      /** A number after the label (Não lidas, Esperando você); none or 0: no number. */
      count?: number;
    }[];
    active: Id;
    onpick: (id: Id) => void;
    /** The row's name for a screen reader. */
    label: string;
    class?: string;
  } = $props();
  let row = $state.raw<HTMLElement | null>(null);
  // The chosen pill scrolls into view when it changes (a pill picked by a stored choice, past the row's edge).
  $effect(() => {
    if (still) return;
    const chosen = row?.querySelector<HTMLElement>(
      `[data-list-pill="${active}"]`,
    );
    chosen?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  });
  const pickOther = (id: Id) => () => {
    if (id !== active) onpick(id);
  };
</script>

<div
  bind:this={row}
  role="tablist"
  aria-label={label}
  data-list-pills
  class={cn(
    "flex min-w-0 shrink-0 gap-1 overflow-x-auto max-md:gap-2 max-md:py-1 overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    className,
  )}
>
  {#each pills as pill (pill.id)}<FilterChip
      active={active === pill.id}
      tooltip={pill.tooltip}
      data-list-pill={pill.id}
      onclick={pickOther(pill.id)}
      >{pill.label}{#if pill.count}<span
          data-list-pill-count
          class={cn(
            "ml-1 tabular-nums",
            active === pill.id ? "opacity-80" : "text-muted-foreground",
          )}>{pill.count}</span
        >{/if}</FilterChip
    >{/each}
</div>
