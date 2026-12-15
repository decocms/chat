<script lang="ts">
  import { onDestroy } from "svelte";
  import type { SidebarBridge, SidebarProps } from "../../app/sidebar";
  import FavoriteStar from "../app-navigation/FavoriteStar.svelte";
  import { isSmartInboxId } from "../../../shared/dm";
  import HooksDialog from "../hooks/HooksDialog.svelte";
  import { copyThreadLink } from "./threadActions";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  /**
   * The room's actions, always in the sidebar's top row right after the room's name, in every thread and in the
   * main thread (Gimenes, thread 9111186c, msg 10161): the star (FavoriteStar), "Copiar link da sala" and
   * "Webhooks". The room's menus have the same actions in the same order and icons (ThreadMenu on the room's name,
   * RoomMenu in the rail): the same link (copyThreadLink) and the same dialog (HooksDialog of the main thread).
   */
  let {
    roomId,
    vb,
    appNavigation,
    current = () => true,
  }: {
    roomId: string;
    vb: SidebarBridge;
    appNavigation?: SidebarProps["appNavigation"];
    /** False while the room's view leaves the screen: a late click does nothing. */
    current?: () => boolean;
  } = $props();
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

<div data-room-actions class="flex shrink-0 items-center gap-0.5">
  {#if appNavigation}<FavoriteStar
      controller={appNavigation.controller}
      lang={appNavigation.lang}
      {roomId}
      size="icon-sm"
      iconSize={16}
    />{/if}
  <IconButton
    label={vb.t("Copiar link da sala")}
    tooltipSide="bottom"
    data-main-copy-link
    size="icon-sm"
    class="shrink-0 text-muted-foreground hover:text-sidebar-foreground"
    onclick={() => {
      if (current()) void copyThreadLink(roomId, "main", say, vb.t);
    }}><Icon icon="link-01" size={16} /></IconButton
  >
  {#if !isSmartInboxId(roomId)}<IconButton
      label={vb.t("Webhooks")}
      tooltipSide="bottom"
      data-main-hooks
      size="icon-sm"
      aria-haspopup="dialog"
      aria-expanded={hooksOpen}
      class="shrink-0 text-muted-foreground hover:text-sidebar-foreground"
      onclick={() => {
        if (current()) hooksOpen = true;
      }}><Icon icon="zap" size={16} /></IconButton
    >{/if}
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
