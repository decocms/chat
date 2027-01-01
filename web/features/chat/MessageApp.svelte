<script lang="ts">
  import type { AppsProps } from "../apps/types";
  import type { DocumentAppMarker } from "../documents/appMarkers";
  import DeferredDocumentApp from "../documents/DeferredDocumentApp.svelte";
  import Button from "../../lib/studio/Button.svelte";
  let {
    apps,
    marker,
    live,
    open,
  }: {
    apps: AppsProps;
    marker: DocumentAppMarker;
    /** One of the chat's newest apps (messageApps.ts liveMessageApps): it opens by itself. */
    live: boolean;
    open(): void;
  } = $props();
  // Once open it stays open, also when newer apps come after it.
  let loaded = $state(false);
  $effect(() => {
    if (live) loaded = true;
  });
  const load = () => {
    loaded = true;
  };
</script>

<!-- The doc's app (DocumentApp: the same frame and P/M/G heights), in a message (Gui, thread c8755d21, option A). -->
{#if live || loaded}<DeferredDocumentApp
    props={apps}
    {marker}
    source=""
    current={() => true}
    {open}
  />{:else}<section
    data-message-app-placeholder
    class="my-2 flex w-full min-w-0 items-center gap-2 rounded-control border border-border bg-muted px-4 py-1.5"
  >
    <b class="min-w-0 flex-1 truncate">{marker.tool}</b>
    <Button size="xs" variant="outline" onclick={load}
      >{apps.t("Carregar app")}</Button
    >
  </section>{/if}
