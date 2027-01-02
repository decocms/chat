<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import CallControls from "../../call/CallControls.svelte";
  import { homeText } from "../../home/copy";
  import RoomHeader from "../RoomHeader.svelte";
  import RoomAgents from "./RoomAgents.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The room's top bar, with the call's controls and, on a phone, your agents. */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const call = $derived(scene.call);
  const kind = $derived(scene.kind);
  const agents = $derived.by(() => {
    if (!view.trigger) return undefined;
    if (kind.smart) return smartAgentsButton;
    return kind.conversation ? undefined : agentFaces;
  });
  const invites = () => !kind.conversation && !kind.smart && kind.member;
</script>

{#snippet callControls()}<CallControls
    call={call.session}
    peers={view.header.room.call}
    name={call.name}
    onopen={call.openStage}
    t={scene.services.t}
  />{/snippet}
<!-- Phone: a room's top bar has your agents' marks; a tap opens them in a sheet (a computer has the sidebar's list). -->
{#snippet agentFaces()}<RoomAgents
    {view}
    room={view.sidebar.room.book.title}
    phone
    faces
  />{/snippet}
<!-- Phone: the smart Inbox's button for "Seus agents" (a computer has the box over your name). -->
{#snippet smartAgentsButton()}<IconButton
    label={homeText(scene.services.language, "smartAgentButton")}
    tooltipSide="bottom"
    data-smart-agents-button
    size="icon"
    class="size-10 shrink-0 rounded-full md:hidden"
    onclick={scene.dialogs.openAgents}
    ><Icon icon="cpu-chip-01" size={20} /></IconButton
  >{/snippet}
<RoomHeader
  bare={scene.writing.bar}
  presentation={scene.props.presentation}
  header={view.header}
  appNavigation={view.sidebar.appNavigation}
  drafts={view.sidebar.drafts}
  layout={scene.room.layout}
  current={scene.room.current}
  back={scene.way.back}
  tabs={view.toolbar}
  list={kind.beside ? scene.props.presentation.list : undefined}
  viewControls={call.inBar ? callControls : undefined}
  agentsOnline={scene.agentsOnline}
  onstartcall={call.start}
  onstartcallplain={call.startPlain}
  onPane={scene.togglePane}
  solo={kind.smart}
  cardOpens={!call.staged && scene.panel.any}
  panes={scene.panel.items}
  hasPanel={scene.panel.any}
  onopenlist={scene.panel.openList}
  {agents}
  oninvite={invites() ? scene.dialogs.invite : undefined}
/>
