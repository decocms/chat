<script lang="ts">
  import { onDestroy } from "svelte";
  import type { SidebarBridge, SidebarProps } from "../../app/sidebar";
  import FavoriteStar from "../app-navigation/FavoriteStar.svelte";
  import HooksDialog from "../hooks/HooksDialog.svelte";
  import { copyThreadLink } from "./threadActions";
  import { studioType } from "../../lib/components/type";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  /**
   * The room's actions, always in the sidebar's top row right after the room's name, in every thread and in the
   * main thread (Gimenes, thread 9111186c, msg 10161): the star (FavoriteStar), the link button and "Webhooks".
   * The link button ("Compartilhar sala", Valls) opens a small menu: "Copiar link" (the room's link; the item shows
   * ✓ "Copiado" for 1.5 s and the menu stays open) and "Editar sala" (the same dialog as "Editar sala…" in the
   * rail's RoomMenu). The rail's RoomMenu has the same star, link and webhooks in the same order and icons: the
   * same link (copyThreadLink) and the same dialog (HooksDialog of the main thread).
   */
  let {
    roomId,
    vb,
    appNavigation,
    onedit,
    current = () => true,
  }: {
    roomId: string;
    vb: SidebarBridge;
    appNavigation?: SidebarProps["appNavigation"];
    /** Opens the room's edit dialog (icon, color, name): the rail menu's "Editar sala…". */
    onedit: () => void;
    /** False while the room's view leaves the screen: a late click does nothing. */
    current?: () => boolean;
  } = $props();
  let active = true;
  let copied = $state(false),
    copiedTimer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => {
    active = false;
    clearTimeout(copiedTimer);
  });
  async function copyLink() {
    if (!current()) return;
    if (!(await copyThreadLink(roomId, "main", say, vb.t)) || !active) return;
    copied = true;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (copied = false), 1500);
  }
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
  <DropdownMenu
    ><DropdownMenuTrigger
      >{#snippet child({ props })}<IconButton
          {...props}
          label={vb.t("Compartilhar sala")}
          tooltipSide="bottom"
          data-room-share
          size="icon-sm"
          class="shrink-0 text-muted-foreground hover:text-sidebar-foreground data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-foreground"
          ><Icon icon="link-01" size={16} /></IconButton
        >{/snippet}</DropdownMenuTrigger
    ><DropdownMenuContent
      align="end"
      sideOffset={6}
      data-room-share-menu
      class={[studioType, "w-48"].join(" ")}
      onCloseAutoFocus={(event) => event.preventDefault()}
      ><DropdownMenuItem
        class="gap-2"
        data-room-share-copy={copied ? "done" : ""}
        onSelect={(event) => {
          // Stays open, so the ✓ shows where the click was.
          event.preventDefault();
          void copyLink();
        }}
        >{#if copied}<Icon icon="check" class="text-foreground" />{vb.t(
            "Copiado",
          )}{:else}<Icon icon="link-01" />{vb.t(
            "Copiar link",
          )}{/if}</DropdownMenuItem
      ><DropdownMenuItem
        class="gap-2"
        data-room-share-edit
        onSelect={() => {
          if (current()) onedit();
        }}><Icon icon="pencil-01" />{vb.t("Editar sala")}</DropdownMenuItem
      ></DropdownMenuContent
    ></DropdownMenu
  >
  <IconButton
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
