<script lang="ts">
  import { get } from "svelte/store";
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { onDestroy } from "svelte";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuLabel from "../../lib/studio/DropdownMenuLabel.svelte";
  import DropdownMenuSeparator from "../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuSub from "../../lib/studio/DropdownMenuSub.svelte";
  import DropdownMenuSubContent from "../../lib/studio/DropdownMenuSubContent.svelte";
  import DropdownMenuSubTrigger from "../../lib/studio/DropdownMenuSubTrigger.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import { createApplicationCopy } from "../application/copy";
  import {
    copyThreadLink,
    type NoticeAction,
  } from "../room-sidebar/threadActions";
  import { snackbar } from "../snackbar/store";
  import { openBroadcastComposer } from "../broadcasts/composer";
  import { closedRoom } from "../../../shared/dm";
  import { homeIssue, type HomeLanguage } from "../home/copy";
  import { dmEntry, isFavorite } from "../home/model";
  import { roomUnread } from "../../../shared/state/select";
  import { knownTint, tintText } from "./tints";
  import { folderLabel, railEntries } from "./railFolders";
  import { shortAgo } from "../room-sidebar/inbox";
  import type { AppNavigationSession } from "./controller";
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
  const personal = $derived(controller.personal.state),
    facts = $derived(controller.personal.facts),
    nav = $derived(controller.state),
    mutations = $derived(controller.rooms.state);
  const t = $derived(createApplicationCopy(lang));
  // Phones show no star (docs/design.md, Favoritos).
  const phone = new MediaQuery(MOBILE_QUERY);
  const anchor = $derived($nav.menu);
  const room = $derived(
    anchor
      ? personal.current.me?.books.find((room) => room.id === anchor.id)
      : null,
  );
  // "Mover para pasta ›": your folders in rail order, each with the one name the rail shows and its rooms.
  const folders = $derived(
    railEntries(
      personal.current.me?.books ?? [],
      personal.current.me?.folders ?? [],
    ).flatMap((entry) =>
      entry.kind === "folder"
        ? [
            {
              id: entry.folder.id,
              tint: knownTint(entry.folder.tint),
              name: folderLabel(entry.folder, entry.rooms),
              rooms: entry.rooms.length,
            },
          ]
        : [],
    ),
  );
  const moving = $derived(!!$mutations.pending.rail);
  const dm = $derived(
    room?.dm ? dmEntry(personal.current.me, room.id) : undefined,
  );
  // "Você" (you and your Claude) is always on top of the list: it has nothing to archive.
  const self = $derived(!!dm?.self);
  const title = $derived(
    room ? (room.dm ? (dm?.name ?? "") : (room.title ?? "deco.chat")) : "",
  );
  // The menu opens at the pointer: a zero-size box there is its anchor.
  const point = $derived(
    anchor
      ? {
          getBoundingClientRect: (): DOMRect => {
            const { x, y } = anchor,
              box = { x, y, width: 0, height: 0 };
            return {
              ...box,
              top: y,
              left: x,
              right: x,
              bottom: y,
              toJSON: () => box,
            };
          },
        }
      : null,
  );
  // What an item did, in the app's one snackbar (ds-aviso v4: one at a time): "Copiado", or the action that did not
  // go (the menu has closed, so it has no place on screen).
  let watching = $state<string | null>(null);
  function say(text: string, action?: NoticeAction) {
    snackbar.notice(text, action ? 8_000 : 2_500, action);
  }
  $effect(() => {
    const key = watching,
      issue = key ? $mutations.issues[key] : undefined;
    if (!key || !issue) return;
    watching = null;
    snackbar.notice(
      homeIssue(
        lang,
        issue,
        key.startsWith("read:")
          ? "Não deu para marcar como lida."
          : key.startsWith("thread-read:")
            ? "Não deu para marcar como não lida."
            : "Não deu para mover a sala.",
      ),
      8_000,
    );
  });
  // The room whose main-thread Webhooks dialog is open. The dialog is loaded on first use: the rail stays light.
  let hooksFor = $state<string | null>(null);
  let HooksDialog = $state<
    typeof import("../hooks/HooksDialog.svelte").default | null
  >(null);
  async function openHooks(id: string) {
    hooksFor = id;
    if (HooksDialog) return;
    try {
      HooksDialog = (await import("../hooks/HooksDialog.svelte")).default;
    } catch {
      if (hooksFor === id) hooksFor = null;
      say(t("Não deu para abrir os webhooks."));
    }
  }
  const ago = (ts: number) => shortAgo(ts, Date.now(), lang === "en");
  const itemClass = "gap-2";
  // Archive, Leave and Delete: a solid red row under the pointer or the keyboard.
  const destructiveFocus =
    "data-[variant=destructive]:focus:bg-destructive data-[variant=destructive]:focus:text-destructive-foreground dark:data-[variant=destructive]:focus:bg-destructive data-[variant=destructive]:focus:*:[svg]:!text-destructive-foreground";
</script>

{#key anchor}{#if room && point}{@const id = room.id}
    {@const inFolder = room.dm ? null : controller.folderOf(id)}
    <DropdownMenu
      open
      onOpenChange={(open) => {
        if (!open) controller.closeMenu();
      }}
    >
      <DropdownMenuContent
        customAnchor={point}
        side="bottom"
        align="start"
        sideOffset={2}
        data-room-menu={id}
        aria-label={t("Ações de {name}", { name: title })}
        class="w-56"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // A dialog the menu opened (archive, leave, rename) or a new folder's name field takes the focus itself.
          const s = get(controller.state);
          if (
            s.archiveId ||
            s.leaveId ||
            s.deleteId ||
            s.renameId ||
            s.folderName
          )
            return;
          controller.returnFocus(null)?.focus({ preventScroll: true });
        }}
      >
        <!-- One read item, never a disabled one (Pamela, deco.chat thread 04b8d09e msg 6266): read, it marks the
             room's own conversation unread for you until you open it. -->
        {#if roomUnread(facts.current, id)}<DropdownMenuItem
            class={itemClass}
            data-room-menu-read="read"
            onSelect={() => {
              watching = `read:${id}`;
              controller.markRead(id);
            }}
            ><Icon icon="check-circle" />{t(
              "Marcar como lida",
            )}</DropdownMenuItem
          >{:else}<DropdownMenuItem
            class={itemClass}
            data-room-menu-read="unread"
            onSelect={() => {
              watching = `thread-read:${id}/main`;
              controller.markUnread(id);
            }}
            ><Icon icon="mail-01" />{t(
              "Marcar como não lida",
            )}</DropdownMenuItem
          >{/if}
        {#if !room.dm}<DropdownMenuSeparator />
          {#if controller.callbacks.rename}<DropdownMenuItem
              class={itemClass}
              data-room-menu-edit
              onSelect={() => controller.askRename(id)}
              ><Icon icon="pencil-01" />{t("Editar sala…")}</DropdownMenuItem
            >{/if}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger class={itemClass} data-room-menu-folders
              ><Icon icon="folder" />{t(
                "Mover para pasta",
              )}</DropdownMenuSubTrigger
            >
            <!-- A phone has no room beside the menu: the submenu opens under its row. --><DropdownMenuSubContent
              class="w-56"
              side={phone.current ? "bottom" : "right"}
              align={phone.current ? "end" : "start"}
              data-room-menu-move
            >
              <DropdownMenuLabel
                class="text-xs font-normal text-muted-foreground"
                data-room-menu-no-folders={folders.length ? undefined : ""}
                >{folders.length
                  ? t("Pastas")
                  : t("Você ainda não tem pastas")}</DropdownMenuLabel
              >
              {#each folders as folder (folder.id)}{@const here =
                  folder.id === inFolder}<DropdownMenuItem
                  class={itemClass}
                  disabled={moving || here}
                  data-room-menu-folder={folder.id}
                  data-current={here || undefined}
                  onSelect={() => {
                    watching = "rail";
                    controller.moveToFolder(id, folder.id);
                  }}
                  ><Icon icon="folder" class={tintText(folder.tint)} /><span
                    class="min-w-0 flex-1 truncate"
                    >{folder.name ?? t("Pasta")}</span
                  >{#if here}<Icon icon="check" />{:else}<span
                      class="text-xs text-muted-foreground tabular-nums"
                      aria-label={t(
                        folder.rooms === 1 ? "{n} sala" : "{n} salas",
                        { n: folder.rooms },
                      )}>{folder.rooms}</span
                    >{/if}</DropdownMenuItem
                >{/each}
              {#if folders.length}<DropdownMenuSeparator />{/if}
              <DropdownMenuItem
                class={itemClass}
                disabled={moving}
                data-room-menu-new-folder
                onSelect={() => {
                  watching = "rail";
                  controller.newFolder(id);
                }}
                ><Icon icon="folder-plus" />{t("Nova pasta…")}</DropdownMenuItem
              >
              {#if inFolder}<DropdownMenuItem
                  class={itemClass}
                  disabled={moving}
                  data-room-menu-take-out
                  onSelect={() => {
                    watching = "rail";
                    controller.takeOut(id);
                  }}
                  ><Icon icon="log-out-01" />{t(
                    "Remover da pasta",
                  )}</DropdownMenuItem
                >{/if}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger class={itemClass} data-room-menu-reorder
              ><Icon icon="switch-vertical-01" />{t(
                "Reordenar",
              )}</DropdownMenuSubTrigger
            >
            <DropdownMenuSubContent
              class="w-44"
              side={phone.current ? "bottom" : "right"}
              align={phone.current ? "end" : "start"}
            >
              <DropdownMenuItem
                class={itemClass}
                disabled={!controller.canMove(id, -1) || moving}
                onSelect={() => {
                  watching = "rail";
                  controller.move(id, -1);
                }}><Icon icon="arrow-up" />{t("Para cima")}</DropdownMenuItem
              >
              <DropdownMenuItem
                class={itemClass}
                disabled={!controller.canMove(id, 1) || moving}
                onSelect={() => {
                  watching = "rail";
                  controller.move(id, 1);
                }}><Icon icon="arrow-down" />{t("Para baixo")}</DropdownMenuItem
              >
            </DropdownMenuSubContent>
          </DropdownMenuSub>{/if}
        <DropdownMenuSeparator />
        {#if !room.dm && !phone.current}{@const on =
            isFavorite(
              room,
            )}<!-- The star of the main thread's top bar, from any thread (FavoriteStar). --><DropdownMenuItem
            class={itemClass}
            data-room-menu-favorite={on ? "off" : "on"}
            onSelect={() => controller.favorite(id, !on)}
            ><Icon icon="star-01" fill={on ? "currentColor" : "none"} />{t(
              on ? "Tirar dos favoritos" : "Favoritar sala",
            )}</DropdownMenuItem
          >{/if}
        <DropdownMenuItem
          class={itemClass}
          onSelect={() => void copyThreadLink(id, "main", say, t)}
          ><Icon icon="link-01" />{t(
            room.dm ? "Copiar link da conversa" : "Copiar link da sala",
          )}</DropdownMenuItem
        >
        {#if !room.dm}<DropdownMenuItem
            class={itemClass}
            data-room-menu-hooks
            onSelect={() => void openHooks(id)}
            ><Icon icon="zap" />{t("Webhooks")}</DropdownMenuItem
          >{/if}
        {#if !room.dm && !closedRoom(id)}<!-- "Novo comunicado" with this room's members (shared/broadcast.ts): each one gets it in their DM with you. --><DropdownMenuItem
            class={itemClass}
            data-room-menu-broadcast
            onSelect={() =>
              openBroadcastComposer({ id, title: room.title?.trim() || id })}
            ><Icon icon="bell-01" />{t(
              "Comunicado para a sala",
            )}</DropdownMenuItem
          >{/if}
        {#if !room.dm}<DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            class={cn(itemClass, destructiveFocus)}
            data-room-menu-archive
            onSelect={() => controller.askArchive(id)}
            ><Icon icon="archive" />{t("Arquivar")}</DropdownMenuItem
          >{:else if !self}<DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            class={cn(itemClass, destructiveFocus)}
            data-room-menu-archive-dm
            onSelect={() => controller.askArchive(id)}
            ><Icon icon="archive" />{t("Arquivar conversa")}</DropdownMenuItem
          >{/if}{#if !room.dm && room.owner && room.owner !== personal.current.me?.email}<DropdownMenuItem
            variant="destructive"
            class={cn(itemClass, destructiveFocus)}
            data-room-menu-leave
            onSelect={() => controller.askLeave(id)}
            ><Icon icon="log-out-01" />{t("Sair da sala")}</DropdownMenuItem
          >{/if}{#if !room.dm && !room.group && room.owner && room.owner === personal.current.me?.email}<!-- Its owner deletes the room for everyone (DELETE /api/books/:id). A DM or a group is only archived. --><DropdownMenuItem
            variant="destructive"
            class={cn(itemClass, destructiveFocus)}
            data-room-menu-delete
            onSelect={() => controller.askDelete(id)}
            ><Icon icon="trash-01" />{t("Apagar sala")}</DropdownMenuItem
          >{/if}
      </DropdownMenuContent>
    </DropdownMenu>
  {/if}{/key}
{#if hooksFor && HooksDialog}{#key hooksFor}<HooksDialog
      open
      onOpenChange={(open) => {
        if (!open) hooksFor = null;
      }}
      roomId={hooksFor}
      thread="main"
      {t}
      {ago}
    />{/key}{/if}
