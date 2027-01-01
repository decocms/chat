<script lang="ts" module>
  import type { IconName } from "../../../lib/studio/icons";
  /** One line of the share popover: what it does, and what that means. */
  export type ShareRowText = { icon: IconName; label: string; hint: string };
</script>

<script lang="ts" generics="Row extends ShareRowText">
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  /** A full-width button of the popover. Its caller says what it is: a copy, or one choice of a radio group. */
  let {
    row,
    mark,
    onpick,
    class: className,
    ...rest
  }: Omit<HTMLButtonAttributes, "class" | "style" | "onclick"> & {
    row: Row;
    /** The icon at its end: copy, or the check of the current choice. */
    mark?: IconName | false;
    onpick: (row: Row) => void;
    class?: string;
  } = $props();
  const pick = () => onpick(row);
</script>

{#snippet words()}<Icon icon={row.icon} size={16} /><span class="grid flex-1"
    ><span class="font-medium">{row.label}</span><span
      class="text-xs text-muted-foreground">{row.hint}</span
    ></span
  >{#if mark}<Icon icon={mark} size={16} />{/if}{/snippet}

<button
  {...rest}
  type="button"
  onclick={pick}
  class={cn(
    "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-accent",
    className,
  )}>{@render words()}</button
>
