<script lang="ts">
  import { untrack } from "svelte";
  import AppShell from "./AppShell.svelte";
  import TooltipProvider from "../../lib/studio/TooltipProvider.svelte";
  import RoomShell from "../room-shell/RoomShell.svelte";
  import { createBrowserApplicationServices } from "./browser";
  import type { ApplicationLanguage } from "./copy";
  import { createRoomResources } from "./roomResources";

  let {
    browser = window,
    document: doc = document,
    language,
    shellVersion,
  }: {
    browser?: Window & typeof globalThis;
    document?: Document;
    language: ApplicationLanguage;
    shellVersion: string | null;
  } = $props();
  const resources = untrack(createRoomResources);
  const services = untrack(() =>
    createBrowserApplicationServices({
      window: browser,
      document: doc,
      language,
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
      <RoomShell {presentation} {resources} />
    {/snippet}
  </AppShell>
</TooltipProvider>
