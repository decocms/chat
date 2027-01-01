<script lang="ts">
  import AppCard from "../../chat/AppCard.svelte";
  import type { openedApp } from "../model";
  import type { InteractiveProps } from "../types";
  import { appMetaText } from "./words";

  /** The card of an app that the agent opened (`app_open`), the same as an uploaded room app's. */
  let {
    app,
    actions,
    vb,
  }: {
    app: NonNullable<ReturnType<typeof openedApp>>;
    actions: InteractiveProps["actions"];
    vb: InteractiveProps["vb"];
  } = $props();
</script>

<div data-app-open-card={app.name} class="mt-2">
  <AppCard
    target={app.target}
    name={app.name}
    meta={appMetaText(app.who, vb.t)}
    fileId={app.fileId}
    {actions}
    {vb}
  />
</div>
