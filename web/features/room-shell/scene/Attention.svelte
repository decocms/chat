<script lang="ts">
  import { untrack } from "svelte";
  import AgentBanners from "../../agents/AgentBanners.svelte";
  import DebateBar from "../../debate/DebateBar.svelte";
  import { usedNow } from "../../debate/form";
  import DesktopAsk from "../../download/DesktopAsk.svelte";
  import ThreadFiles from "../../file-viewer/ThreadFiles.svelte";
  import ArchivedNotice from "./ArchivedNotice.svelte";
  import CallPanelHere from "./CallPanelHere.svelte";
  import CallStageHere from "./CallStageHere.svelte";
  import IconHint from "./IconHint.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";
  import WelcomeHere from "./WelcomeHere.svelte";

  /** Over the chat: what the room, its call and the app have to say. */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const { desktopApp } = untrack(() => scene.services.navigation);
  const { kind, call, archive, writing } = untrack(() => scene);
  /** "Dê uma cara pra esta sala" (mock 4): a room you just made with no icon, in its main conversation. */
  /** The open thread's debate, while it is open ("Liberar conversa"). */
  const debate = $derived.by(() => {
    const d = view.header.room.epics.find(
      (e) => e.id === view.header.thread,
    )?.debate;
    return d && !d.end ? d : null;
  });
  const stop = () =>
    void view.header.owner
      .command({ t: "debate.stop", id: view.header.thread })
      .then((refused) => refused && view.sidebar.vb.notice?.(refused));
  const iconless = () =>
    !archive.on &&
    !kind.conversation &&
    !kind.smart &&
    view.header.thread === "main";
</script>

<div>
  <!-- Phones in the call with the stage closed: the call's panel, to open it again (the drawer has no foot). -->
  {#if scene.phone && call.aside && !writing.bar}<div class="px-4 pt-2">
      <CallPanelHere {call} t={scene.services.t} />
    </div>{/if}
  <!-- Desktop, on the stage: it is at the left of the chat (RoomLayout's `stage`), not here. Closed: only its
       toasts and the camera's dialog. -->
  {#if scene.phone || !call.staged}<CallStageHere
      {scene}
      room={view.header.room}
    />{/if}
  {#if archive.on}<ArchivedNotice {archive} t={scene.services.t} />{/if}
  {#if debate}<DebateBar
      {debate}
      used={usedNow(view.header.room, view.header.thread, debate)}
      t={scene.services.t}
      onstop={stop}
    />{/if}
  <!-- "Abrir links de sala no app?" (approved mock, thread 93ce4320): a computer only, once. -->
  {#if !scene.phone}<DesktopAsk
      desktop={desktopApp.current}
      lang={kind.lang}
    />{/if}
  <WelcomeHere {scene} {view} chat={view.chat} />
  {#if iconless() && view.sidebar.appNavigation}<IconHint
      {scene}
      title={view.header.room.book.title ?? ""}
      navigation={view.sidebar.appNavigation}
    />{/if}
  <div>
    {#if view.banners}<AgentBanners
        {...view.banners}
        quiet={kind.beside}
      />{/if}
  </div>
  <div class="px-4"><ThreadFiles {...view.threadFiles} /></div>
</div>
