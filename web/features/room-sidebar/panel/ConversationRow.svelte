<script lang="ts">
  import type { SidebarBridge } from "../../../app/sidebar";
  import { navRow } from "../../../lib/components/navRow";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import StateBadge from "../../waits/StateBadge.svelte";
  import { mainWaits, rowButton } from "./drawn";
  /** A DM's own row, over its threads: it opens the main one. */
  let {
    current,
    onopen,
    onrename,
    vb,
  }: {
    /** The main thread is open. */
    current: boolean;
    onopen: (id: string) => void;
    onrename: (() => void) | undefined;
    vb: SidebarBridge;
  } = $props();
  const open = (event: MouseEvent) => {
    if ((event.currentTarget as Element).isConnected) onopen("main");
  };
</script>

{#snippet name()}<span class="min-w-0 truncate">{vb.t("Conversa")}</span
  >{/snippet}
<div class="group/room flex shrink-0 items-center gap-1">
  <button
    type="button"
    data-room-title
    aria-current={current ? "page" : undefined}
    class={navRow(rowButton)}
    onclick={open}
  >
    <Icon
      icon="message-circle-01"
      size={16}
      class="shrink-0 text-muted-foreground"
    />{@render name()}
    <StateBadge input={mainWaits(vb)} t={vb.t} />
  </button>
  <IconButton
    label={vb.t("Editar sala")}
    size="icon-xs"
    tooltipSide="bottom"
    class="shrink-0 text-muted-foreground hover:text-sidebar-foreground md:hidden"
    onclick={onrename}><Icon icon="pencil-01" /></IconButton
  >
</div>
