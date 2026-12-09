<script lang="ts">
  import { onDestroy } from "svelte";
  import type { SidebarBridge, SidebarProps } from "../../app/sidebar";
  import FavoriteStar from "../app-navigation/FavoriteStar.svelte";
  import HooksDialog from "../hooks/HooksDialog.svelte";
  import { copyThreadLink } from "../room-sidebar/threadActions";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  /**
   * The room's actions in the desktop top bar, in place of the main thread's name (Gimenes, thread 9111186c):
   * the star (FavoriteStar), "Copiar link da sala" and "Webhooks". They are the actions of the room's menus
   * (ThreadMenu on the room's name, RoomMenu in the rail), which keep them too: the same link (copyThreadLink)
   * and the same dialog (HooksDialog of the main thread). With a thread open, the sidebar's top row draws them
   * after the room's name instead (`compact`, Gimenes msg 10096): one place at a time, never both.
   */
  let {
    roomId,
    vb,
    appNavigation,
    current = () => true,
    compact = false,
  }: {
    roomId: string;
    vb: SidebarBridge;
    appNavigation?: SidebarProps["appNavigation"];
    /** False while the room's view leaves the screen: a late click does nothing. */
    current?: () => boolean;
    /** The sidebar's top row: smaller buttons, beside the room's name. */
    compact?: boolean;
  } = $props();
  const size = $derived(compact ? "icon-sm" : "icon"),
    iconSize = $derived(compact ? 16 : 18),
    hover = $derived(
      compact ? "hover:text-sidebar-foreground" : "hover:text-foreground",
    );
  let active = true;
  onDestroy(() => (active = false));
  let hooksOpen = $state(false);
  let announcement = $state("");
  // The room's notice at the foot of the screen ("Copiado"), as the thread menu says it.
  function say(text: string) {
    if (!active) return;
    if (vb.notice) vb.notice(text);
    else announcement = text;
  }
</script>

<div
  data-main-actions={compact ? "sidebar" : "bar"}
  class="flex shrink-0 items-center gap-0.5"
>
  {#if appNavigation}<FavoriteStar
      controller={appNavigation.controller}
      lang={appNavigation.lang}
      {roomId}
      {size}
      {iconSize}
    />{/if}
  <IconButton
    label={vb.t("Copiar link da sala")}
    tooltipSide="bottom"
    data-main-copy-link
    {size}
    class={["shrink-0 text-muted-foreground", hover].join(" ")}
    onclick={() => {
      if (current()) void copyThreadLink(roomId, "main", say, vb.t);
    }}><Icon icon="link-01" size={iconSize} /></IconButton
  >
  <IconButton
    label={vb.t("Webhooks")}
    tooltipSide="bottom"
    data-main-hooks
    {size}
    aria-haspopup="dialog"
    aria-expanded={hooksOpen}
    class={["shrink-0 text-muted-foreground", hover].join(" ")}
    onclick={() => {
      if (current()) hooksOpen = true;
    }}><Icon icon="zap" size={iconSize} /></IconButton
  >
</div>
{#if hooksOpen}<HooksDialog
    open
    onOpenChange={(open) => {
      if (!open) hooksOpen = false;
    }}
    {roomId}
    thread="main"
    t={vb.t}
    ago={vb.ago}
  />{/if}
<p role="status" aria-live="polite" class="sr-only">{announcement}</p>
