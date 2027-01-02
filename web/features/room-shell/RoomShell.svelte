<script lang="ts">
  import { untrack } from "svelte";
  import type { ApplicationRoomPresentation } from "../application/shellTypes";
  import type { RoomResources } from "../application/roomResources";
  import type { RoomScopeBrowser } from "../room-scope/types";
  import type { RoomLayoutBrowser } from "../room-layout/types";
  import type { RoomCode } from "./code";
  import RoomStatus from "./RoomStatus.svelte";
  const NO_FRAME_MS = 250;
  let {
    presentation,
    resources,
    code,
    browser,
    layoutBrowser,
  }: {
    presentation: ApplicationRoomPresentation;
    resources: RoomResources;
    /** An open room's code (code.ts): until it is here, the room looks as it does while it connects. */
    code: RoomCode["scene"];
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
  const scene = untrack(() => code.state);
  const RoomScene = $derived(scene.current.component);
  // After the loading room's frame: to run the room's code takes longer than a frame. A page in the background has no
  // frames, so a timer too.
  $effect(() => {
    const ensure = () => void code.ensure();
    const frame = requestAnimationFrame(() => (timer = setTimeout(ensure)));
    let timer = setTimeout(ensure, NO_FRAME_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  });
  const authorized = $derived.by(() => {
    // `roomScope` only peeks at the two.
    void root.current;
    void application.current;
    return presentation.services.roomScope();
  });
</script>

{#if authorized && RoomScene}{#key JSON.stringify( [authorized.roomId, authorized.account, authorized.identityRevision, authorized.roomGeneration] )}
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
    onretrycode={scene.current.phase === "error"
      ? () => void code.retry()
      : undefined}
  />{/if}
