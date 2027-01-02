<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { MapPlace } from "../model";
  import { MAP_LABEL, MAP_PILL } from "./look";
  import MapSmallPlace from "./MapSmallPlace.svelte";
  import MapTile from "./MapTile.svelte";
  /** The places of this room: the main ones large, the rest and your agents under them. */
  let {
    t,
    title,
    main,
    rest,
    onpick,
    onagents,
  }: {
    t: Translate;
    /** The room's part needs a name: the open thread is over it. */
    title?: string;
    main: readonly MapPlace[];
    rest: readonly MapPlace[];
    onpick(id: MapPlace["id"]): void;
    onagents?: () => void;
  } = $props();
</script>

<div class="flex flex-col gap-2">
  {#if title}<p class={MAP_LABEL}>{title}</p>{/if}
  <div class="grid grid-cols-[repeat(auto-fit,minmax(7.75rem,1fr))] gap-2">
    {#each main as place (place.id)}<MapTile {t} {place} {onpick} />{/each}
  </div>
  <!-- The icons are under the icons of the tiles, and five places have two rows from 360 px. -->
  <div class="-mx-1 flex flex-wrap">
    {#each rest as place (place.id)}<MapSmallPlace
        {t}
        {place}
        {onpick}
      />{/each}{#if onagents}<Button
        variant="ghost"
        data-phone-map-agents
        class={MAP_PILL}
        onclick={onagents}
        ><span
          class="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
          ><Icon icon="cpu-chip-01" size={14} class="size-3.5" /></span
        ><span class="min-w-0 truncate">{t("Seus agents")}</span></Button
      >{/if}
  </div>
</div>
