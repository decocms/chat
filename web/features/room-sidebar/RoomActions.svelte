<script lang="ts">
  import type { SidebarBridge, SidebarProps } from "../../app/sidebar";
  import FavoriteStar from "../app-navigation/FavoriteStar.svelte";
  import { isSmartInboxId } from "../../../shared/dm";
  import HooksDialog from "../hooks/HooksDialog.svelte";
  import { copyThreadLink } from "./threadActions";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  /**
   * The room's actions in the central bar, in every thread and in the main thread: the star (FavoriteStar), the link
   * ("Copiar link da sala" in the main thread, "Copiar link da thread" in a thread: Gimenes msg 3140) and "Webhooks". The room's menus have the same actions in the same order and icons (ThreadMenu on the room's name,
   * RoomMenu in the rail): the same link (copyThreadLink) and the same dialog (HooksDialog of the main thread).
   */
  let {
    roomId,
    thread = "main",
    vb,
    appNavigation,
    current = () => true,
  }: {
    roomId: string;
    /** The open thread: its link is the thread's (the same as ThreadMenu's "Copiar link da thread"). */
    thread?: string;
    vb: SidebarBridge;
    appNavigation?: SidebarProps["appNavigation"];
    /** False while the room's view leaves the screen: a late click does nothing. */
    current?: () => boolean;
  } = $props();
  let active = true;
  $effect(() => () => {
    active = false;
  });
  let hooksOpen = $state(false);
  const inThread = () => thread !== "main";
  let announcement = $state("");
  // The room's notice at the foot of the screen ("Copiado"), as the thread menu says it.
  function say(text: string) {
    if (!active) return;
    if (vb.notice) vb.notice(text);
    else announcement = text;
  }
  function copyLink() {
    if (current()) void copyThreadLink(roomId, thread, say, vb.t);
  }
  function openHooks() {
    if (current()) hooksOpen = true;
  }
  function hooksChange(open: boolean) {
    if (!open) hooksOpen = false;
  }
</script>

<div data-room-actions class="flex shrink-0 items-center gap-1">
  {#if appNavigation}<FavoriteStar
      controller={appNavigation.controller}
      lang={appNavigation.lang}
      {roomId}
      size="icon"
      iconSize={16}
    />{/if}
  <IconButton
    label={vb.t(inThread() ? "Copiar link da thread" : "Copiar link da sala")}
    tooltipSide="bottom"
    data-main-copy-link={inThread() ? undefined : ""}
    data-thread-copy-link={inThread() ? "" : undefined}
    size="icon"
    class="shrink-0 text-muted-foreground hover:text-foreground"
    onclick={copyLink}><Icon icon="link-01" size={16} /></IconButton
  >
  {#if !isSmartInboxId(roomId)}<IconButton
      label={vb.t("Webhooks")}
      tooltipSide="bottom"
      data-main-hooks
      size="icon"
      aria-haspopup="dialog"
      aria-expanded={hooksOpen}
      class="shrink-0 text-muted-foreground hover:text-foreground"
      onclick={openHooks}><Icon icon="zap" size={16} /></IconButton
    >{/if}
</div>
{#if hooksOpen}<HooksDialog
    open
    onOpenChange={hooksChange}
    {roomId}
    thread="main"
    t={vb.t}
    ago={vb.ago}
  />{/if}
<p role="status" aria-live="polite" class="sr-only">{announcement}</p>
