<script lang="ts">
  import { fromStore } from "svelte/store";
  import TooltipProvider from "@wt/web/lib/studio/TooltipProvider.svelte";
  import AppsPanel from "@wt/web/features/apps/AppsPanel.svelte";
  import AppFrame from "@wt/web/features/apps/AppFrame.svelte";
  let { box, inline, store } = $props();
  const cell = store.subscribe ? fromStore(store) : store;
  const view = $derived(cell.current);
</script>
<TooltipProvider>{#if inline}{#if view.target}{#key view.frameRevision}<AppFrame props={box.props} inline />{/key}{/if}{:else}<AppsPanel props={box.props} />{/if}</TooltipProvider>
