<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { IconName } from "../../../lib/studio/icons";
  /** One thing that you do to the thread or the room. */
  let {
    id,
    label,
    icon,
    count,
    danger = false,
    onclick,
  }: {
    id: string;
    label: string;
    icon: IconName;
    /** At the end of the row. */
    count?: number;
    danger?: boolean;
    onclick(): void;
  } = $props();
</script>

<Button
  variant="ghost"
  data-phone-map-action={id}
  class={cn(
    "h-12 w-full justify-start gap-3 rounded-lg px-3 text-base font-normal",
    danger && "text-destructive-text hover:text-destructive-text",
  )}
  {onclick}
  ><Icon {icon} size={20} class="size-5" /><span class="min-w-0 truncate"
    >{label}</span
  >{#if count}<span class="ml-auto text-sm text-muted-foreground tabular-nums"
      >{count}</span
    >{/if}</Button
>
