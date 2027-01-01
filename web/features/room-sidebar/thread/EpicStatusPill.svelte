<script lang="ts">
  import type { EpicStatus } from "../../../../shared/room";
  import { buttonVariants } from "../../../lib/studio/button";
  import { cn } from "../../../lib/studio/cn";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { epicStatusLook } from "../model";
  /** The pill that opens the list of statuses. The tooltip's attributes come in `rest`. */
  let {
    status,
    keys,
    t,
    ...rest
  }: {
    status: EpicStatus;
    /** ⌘⇧E as this computer writes it. */
    keys: string;
    t: (text: string) => string;
    [key: string]: unknown;
  } = $props();
  const look = $derived(epicStatusLook(status));
  const GHOST = buttonVariants({ variant: "ghost", size: "default" });
  // RoomBarTitle resolves the top bar's query before its own size container.
  const statusDetail = "[display:var(--epic-status-detail,inline)]";
</script>

<DropdownMenuTrigger
  {...rest}
  data-epic-status={status}
  aria-label={`${t("Status")}: ${t(look.label)}`}
  aria-keyshortcuts={keys.includes("⌘") ? "Meta+Shift+E" : "Control+Shift+E"}
  class={cn(
    GHOST,
    "rounded-full text-xs font-semibold",
    "text-(--epic-status-ink) hover:bg-foreground/8 hover:text-(--epic-status-ink) data-[state=open]:bg-foreground/8",
    "w-[var(--epic-status-width,auto)] px-[var(--epic-status-padding,calc(var(--spacing)*2.5))]!",
    look.ink,
  )}
  ><Icon icon={look.icon} class="size-3.5" /><span class={statusDetail}
    >{t(look.label)}</span
  ><Icon
    icon="chevron-down"
    class={cn("size-3.5 opacity-70", statusDetail)}
  /></DropdownMenuTrigger
>
