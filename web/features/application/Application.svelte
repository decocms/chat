<script lang="ts">
  import { untrack } from "svelte";
  import AppShell from "./AppShell.svelte";
  import TooltipProvider from "../../lib/studio/TooltipProvider.svelte";
  import { createBrowserApplicationServices } from "./browser";
  import { createRoomResources } from "./roomResources";

  let {
    browser = window,
    document: doc = document,
    shellVersion,
  }: {
    browser?: Window & typeof globalThis;
    document?: Document;
    shellVersion: string | null;
  } = $props();
  const resources = untrack(createRoomResources);
  const services = untrack(() =>
    createBrowserApplicationServices({
      window: browser,
      document: doc,
      shellVersion,
      onIdentityReset: resources.reset,
    }),
  );
  const dispose = () => {
    // Invalidate room actors before clearing their account-owned draft banks.
    services.dispose();
    resources.dispose();
  };
  $effect(() => dispose);
</script>

<!-- One provider for the whole app (as shadcn-svelte does): moving between
     tooltips swaps them at once instead of fading one out and the next in. -->
<TooltipProvider>
  <AppShell {services} drafts={resources.composer}>
    {#snippet roomSnippet(presentation)}
      {#await import("../room-shell/RoomShell.svelte") then { default: RoomShell }}<RoomShell
          {presentation}
          {resources}
        />{/await}
    {/snippet}
  </AppShell>
</TooltipProvider>
