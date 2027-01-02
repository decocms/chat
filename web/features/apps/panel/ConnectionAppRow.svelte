<script lang="ts">
  import type { Connection } from "../../../../shared/schemas";
  import Button from "../../../lib/studio/Button.svelte";
  import type { AppsPanelView } from "./appsPanel.svelte";
  /** One app of a connection: its first letter, name and what it does. */
  let {
    panel,
    connection,
    app,
  }: {
    panel: AppsPanelView;
    connection: string;
    app: Connection["apps"][number];
  } = $props();
  const open = (event: Event) =>
    panel.press(() =>
      panel.owner.open({ connection, tool: app.tool }, { chosen: true }),
    )(event);
</script>

<Button
  variant="ghost"
  class="h-auto w-full justify-start gap-3 whitespace-normal rounded-lg px-2 py-2 text-left"
  onclick={open}
  ><span
    aria-hidden="true"
    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-semibold"
    >{app.title.slice(0, 1).toUpperCase()}</span
  ><span class="min-w-0 flex-1"
    ><span class="block truncate text-sm font-medium">{app.title}</span><span
      class="line-clamp-2 block text-xs font-normal text-muted-foreground"
      >{app.description}</span
    ></span
  ><span aria-hidden="true" class="text-muted-foreground">›</span></Button
>
