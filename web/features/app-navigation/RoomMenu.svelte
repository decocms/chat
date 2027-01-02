<script lang="ts">
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import { createApplicationCopy } from "../application/copy";
  import type { HomeLanguage } from "../home/copy";
  import { dmEntry, type RoomSummary } from "../home/model";
  import { shortAgo } from "../room-sidebar/inbox";
  import type { AppNavigationSession } from "./controller";
  import { createRoomHooks } from "./menus/hooks.svelte";
  import { atPointer } from "./menus/pointer";
  import RoomMenuItems from "./menus/RoomMenuItems.svelte";
  import { say } from "./menus/say";
  import { watchRoomAction } from "./menus/watch.svelte";
  /**
   * A room's menu (like Discord's server menu): a right-click, a long press or
   * Shift+F10 on a room in the rail, the phone's grid and list, or a DM row
   * opens it at the pointer (controller.openMenu). One menu for the whole
   * app; "Editar sala…" opens the dialog with the name, icon and color (Gimenes #6163).
   * A DM gets the items that apply to it: mark as read, copy its link and
   * archive it (not "Você"). A room has the star ("Favoritar sala" or "Tirar dos
   * favoritos"), as the main thread's top bar. "Webhooks" opens the room's main-thread webhooks
   * (the thread menu's HooksDialog, loaded on first use). "Comunicado para a sala" opens "Novo comunicado" with the
   * room's chip.
   */
  let {
    controller,
    lang,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
  } = $props();
  const {
    personal: { state: personal },
    state: nav,
    rooms: { state: mutations },
  } = $derived(controller);
  const t = $derived(createApplicationCopy(lang));
  const anchor = $derived(nav.current.menu);
  const roomOf = (id: string) =>
    personal.current.me?.books.find((room) => room.id === id);
  const label = (room: RoomSummary) => {
    const name = room.dm
      ? (dmEntry(personal.current.me, room.id)?.name ?? "")
      : (room.title ?? "deco.chat");
    return t("Ações de {name}", { name });
  };
  const action = watchRoomAction(() => ({
    issues: mutations.current.issues,
    lang,
  }));
  const hooks = createRoomHooks(() =>
    say(t("Não deu para abrir os webhooks.")),
  );
  const closed = (open: boolean) => {
    if (!open) controller.closeMenu();
  };
  const hooksClosed = (open: boolean) => {
    if (!open) hooks.close();
  };
  const giveFocusBack = (event: Event) => {
    event.preventDefault();
    // A dialog the menu opened (archive, leave, rename) or a new folder's name field takes the focus itself.
    const { archiveId, leaveId, deleteId, renameId, folderName } = nav.current;
    if (archiveId || leaveId || deleteId || renameId || folderName) return;
    controller.returnFocus(null)?.focus({ preventScroll: true });
  };
  const ago = (ts: number) => shortAgo(ts, Date.now(), lang === "en");
</script>

{#key anchor}{@const room = anchor && roomOf(anchor.id)}{#if room}<DropdownMenu
      open
      onOpenChange={closed}
    >
      <DropdownMenuContent
        customAnchor={atPointer(anchor)}
        side="bottom"
        align="start"
        sideOffset={2}
        data-room-menu={room.id}
        aria-label={label(room)}
        class="w-56"
        onCloseAutoFocus={giveFocusBack}
      >
        <RoomMenuItems
          {controller}
          {room}
          {lang}
          onaction={action.start}
          onhooks={hooks.open}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  {/if}{/key}
{#if hooks.room && hooks.Dialog}{#key hooks.room}<hooks.Dialog
      open
      onOpenChange={hooksClosed}
      roomId={hooks.room}
      thread="main"
      {t}
      {ago}
    />{/key}{/if}
