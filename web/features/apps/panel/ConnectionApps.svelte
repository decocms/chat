<script lang="ts">
  import type { Connection } from "../../../../shared/schemas";
  import Button from "../../../lib/studio/Button.svelte";
  import { connectionApps } from "../model";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  import ConnectionAppRow from "./ConnectionAppRow.svelte";
  import { QUIET_LINK } from "./look";
  /** The apps of a connection: the ones with a screen first, all its tools on request. */
  let {
    panel,
    connection,
    t,
  }: { panel: AppsPanelView; connection: Connection; t: AppsProps["t"] } =
    $props();
  const all = $derived(connectionApps(connection));
  const withScreen = (app: Connection["apps"][number]) => app.screen;
  /** Only some of its apps have a screen: there is something more to show. */
  const hidesSome = () => all.some(withScreen) && !all.every(withScreen);
  const visible = () =>
    hidesSome() && !panel.showsAll(connection.id)
      ? all.filter(withScreen)
      : all;
  const toggle = (event: Event) =>
    panel.press(() => panel.owner.more(connection.id))(event);
  const none = () => t("{n} tools, nenhum app", { n: connection.tools.length });
  const toggleText = () =>
    panel.showsAll(connection.id)
      ? t("só as telas")
      : t("ver todas ({n})", { n: all.length });
</script>

{#if all.length}<ul class="m-0 grid list-none gap-1 p-0">
    {#each visible() as app (app.tool)}<li>
        <ConnectionAppRow {panel} {app} connection={connection.id} />
      </li>{/each}
  </ul>{:else}<p class="m-0 text-xs text-muted-foreground">
    {none()}
  </p>{/if}
{#if hidesSome()}<Button variant="link" class={QUIET_LINK} onclick={toggle}
    >{toggleText()}</Button
  >{/if}
