<script lang="ts">
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuSub from "../../../lib/studio/DropdownMenuSub.svelte";
  import DropdownMenuSubContent from "../../../lib/studio/DropdownMenuSubContent.svelte";
  import DropdownMenuSubTrigger from "../../../lib/studio/DropdownMenuSubTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import type { AppNavigationSession } from "../controller";
  import { ITEM } from "./look";
  /** "Reordenar ›" of a room or a folder: one place up or down on the rail. */
  let {
    controller,
    id,
    lang,
    moving,
    side,
    align,
    onmove,
    "data-room-menu-reorder": mark,
  }: {
    controller: AppNavigationSession;
    id: string;
    lang: HomeLanguage;
    /** The last move is on its way. */
    moving: boolean;
    side?: "right" | "bottom";
    align?: "start" | "end";
    /** Before the move. */
    onmove?: () => void;
    /** A room's menu marks the item; a folder's does not. */
    "data-room-menu-reorder"?: boolean;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const move = (by: -1 | 1) => {
    onmove?.();
    controller.move(id, by);
  };
  const up = () => move(-1);
  const down = () => move(1);
</script>

<DropdownMenuSub>
  <DropdownMenuSubTrigger class={ITEM} data-room-menu-reorder={mark}
    ><Icon icon="switch-vertical-01" />{t("Reordenar")}</DropdownMenuSubTrigger
  >
  <DropdownMenuSubContent class="w-44" {side} {align}>
    <DropdownMenuItem
      class={ITEM}
      disabled={!controller.canMove(id, -1) || moving}
      onSelect={up}><Icon icon="arrow-up" />{t("Para cima")}</DropdownMenuItem
    >
    <DropdownMenuItem
      class={ITEM}
      disabled={!controller.canMove(id, 1) || moving}
      onSelect={down}
      ><Icon icon="arrow-down" />{t("Para baixo")}</DropdownMenuItem
    >
  </DropdownMenuSubContent>
</DropdownMenuSub>
