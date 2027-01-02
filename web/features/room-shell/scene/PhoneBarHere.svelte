<script lang="ts">
  import PhoneRoomBar from "../../phone-bar/PhoneRoomBar.svelte";
  import PinnedItems from "../../pins/PinnedItems.svelte";
  import PhoneRowHere from "./PhoneRowHere.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The phone's one bar, in this room, and its drawer. */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const kind = $derived(scene.kind);
  const writing = $derived(scene.writing);
  const sidebar = $derived(view.sidebar);
  const agents = () => {
    if (!view.trigger || kind.conversation) return undefined;
    return kind.smart ? scene.dialogs.openAgents : scene.showSelf;
  };
  const starts = () => !scene.archive.on && kind.member;
  /** What opens from the drawer waits for it to close. */
  const after =
    <T,>(open: (what: T) => void) =>
    (what: T) =>
      scene.room.layout.closeLayer(() => open(what));
</script>

{#snippet row(returns: boolean)}<PhoneRowHere
    {scene}
    {view}
    {returns}
  />{/snippet}
{#snippet foot()}<PhoneRowHere {scene} {view} within="drawer" />{/snippet}
{#snippet pinned()}<PinnedItems
    room={sidebar.room}
    session={sidebar.pins}
    send={sidebar.send}
    request={sidebar.request}
    onopenfile={after(sidebar.onopenpinfile)}
    onopenapp={after(sidebar.onopenpinapp)}
    onopenlive={after(scene.dialogs.openLive)}
    activeApp={sidebar.activePinApp}
    t={sidebar.vb.t}
  />{/snippet}
<PhoneRoomBar
  presentation={scene.props.presentation}
  header={view.header}
  layout={scene.room.layout}
  current={scene.room.current}
  back={scene.way.back}
  panes={scene.panel.items}
  composing={writing.composing}
  docked={writing.field === "docked"}
  solo={kind.smart}
  agentsOnline={scene.agentsOnline}
  onnewthread={starts() ? scene.way.newThread : undefined}
  onPane={scene.showPane}
  onagents={agents()}
  onstartcall={scene.call.start}
  onstartcallplain={scene.call.startPlain}
  filters={scene.pills.now}
  pinned={kind.conversation ? undefined : pinned}
  {row}
  {foot}
/>
