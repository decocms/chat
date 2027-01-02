<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { RoomApp } from "../model";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  /** One app of the room: tile, name, who and when, ›. */
  let {
    panel,
    props,
    app,
  }: { panel: AppsPanelView; props: AppsProps; app: RoomApp } = $props();
  const open = (event: Event) =>
    panel.press(() => panel.owner.open({ connection: "room", tool: app.tool }))(
      event,
    );
</script>

<button
  type="button"
  data-room-app={app.tool}
  class="group flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-2 py-2 text-left font-sans text-foreground transition-colors duration-150 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
  onclick={open}
  ><span
    aria-hidden="true"
    class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors duration-150 group-hover:bg-background"
    ><Icon icon="bar-chart-square-02" size={18} /></span
  ><span class="min-w-0 flex-1"
    ><span class="block truncate text-sm font-medium">{app.title}</span><span
      class="block truncate text-xs text-muted-foreground"
      >{props.name(app.file.author)} · {props.ago(app.file.ts)}</span
    ></span
  ><Icon
    icon="chevron-right"
    size={16}
    class="shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
  /></button
>
