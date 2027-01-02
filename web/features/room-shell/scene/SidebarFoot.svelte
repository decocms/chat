<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import Requests from "../../app-navigation/Requests.svelte";
  import NotifyOffer from "../../notifications/NotifyOffer.svelte";
  import AppOffer from "../../user-center/AppOffer.svelte";
  import InboxShortcut from "../../user-center/InboxShortcut.svelte";
  import UpdateRow from "../../user-center/UpdateRow.svelte";
  import RoomAgents from "./RoomAgents.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The foot of the room's sidebar: what the app has to tell you, then your agents here. */
  const {
    scene,
    view,
    rows,
  }: {
    scene: Scene;
    view: SceneView;
    /** Your agents' rows, where the room gives no list of them. */
    rows?: Snippet;
  } = $props();
  const { services } = untrack(() => scene);
  const { appInstalled, callbacks } = services.navigation;
  const me = $derived(scene.kind.me);
  const lang = $derived(scene.kind.lang);
  const openInbox = () => {
    if (scene.room.current()) void callbacks.smartInbox?.().catch(() => {});
  };
</script>

<UpdateRow
  show={!!services.personal.state.current.updateAvailable}
  {lang}
/><NotifyOffer owner={services.pwa} lang={services.language} row /><AppOffer
  installed={appInstalled.current}
  {lang}
/>{#if me}<Requests
    center
    invites={me.invites ?? []}
    requests={me.requests}
    {lang}
    onjoin={callbacks.answerInvite}
    onanswer={callbacks.answerRequest}
  /><InboxShortcut
    waits={me.waits}
    {lang}
    onopen={openInbox}
  />{/if}{#if view.trigger}<!-- Your agents, at the foot of the sidebar: machines and one-off agents with their delivery switches, or the ways to get one. You are on the rail (AppNavigation). -->
  <div data-document-pane="agents" data-agent-footer>
    <RoomAgents {view} phone={scene.phone} />
  </div>{:else}{@render rows?.()}{/if}
