<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import type { SidebarBridge, SidebarProps } from "../../app/sidebar";
  import { readable } from "svelte/store";
  import { isFavorite } from "../home/model";
  import HooksDialog from "../hooks/HooksDialog.svelte";
  import { copyThreadLink } from "./threadActions";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import { studioType } from "../../lib/components/type";
  /**
   * The room's actions, always in the sidebar's top row right after the room's name, in every thread and in the
   * main thread (Gimenes, thread 9111186c, msgs 10161 and 10211): one ⋮ button that opens a menu with "Favoritar
   * sala" (or "Tirar dos favoritos"), "Copiar link da sala" and "Webhooks". The rail's room menu (RoomMenu) has the
   * same items in the same order and icons: the same favorite call, the same link (copyThreadLink) and the same
   * dialog (HooksDialog of the main thread).
   */
  let {
    roomId,
    title,
    vb,
    appNavigation,
    current = () => true,
  }: {
    roomId: string;
    /** The room's name, for the menu's label. */
    title: string;
    vb: SidebarBridge;
    appNavigation?: SidebarProps["appNavigation"];
    /** False while the room's view leaves the screen: a late click does nothing. */
    current?: () => boolean;
  } = $props();
  let active = true;
  onDestroy(() => (active = false));
  let hooksOpen = $state(false);
  // The star's state, as the rail's room menu reads it (no star without the app's navigation, or in a DM).
  const nav = untrack(() => appNavigation?.controller);
  const personal = nav ? nav.personal.state : readable(undefined);
  const starred = nav ? nav.rooms.starred : readable(undefined);
  const room = $derived(
    $personal?.me?.books.find((book) => book.id === roomId),
  );
  const favoriteOn = $derived(!!room && isFavorite(room, $starred));
  let announcement = $state("");
  // The room's notice at the foot of the screen ("Copiado"), as the thread menu says it.
  function say(text: string) {
    if (!active) return;
    if (vb.notice) vb.notice(text);
    else announcement = text;
  }
</script>

<div data-room-actions class="flex shrink-0 items-center">
  <DropdownMenu
    ><DropdownMenuTrigger
      >{#snippet child({ props })}<IconButton
          {...props}
          label={vb.t("Mais opções")}
          tooltipSide="bottom"
          data-room-actions-trigger
          size="icon-sm"
          class="shrink-0 text-muted-foreground hover:text-sidebar-foreground data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-foreground"
          ><Icon icon="dots-vertical" size={16} /></IconButton
        >{/snippet}</DropdownMenuTrigger
    ><DropdownMenuContent
      align="start"
      sideOffset={4}
      data-room-actions-menu={roomId}
      aria-label={vb.t("Ações de {name}", { name: title })}
      class={[studioType, "w-56"].join(" ")}
      onCloseAutoFocus={(event) => {
        // Like ThreadMenu: no focus back on ⋮ after a pointer, so its tooltip does not open over the list.
        event.preventDefault();
      }}
      >{#if nav && room && !room.dm}<DropdownMenuItem
          class="gap-2"
          data-room-actions-favorite={favoriteOn ? "off" : "on"}
          onSelect={() => {
            if (current()) nav.favorite(roomId, !favoriteOn);
          }}
          ><Icon
            icon="star-01"
            fill={favoriteOn ? "currentColor" : "none"}
          />{vb.t(
            favoriteOn ? "Tirar dos favoritos" : "Favoritar sala",
          )}</DropdownMenuItem
        >{/if}<DropdownMenuItem
        class="gap-2"
        data-main-copy-link
        onSelect={() => {
          if (current()) void copyThreadLink(roomId, "main", say, vb.t);
        }}
        ><Icon icon="link-01" />{vb.t("Copiar link da sala")}</DropdownMenuItem
      ><DropdownMenuItem
        class="gap-2"
        data-main-hooks
        onSelect={() => {
          if (current()) hooksOpen = true;
        }}><Icon icon="zap" />{vb.t("Webhooks")}</DropdownMenuItem
      ></DropdownMenuContent
    ></DropdownMenu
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
