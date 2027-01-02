<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import type { LayoutPage } from "./roomLayout.svelte";

  /** The buttons over the layout: each does one thing to it. */
  let { page }: { page: LayoutPage } = $props();
  const view = $derived(page.owner.state);
</script>

<div class="flex flex-wrap gap-1 border-b border-border p-1">
  {#if page.capacity}<Button size="sm" onclick={page.toggleSetup}
      >Setup notice</Button
    ><Button size="sm" onclick={page.toggleDocument}
      >Toggle document capacity</Button
    >
  {:else}<Button size="sm" onclick={page.openDocument}>Open document</Button
    ><Button size="sm" onclick={page.openSidebar}>Open sidebar</Button>
    <Button size="sm" onclick={page.showDoc}>Document pane</Button><Button
      size="sm"
      onclick={page.showFiles}>Files pane</Button
    >
    <Button size="sm" onclick={page.toggleInbox}>Inbox view</Button>
    <Button size="sm" onclick={page.toggleSidebar}>Threads bar</Button><Button
      size="sm"
      onclick={page.toggleRail}>Application rail</Button
    ><Button size="sm" onclick={page.toggleHeader}>Wrap header</Button>
    <Button size="sm" onclick={page.edit}>Edit form</Button><Button
      size="sm"
      onclick={page.navigate}>Close then navigate</Button
    ><Button size="sm" onclick={page.pick}>Pick thread</Button>
    <Button size="sm" onclick={page.dispose}>Dispose layout</Button>
    <Button size="sm" onclick={page.ask}>Open nested confirmation</Button>
    <output data-layout-navigations>{page.navigations}</output><output
      data-layout-cancels>{page.cancelClicks}</output
    ><output data-layout-sheet>{view.current.sheet ?? "closed"}</output>
  {/if}
</div>
