<script lang="ts">
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  import RoomAppRow from "./RoomAppRow.svelte";
  /** The room's own apps. A plain list, not a box of pills: a label, then one row per app. */
  let { panel, props }: { panel: AppsPanelView; props: AppsProps } = $props();
</script>

<section data-room-apps class="space-y-2.5">
  <h3
    class="m-0 px-2 font-sans text-xs font-medium tracking-normal text-muted-foreground"
  >
    {props.t("Esta sala")}
  </h3>
  <ul class="m-0 grid list-none gap-0.5 p-0">
    {#each panel.apps as app (app.file.id)}<li>
        <RoomAppRow {panel} {props} {app} />
      </li>{/each}
  </ul>
</section>
