<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/utils";
  import { createApplicationCopy } from "../application/copy";
  import type { HomeLanguage } from "../home/copy";
  import { isFavorite } from "../home/model";
  import type { AppNavigationSession } from "./controller";
  /**
   * The star on a room (desktop): a click puts the room in your Favoritos, on
   * top of the sidebar, or takes it out. Only you see it. Filled = a favorite.
   */
  let {
    controller,
    lang,
    roomId,
    class: className,
    tooltipSide = "bottom",
    ontoggle,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    roomId: string;
    class?: string;
    tooltipSide?: "top" | "bottom" | "left" | "right";
    /** After the click (Cmd+K gives the focus back to its field). */
    ontoggle?: () => void;
  } = $props();
  const personal = $derived(controller.personal.state),
    starred = $derived(controller.rooms.starred);
  const t = $derived(createApplicationCopy(lang));
  const room = $derived(
    $personal.me?.books.find((room) => room.id === roomId),
  );
  const on = $derived(!!room && isFavorite(room, $starred));
</script>

{#if room && !room.dm}<IconButton
    label={t(on ? "Tirar dos favoritos" : "Favoritar sala")}
    {tooltipSide}
    size="icon-xs"
    data-favorite-star={roomId}
    aria-pressed={on}
    class={cn(
      "shrink-0",
      on
        ? "text-warning hover:text-warning"
        : "text-muted-foreground hover:text-sidebar-foreground",
      className,
    )}
    onclick={() => {
      controller.favorite(roomId, !on);
      ontoggle?.();
    }}
    ><Icon
      icon="star-01"
      fill={on ? "currentColor" : "none"}
    /></IconButton
  >{/if}
