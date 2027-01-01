<script lang="ts">
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import { roomCount } from "../rail/folderLook";
  import { tintText } from "../tints";
  import type { folderChoices } from "./folders";
  import { ITEM } from "./look";
  /** A folder that the room can go to: its color, its name and its rooms; a check on the one that it is in. */
  let {
    folder,
    here,
    moving,
    lang,
    onpick,
  }: {
    folder: ReturnType<typeof folderChoices>[number];
    here: boolean;
    moving: boolean;
    lang: HomeLanguage;
    onpick: (folder: string) => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const pick = () => onpick(folder.id);
</script>

<DropdownMenuItem
  class={ITEM}
  disabled={moving || here}
  data-room-menu-folder={folder.id}
  data-current={here || undefined}
  onSelect={pick}
  ><Icon icon="folder" class={tintText(folder.tint)} /><span
    class="min-w-0 flex-1 truncate">{folder.name ?? t("Pasta")}</span
  >{#if here}<Icon icon="check" />{:else}<span
      class="text-xs text-muted-foreground tabular-nums"
      aria-label={roomCount(folder.rooms, lang)}>{folder.rooms}</span
    >{/if}</DropdownMenuItem
>
