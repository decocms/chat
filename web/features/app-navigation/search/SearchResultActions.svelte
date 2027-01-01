<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import type { RoomSummary } from "../../home/model";
  import type { AppNavigationSession } from "../controller";
  import FavoriteStar from "../FavoriteStar.svelte";
  /** Over the end of a room's result. Desktop: the star puts the room in your Favoritos (Pedro, #8225). "Outras salas
   *  (N)" (`others`): your agent on here, and the room joins the rail (Gui, thread ee29f46e). */
  let {
    controller,
    room,
    others,
    lang,
    onacted,
  }: {
    controller: AppNavigationSession;
    room: RoomSummary;
    others: boolean;
    lang: HomeLanguage;
    /** After a click: the field gets the focus back. */
    onacted: () => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const turnAgentOn = () => {
    controller.agentOn(room.id);
    onacted();
  };
</script>

<div
  role="gridcell"
  class={cn(
    "absolute inset-y-0 right-2.5 z-10 flex items-center gap-2",
    !others && "max-md:hidden",
  )}
>
  {#if others}{#if room.agent_on === 1}<span
        data-agent-on={room.id}
        class="flex items-center gap-1 text-xs text-muted-foreground in-data-selected:text-accent-foreground/75"
        ><Icon icon="check" class="size-3.5" />{t("Ligado")}</span
      >{:else}<Button
        variant="outline"
        size="sm"
        data-agent-switch={room.id}
        onclick={turnAgentOn}>{t("Ligar agent")}</Button
      >{/if}
  {/if}
  <span class="contents max-md:hidden"
    ><FavoriteStar
      {controller}
      {lang}
      roomId={room.id}
      tooltipSide="left"
      ontoggle={onacted}
    /></span
  >
</div>
