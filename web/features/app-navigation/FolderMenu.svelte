<script lang="ts">
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import { createApplicationCopy } from "../application/copy";
  import type { HomeLanguage } from "../home/copy";
  import type { AppNavigationSession } from "./controller";
  import { offerUndo } from "./menus/folderGone.svelte";
  import FolderMenuItems from "./menus/FolderMenuItems.svelte";
  import { folderById } from "./menus/folders";
  import { atPointer } from "./menus/pointer";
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
  const {
    personal: { state: personal },
    state: nav,
  } = $derived(controller);
  const anchor = $derived(nav.current.folderMenu);
  const open = $derived(folderById(personal.current.me, anchor?.id, lang));
  offerUndo(() => ({
    gone: nav.current.folderGone,
    lang,
    undo: () => controller.undoDelete(),
  }));
  $effect(() => {
    if (anchor && !open) controller.closeFolderMenu();
  });
  const label = (name: string) =>
    createApplicationCopy(lang)("Ações de {name}", { name });
  const closed = (next: boolean) => {
    if (!next) controller.closeFolderMenu();
  };
  const giveFocusBack = (event: Event) => {
    event.preventDefault();
    // The name field takes the focus itself.
    if (nav.current.folderName) return;
    controller.returnFocus(null)?.focus({ preventScroll: true });
  };
</script>

{#key anchor}{#if anchor && open}<DropdownMenu open onOpenChange={closed}>
      <DropdownMenuContent
        customAnchor={atPointer(anchor)}
        side="bottom"
        align="start"
        sideOffset={2}
        data-folder-menu={open.folder.id}
        aria-label={label(open.name)}
        class="w-56"
        onCloseAutoFocus={giveFocusBack}
      >
        <FolderMenuItems
          {controller}
          folder={open.folder}
          rooms={open.rooms}
          {lang}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  {/if}{/key}
