<script lang="ts">
  import { roomUnread } from "../../../../shared/state/select";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuShortcut from "../../../lib/studio/DropdownMenuShortcut.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import type { RoomSummary } from "../../home/model";
  import type { AppNavigationSession } from "../controller";
  import type { RailFolder } from "../railFolders";
  import FolderColors from "./FolderColors.svelte";
  import { ITEM, RED_ITEM } from "./look";
  import ReorderMenu from "./ReorderMenu.svelte";
  /** The items of a folder's menu. */
  let {
    controller,
    folder,
    rooms,
    lang,
  }: {
    controller: AppNavigationSession;
    folder: RailFolder;
    rooms: readonly RoomSummary[];
    lang: HomeLanguage;
  } = $props();
  const {
    personal: { facts },
    rooms: { state: mutations },
    openFolders,
  } = $derived(controller);
  const t = $derived(createApplicationCopy(lang));
  const news = () => rooms.some((room) => roomUnread(facts.current, room.id));
  const rename = () => controller.renameFolder(folder.id);
  const markRead = () => controller.markFolderRead(folder.id);
  const closeAll = () => controller.closeFolders();
  const remove = () => controller.deleteFolder(folder.id);
</script>

<DropdownMenuItem class={ITEM} data-folder-menu-rename onSelect={rename}
  ><Icon icon="pencil-01" />{t("Renomear pasta")}<DropdownMenuShortcut
    >F2</DropdownMenuShortcut
  ></DropdownMenuItem
>
<FolderColors {controller} {folder} {lang} />
<DropdownMenuItem class={ITEM} disabled={!news()} onSelect={markRead}
  ><Icon icon="check-circle" />{t("Marcar pasta como lida")}</DropdownMenuItem
>
<DropdownMenuSeparator />
<ReorderMenu
  {controller}
  id={folder.id}
  {lang}
  moving={!!mutations.current.pending.rail}
/>
<DropdownMenuItem
  class={ITEM}
  disabled={openFolders.current.size === 0}
  data-folder-menu-close-all
  onSelect={closeAll}
  ><Icon icon="minimize-01" />{t("Fechar todas as pastas")}</DropdownMenuItem
>
<DropdownMenuSeparator />
<DropdownMenuItem
  variant="destructive"
  class={RED_ITEM}
  data-folder-menu-delete
  onSelect={remove}
  ><Icon icon="trash-01" />{t("Excluir pasta")}</DropdownMenuItem
>
