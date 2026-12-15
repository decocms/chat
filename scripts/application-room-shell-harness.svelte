<script lang="ts">
  import AppShell from "../web/features/application/AppShell.svelte";
  import RoomShell from "../web/features/room-shell/RoomShell.svelte";
  import type { BrowserApplicationServices } from "../web/features/application/browser";
  import type { ApplicationShellEffects } from "../web/features/application/shellTypes";
  import type { RoomResources } from "../web/features/application/roomResources";
  import type { RoomScopeBrowser } from "../web/features/room-scope/types";
  import type { RoomLayoutBrowser } from "../web/features/room-layout/types";
  // The app shell with the real room view (Application.svelte), for the Home's list and the room it opens beside it.
  let {
    services,
    effects,
    resources,
    browser,
    layoutBrowser,
  }: {
    services: BrowserApplicationServices;
    effects: ApplicationShellEffects;
    resources: RoomResources;
    browser: RoomScopeBrowser;
    layoutBrowser: RoomLayoutBrowser;
  } = $props();
</script>

<AppShell {services} {effects} drafts={resources.composer}>
  {#snippet roomSnippet(presentation)}
    <RoomShell {presentation} {resources} {browser} {layoutBrowser} />
  {/snippet}
</AppShell>
