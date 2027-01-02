<script lang="ts">
  import { untrack } from "svelte";
  import { showDmFoot } from "../../application/dmFoot";
  import { docDecisionsOpen } from "../../documents/decisionsInDoc";
  import { forwardSelection } from "../../forward/selection";
  import type { RoomLayoutCells } from "../../room-layout/types";
  import RoomLayout from "../../room-layout/RoomLayout.svelte";
  import { PHONE_THREAD_BAR_SPACE } from "../shape";
  import SidePanelCard from "../SidePanelCard.svelte";
  import SidePanelHeader from "../SidePanelHeader.svelte";
  import SidePanelLauncher from "../SidePanelLauncher.svelte";
  import Attention from "./Attention.svelte";
  import CallStageHere from "./CallStageHere.svelte";
  import ChatHere from "./ChatHere.svelte";
  import ComposerHere from "./ComposerHere.svelte";
  import DmAgents from "./DmAgents.svelte";
  import DocumentPanes from "./DocumentPanes.svelte";
  import HeaderHere from "./HeaderHere.svelte";
  import type { OpenedRoom } from "./openRoom";
  import PhoneBarHere from "./PhoneBarHere.svelte";
  import ReplyPeek from "./ReplyPeek.svelte";
  import RoomDialogs from "./RoomDialogs.svelte";
  import RoomViewer from "./RoomViewer.svelte";
  import { Scene, type PageRead } from "./scene.svelte";
  import SidebarHere from "./SidebarHere.svelte";
  import type { RoomSceneProps, SceneRead } from "./types";

  /** An open room's page: what stands in each cell of its layout. */
  const {
    props,
    room,
    read,
  }: { props: RoomSceneProps; room: OpenedRoom; read: SceneRead } = $props();
  const { calls, inCall, threads } = untrack(() => ({
    calls: room.hub.live,
    inCall: room.call.state,
    threads: room.inbox.state,
  }));
  const page: PageRead = {
    call: {
      get view() {
        return inCall.current;
      },
      get live() {
        return calls.current;
      },
    },
    inbox: {
      get now() {
        return $threads;
      },
    },
    forward: {
      get selection() {
        return $forwardSelection;
      },
    },
    doc: {
      get decisions() {
        return $docDecisionsOpen;
      },
    },
  };
  const scene = untrack(() => new Scene(props, room, read, page));
  const { kind, call, writing, panel, way } = scene;
  const { t } = scene.services;
  const oncells = (cells: RoomLayoutCells) => {
    writing.cell = cells.composer;
    writing.chat = cells.chat;
    return way.edge(cells);
  };
  const phoneBar = () => {
    const { bar, field, talk, writes } = writing;
    return bar
      ? {
          row: phoneBarRow,
          composing: !!field,
          talk,
          writes,
          rowInConversation: writing.tabsPage === "chat" && !field,
        }
      : undefined;
  };
  // A thread the Inbox opened beside its list (`?inbox=1`) has no room sidebar either: its room's agents go to the
  // shell's user center the same way, from this view's own connection (no second socket).
  $effect(() => (kind.noSidebar ? showDmFoot(dmAgents) : undefined));
</script>

<!-- Outside RoomLayout, so they are not taken for its snippets. -->
{#snippet stage()}{#if read.view}<CallStageHere
      {scene}
      room={read.view.header.room}
      fill
    />{/if}{/snippet}
<!-- A DM on a computer: the shell's user center draws this room's agents (dmFoot.ts), as the room sidebar's foot did. -->
{#snippet dmAgents()}<DmAgents {scene} />{/snippet}
{#snippet idle()}<SidePanelCard
    items={panel.items}
    label={t("Abrir nesta sala")}
    onpick={panel.pickFromCard}
  />{/snippet}
{#snippet launcher()}<SidePanelLauncher
    items={panel.items}
    label={t("Abrir nesta sala")}
    active={panel.shown}
    onpick={panel.pickFromLauncher}
    onclose={panel.close}
  />{/snippet}
{#snippet panelHeader()}<SidePanelHeader panel={panel.bar} {t} />{/snippet}
{#snippet threadBarRow()}<div
    aria-hidden="true"
    data-phone-thread-bar-space
    class={PHONE_THREAD_BAR_SPACE}
  ></div>{/snippet}
{#snippet phoneBarRow()}{#if read.view}<PhoneBarHere
      {scene}
      view={read.view}
    />{/if}{/snippet}
{#snippet panes()}{#if read.view}
    <DocumentPanes {scene} view={read.view} />
  {/if}{/snippet}
<RoomLayout
  controller={room.layout}
  stage={call.staged ? stage : undefined}
  stageOnly={call.chatHidden}
  labels={scene.labels}
  noSidebar={kind.noSidebar}
  idle={panel.any ? idle : undefined}
  panelHeader={panel.any ? panelHeader : undefined}
  launcher={read.view && panel.launcher ? launcher : undefined}
  onChatSurface={room.owner.attachChat}
  onCells={oncells}
  tabbar={kind.threadBarSpace && !writing.bar ? threadBarRow : undefined}
  phoneBar={phoneBar()}
  documentPane={panes}
>
  {#snippet sidebar()}{#if read.view}<SidebarHere
        {scene}
        view={read.view}
      />{/if}{/snippet}
  {#snippet header()}<HeaderHere {scene} />{/snippet}
  <!-- No strip under the bar in the sheet (Gimenes #6117): the ⋮ switches panes, ← closes the sheet. -->
  {#snippet peek()}{/snippet}
  {#snippet attention()}{#if read.view}
      <Attention {scene} view={read.view} />
    {/if}{/snippet}
  {#snippet chat()}{#if read.view}
      <ChatHere view={read.view} />
    {/if}{/snippet}
  {#snippet focusPeek()}<ReplyPeek
      view={read.view}
      me={kind.me?.email}
      onopen={way.showChat}
    />{/snippet}
  {#snippet composer()}{#if read.view?.composer}
      <ComposerHere {scene} view={read.view} composer={read.view.composer} />
    {/if}{/snippet}
  <!-- Desktop: the panel is a column with its own header (SidePanelHeader: chips, "+", expand, ◫). -->
  {#snippet documentToolbar()}{/snippet}
</RoomLayout>
<RoomViewer {room} view={read.view} />
{#if read.view}<RoomDialogs {scene} view={read.view} />{/if}
