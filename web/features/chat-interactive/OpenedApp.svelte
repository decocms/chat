<script lang="ts">
  import type { Snippet } from "svelte";
  import AppCard from "../chat/AppCard.svelte";
  import { openedApp } from "./model";
  import type { InteractiveProps } from "./types";
  import { appMetaText } from "./words";

  /** The card of an app that the agent opened (`app_open`), else `otherwise`. */
  let {
    message,
    room,
    actions,
    vb,
    otherwise,
  }: InteractiveProps & { otherwise: Snippet } = $props();
  const app = $derived(openedApp(room, message, vb.name));
</script>

{#if app}<div data-app-open-card={app.name} class="mt-2">
    <AppCard
      target={app.target}
      name={app.name}
      meta={appMetaText(app.who, vb.t)}
      fileId={app.fileId}
      {actions}
      {vb}
    />
  </div>{:else}{@render otherwise()}{/if}
