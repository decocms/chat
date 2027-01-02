<script lang="ts">
  import { untrack } from "svelte";
  import AppShell from "./AppShell.svelte";
  import TooltipProvider from "../../lib/studio/TooltipProvider.svelte";
  import { loadEarly } from "../deferred-view/early";
  import { createRoomCode } from "../room-shell/code";
  import RoomShell from "../room-shell/RoomShell.svelte";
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
  const roomCode = untrack(() => createRoomCode(services.active));
  /** The links and the rows that open a room. */
  const leadsToRoom = (target: Element) =>
    !!target.closest(
      'a[href*="/b/"], [data-inbox-row], [data-home-chat], [data-room-id]',
    );
  $effect(() => untrack(() => loadEarly(roomCode.early, leadsToRoom, browser)));
  const dispose = () => {
    roomCode.scene.dispose();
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
      <RoomShell {presentation} {resources} code={roomCode.scene} />
    {/snippet}
  </AppShell>
</TooltipProvider>
