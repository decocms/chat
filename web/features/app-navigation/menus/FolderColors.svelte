<script lang="ts">
  import { TINTS } from "../../../../shared/schemas";
  import DropdownMenuSub from "../../../lib/studio/DropdownMenuSub.svelte";
  import DropdownMenuSubContent from "../../../lib/studio/DropdownMenuSubContent.svelte";
  import DropdownMenuSubTrigger from "../../../lib/studio/DropdownMenuSubTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { RoomTint } from "../../home/api";
  import type { HomeLanguage } from "../../home/copy";
  import type { AppNavigationSession } from "../controller";
  import type { RailFolder } from "../railFolders";
  import { knownTint } from "../tints";
  import FolderColorItem from "./FolderColorItem.svelte";
  import { ITEM } from "./look";
  /** "Cor da pasta ›": a click sets the color at once. */
  let {
    controller,
    folder,
    lang,
  }: {
    controller: AppNavigationSession;
    folder: RailFolder;
    lang: HomeLanguage;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const pick = (tint: RoomTint) => controller.colorFolder(folder.id, tint);
</script>

<DropdownMenuSub>
  <DropdownMenuSubTrigger class={ITEM} data-folder-menu-color
    ><Icon icon="palette" />{t("Cor da pasta")}</DropdownMenuSubTrigger
  >
  <DropdownMenuSubContent class="w-44" data-folder-menu-colors>
    {#each [null, ...TINTS] as tint (tint ?? "none")}<FolderColorItem
        {tint}
        on={knownTint(folder.tint) === tint}
        {lang}
        onpick={pick}
      />{/each}
  </DropdownMenuSubContent>
</DropdownMenuSub>
