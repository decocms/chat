<script lang="ts">
  import type { Connection } from "../../../../shared/schemas";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  import ConnectionAccount from "./ConnectionAccount.svelte";
  import ConnectionApps from "./ConnectionApps.svelte";
  import ConnectionHead from "./ConnectionHead.svelte";
  /** One MCP server of the room: what it is, whose account it uses, its apps. */
  let {
    panel,
    props,
    connection,
  }: { panel: AppsPanelView; props: AppsProps; connection: Connection } =
    $props();
</script>

<section
  data-connection-card={connection.id}
  class="space-y-2.5 border-t border-border pt-3"
>
  <ConnectionHead {panel} {props} {connection} />
  <ConnectionAccount {panel} {connection} t={props.t} />
  <ConnectionApps {panel} {connection} t={props.t} />
</section>
