<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuLabel from "../../../lib/studio/DropdownMenuLabel.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuSub from "../../../lib/studio/DropdownMenuSub.svelte";
  import DropdownMenuSubContent from "../../../lib/studio/DropdownMenuSubContent.svelte";
  import DropdownMenuSubTrigger from "../../../lib/studio/DropdownMenuSubTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import type { AppNavigationSession } from "../controller";
  import { folderChoices } from "./folders";
  import { ITEM } from "./look";
  import MoveToFolderItem from "./MoveToFolderItem.svelte";
  /** "Mover para pasta ›" of a room: your folders, a new one, and out of the one it is in. */
  const props: {
    controller: AppNavigationSession;
    /** The room. */
    id: string;
    me: MeResult | null;
    lang: HomeLanguage;
    /** The last move is on its way. */
    moving: boolean;
    side: "right" | "bottom";
    align: "start" | "end";
    /** Before the move. */
    onmove: () => void;
  } = $props();
  const t = $derived(createApplicationCopy(props.lang));
  const folders = $derived(folderChoices(props.me));
  const inFolder = $derived(props.controller.folderOf(props.id));
  const moveTo = (folder: string) => {
    props.onmove();
    props.controller.moveToFolder(props.id, folder);
  };
  const makeFolder = () => {
    props.onmove();
    props.controller.newFolder(props.id);
  };
  const takeOut = () => {
    props.onmove();
    props.controller.takeOut(props.id);
  };
</script>

<DropdownMenuSub>
  <DropdownMenuSubTrigger class={ITEM} data-room-menu-folders
    ><Icon icon="folder" />{t("Mover para pasta")}</DropdownMenuSubTrigger
  >
  <DropdownMenuSubContent
    class="w-56"
    side={props.side}
    align={props.align}
    data-room-menu-move
  >
    <DropdownMenuLabel
      class="text-xs font-normal text-muted-foreground"
      data-room-menu-no-folders={folders.length ? undefined : ""}
      >{folders.length
        ? t("Pastas")
        : t("Você ainda não tem pastas")}</DropdownMenuLabel
    >
    {#each folders as folder (folder.id)}<MoveToFolderItem
        {folder}
        here={folder.id === inFolder}
        moving={props.moving}
        lang={props.lang}
        onpick={moveTo}
      />{/each}
    {#if folders.length}<DropdownMenuSeparator />{/if}
    <DropdownMenuItem
      class={ITEM}
      disabled={props.moving}
      data-room-menu-new-folder
      onSelect={makeFolder}
      ><Icon icon="folder-plus" />{t("Nova pasta…")}</DropdownMenuItem
    >
    {#if inFolder}<DropdownMenuItem
        class={ITEM}
        disabled={props.moving}
        data-room-menu-take-out
        onSelect={takeOut}
        ><Icon icon="log-out-01" />{t("Remover da pasta")}</DropdownMenuItem
      >{/if}
  </DropdownMenuSubContent>
</DropdownMenuSub>
