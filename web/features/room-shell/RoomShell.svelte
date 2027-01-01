<script lang="ts">
  import { untrack } from "svelte";
  import type { ApplicationRoomPresentation } from "../application/shellTypes";
  import type { RoomResources } from "../application/roomResources";
  import type { RoomScopeBrowser } from "../room-scope/types";
  import type { RoomLayoutBrowser } from "../room-layout/types";
  import RoomScene from "./RoomScene.svelte";
  import RoomStatus from "./RoomStatus.svelte";
  let {
    presentation,
    resources,
    browser,
    layoutBrowser,
  }: {
    presentation: ApplicationRoomPresentation;
    resources: RoomResources;
    browser?: RoomScopeBrowser;
    layoutBrowser?: RoomLayoutBrowser;
  } = $props();
  const root = untrack(() => presentation.services.rootRoom.state),
    application = untrack(() => presentation.services.state);
  // A message you send moves its conversation to the top of the DM list and the Inbox at once (state/account.ts `sent`),
  // with the slide, as a message that arrives does.
  $effect(() =>
    resources.composer.onsent((scope) =>
      presentation.services.personal.sent(scope.roomId, scope.thread),
    ),
  );
  const authorized = $derived.by(() => {
    // `roomScope` only peeks at the two.
    void root.current;
    // `roomScope` only peeks at the two.
    void root.current;
    void application.current;
    return presentation.services.roomScope();
  });
</script>

{#if authorized}{#key JSON.stringify( [authorized.roomId, authorized.account, authorized.identityRevision, authorized.roomGeneration] )}
    <RoomScene
      {presentation}
      {resources}
      scope={authorized}
      {browser}
      {layoutBrowser}
    />
  {/key}{:else}<RoomStatus
    snapshot={root.current}
    services={presentation.services}
  />{/if}
