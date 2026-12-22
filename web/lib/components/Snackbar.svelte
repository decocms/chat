<script lang="ts">
  import Button from "../studio/Button.svelte";
  import IconButton from "../studio/IconButton.svelte";
  import Icon from "../studio/Icon.svelte";
  import type { IconName } from "../studio/icons";
  import { cn } from "../studio/utils";
  /**
   * The app's one snackbar (ds-aviso v4, deco.chat thread eaf90a50): a dark line at the foot of the screen, 40 px
   * high (up to two lines on a phone), as wide as its text up to 420 px, radius 14, with a 16 px icon, one short
   * sentence, at most one button (`Button` `sm` `secondary`: "Tentar de novo", "Desfazer") and a 16 px ✕. The call's toasts and the room's warnings (features/snackbar/) both draw it, and the desktop app copies
   * it. `class` places it (fixed, bottom, centered).
   */
  let {
    text,
    icon = "info-circle",
    iconClass = "",
    alert = false,
    actionLabel,
    onaction,
    closeLabel,
    onclose,
    class: className = "",
    ...rest
  }: {
    text: string;
    icon?: IconName;
    iconClass?: string;
    /** An error the person must hear now (role alert); else a status. */
    alert?: boolean;
    /** The one button; without `onaction` there is none. */
    actionLabel?: string;
    onaction?: () => void;
    closeLabel: string;
    onclose: () => void;
    class?: string;
    [key: `data-${string}`]: unknown;
  } = $props();
</script>

<div
  {...rest}
  role={alert ? "alert" : "status"}
  class={cn(
    "flex min-h-10 w-max max-w-[min(420px,calc(100vw-2rem))] items-center gap-2.5 rounded-xl bg-foreground py-1.5 pr-1.5 pl-3.5 font-sans text-sm font-medium text-background shadow-lg md:h-10",
    className,
  )}
>
  <Icon {icon} size={16} class={cn("shrink-0", iconClass)} />
  <p class="m-0 min-w-0 flex-1 line-clamp-2 md:truncate">{text}</p>
  {#if onaction && actionLabel}<Button
      size="sm"
      variant="secondary"
      data-snackbar-action
      class="shrink-0 rounded-full"
      onclick={() => onaction?.()}>{actionLabel}</Button
    >{/if}
  <IconButton
    label={closeLabel}
    data-snackbar-close
    class="size-7 shrink-0 rounded-full text-background hover:bg-background/15 hover:text-background"
    onclick={() => onclose()}><Icon icon="x" size={16} /></IconButton
  >
</div>
