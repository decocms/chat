<script lang="ts">
  import { get } from "svelte/store";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuSeparator from "../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuShortcut from "../../lib/studio/DropdownMenuShortcut.svelte";
  import DropdownMenuSub from "../../lib/studio/DropdownMenuSub.svelte";
  import DropdownMenuSubContent from "../../lib/studio/DropdownMenuSubContent.svelte";
  import DropdownMenuSubTrigger from "../../lib/studio/DropdownMenuSubTrigger.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import { TINTS } from "../../../shared/schemas";
  import { createApplicationCopy } from "../application/copy";
  import type { HomeLanguage } from "../home/copy";
  import { orderedRooms, unread } from "../home/model";
  import type { AppNavigationSession } from "./controller";
  import { folderLabel } from "./railFolders";
  import { knownTint, tintDot, tintName } from "./tints";
  /**
   * A folder's menu on the rail (like Discord's): a right-click, a long press
   * or Shift+F10 on the folder opens it at the pointer. "Renomear pasta" (F2)
   * opens its name field on the rail; "Cor da pasta ›" sets its color at once;
   * then mark its rooms as read, "Reordenar ›", close every folder, and
   * "Excluir pasta": its rooms go back to the rail in its place, with
   * "Desfazer" in the notice for 5 s (Pamela, approved mock "pastas").
   */
  let {
    controller,
    lang,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
  } = $props();
  const personal = $derived(controller.personal.state),
    nav = $derived(controller.state),
    mutations = $derived(controller.rooms.state),
    openFolders = $derived(controller.openFolders);
  const t = $derived(createApplicationCopy(lang));
  const anchor = $derived($nav.folderMenu);
  const folder = $derived(
    anchor
      ? $personal.me?.folders?.find((folder) => folder.id === anchor.id)
      : null,
  );
  const rooms = $derived(
    folder
      ? orderedRooms(
          ($personal.me?.books ?? []).filter(
            (room) => room.rail_folder === folder.id,
          ),
        )
      : [],
  );
  const name = $derived(
    folder ? (folderLabel(folder, rooms) ?? t("Pasta")) : "",
  );
  const gone = $derived($nav.folderGone);
  const news = $derived(
    rooms.some(
      (room) =>
        unread(room, $personal.seen[room.id] ?? 0) ||
        $personal.me?.waits.some((wait) => wait.book_id === room.id),
    ),
  );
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
  $effect(() => {
    if ($nav.folderMenu && !folder) controller.closeFolderMenu();
  });
  const itemClass = "gap-2";
  // Excluir: a solid red row under the pointer or the keyboard, as the room menu's.
  const destructiveFocus =
    "data-[variant=destructive]:focus:bg-destructive data-[variant=destructive]:focus:text-destructive-foreground dark:data-[variant=destructive]:focus:bg-destructive data-[variant=destructive]:focus:*:[svg]:!text-destructive-foreground";
</script>

{#key anchor}{#if folder && point}{@const id = folder.id}
    <DropdownMenu
      open
      onOpenChange={(open) => {
        if (!open) controller.closeFolderMenu();
      }}
    >
      <DropdownMenuContent
        customAnchor={point}
        side="bottom"
        align="start"
        sideOffset={2}
        data-folder-menu={id}
        aria-label={t("Ações de {name}", { name })}
        class="w-56"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // The name field takes the focus itself.
          if (get(controller.state).folderName) return;
          controller.returnFocus(null)?.focus({ preventScroll: true });
        }}
      >
        <DropdownMenuItem
          class={itemClass}
          data-folder-menu-rename
          onSelect={() => controller.renameFolder(id)}
          ><Icon icon="pencil-01" />{t("Renomear pasta")}<DropdownMenuShortcut
            >F2</DropdownMenuShortcut
          ></DropdownMenuItem
        >
        <DropdownMenuSub>
          <DropdownMenuSubTrigger class={itemClass} data-folder-menu-color
            ><Icon icon="palette" />{t("Cor da pasta")}</DropdownMenuSubTrigger
          >
          <DropdownMenuSubContent class="w-44" data-folder-menu-colors>
            {#each [null, ...TINTS] as tint (tint ?? "none")}{@const on =
                knownTint(folder.tint) === tint}<DropdownMenuItem
                class={itemClass}
                data-folder-tint={tint ?? "none"}
                data-current={on || undefined}
                onSelect={() => controller.colorFolder(id, tint)}
                ><span
                  class={cn("size-3.5 shrink-0 rounded-full", tintDot(tint))}
                ></span><span class="flex-1">{t(tintName(tint))}</span
                >{#if on}<Icon icon="check" />{/if}</DropdownMenuItem
              >{/each}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem
          class={itemClass}
          disabled={!news}
          onSelect={() => controller.markFolderRead(id)}
          ><Icon icon="check-circle" />{t(
            "Marcar pasta como lida",
          )}</DropdownMenuItem
        >
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger class={itemClass}
            ><Icon icon="switch-vertical-01" />{t(
              "Reordenar",
            )}</DropdownMenuSubTrigger
          >
          <DropdownMenuSubContent class="w-44">
            <DropdownMenuItem
              class={itemClass}
              disabled={!controller.canMove(id, -1) ||
                !!$mutations.pending.rail}
              onSelect={() => controller.move(id, -1)}
              ><Icon icon="arrow-up" />{t("Para cima")}</DropdownMenuItem
            >
            <DropdownMenuItem
              class={itemClass}
              disabled={!controller.canMove(id, 1) || !!$mutations.pending.rail}
              onSelect={() => controller.move(id, 1)}
              ><Icon icon="arrow-down" />{t("Para baixo")}</DropdownMenuItem
            >
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem
          class={itemClass}
          disabled={$openFolders.size === 0}
          data-folder-menu-close-all
          onSelect={() => controller.closeFolders()}
          ><Icon icon="minimize-01" />{t(
            "Fechar todas as pastas",
          )}</DropdownMenuItem
        >
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          class={cn(itemClass, destructiveFocus)}
          data-folder-menu-delete
          onSelect={() => controller.deleteFolder(id)}
          ><Icon icon="trash-01" />{t("Excluir pasta")}</DropdownMenuItem
        >
      </DropdownMenuContent>
    </DropdownMenu>
  {/if}{/key}
{#if gone}<div
    role="status"
    data-folder-gone={gone.id}
    class="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-xl bg-foreground py-1.5 pr-1.5 pl-3.5 font-sans text-sm text-background shadow-lg"
  >
    <Icon icon="folder" class="size-4 shrink-0" />
    <span class="min-w-0 truncate"
      ><strong class="font-semibold">{gone.name ?? t("Pasta")}</strong>
      {gone.rooms === 1
        ? t("excluída · 1 sala voltou pro rail")
        : t("excluída · {n} salas voltaram pro rail", { n: gone.rooms })}</span
    >
    <Button
      variant="ghost"
      size="sm"
      data-folder-undo
      class="shrink-0 font-semibold text-background hover:bg-background/15 hover:text-background"
      onclick={() => controller.undoDelete()}>{t("Desfazer")}</Button
    >
  </div>{/if}
