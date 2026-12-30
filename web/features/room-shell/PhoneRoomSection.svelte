<script lang="ts">
  import People from "../people/People.svelte";
  import PinnedItems from "../pins/PinnedItems.svelte";
  import AgentPresenceRows from "../room-sidebar/AgentPresenceRows.svelte";
  import AgentMarks from "../room-sidebar/AgentMarks.svelte";
  import { roomAgentText } from "../agents/roomCopy";
  import type { Snippet } from "svelte";
  import type { SidebarProps } from "../../app/sidebar";
  /**
   * On a phone the thread sheet keeps only threads and rooms: Pinned opens the
   * Files tab and Equipe (people with their agents) closes the Claude tab. Same components and
   * props as the desktop sidebar.
   */
  let {
    part,
    sidebar,
    members = false,
    mine,
    onself,
    phone = false,
  }: {
    part: "pins" | "people";
    sidebar: SidebarProps;
    /** Desktop: the pane beside the chat, laid out like a member list. */
    members?: boolean;
    /** Equipe: under your name, "Adicionar agent" (RoomScene). */
    mine?: Snippet;
    /** Equipe: a click or tap on your row opens your agents with their switches (RoomScene, mock v4). */
    onself?: (anchor: HTMLElement) => void;
    /** A phone: a person's agents open as a bottom sheet, and each row has ⋮ in place of the remove button. */
    phone?: boolean;
  } = $props();
  const lang = $derived(sidebar.locale?.startsWith("en") ? "en" : "pt");
</script>

<div data-phone-room-section={part} class="p-2">
  {#if part === "pins"}<PinnedItems
      room={sidebar.room}
      session={sidebar.pins}
      send={sidebar.send}
      request={sidebar.request}
      onopenfile={sidebar.onopenpinfile}
      onopenapp={sidebar.onopenpinapp}
      activeApp={sidebar.activePinApp}
      t={sidebar.vb.t}
    />{:else}
    <!-- Equipe (members): each person's agents as one chip on the right of their row, and only "Adicionar agent" under
         yours (Pamela, mock "B" v3). The sidebar: the agents' rows under each name. -->
    {#snippet marks(email: string)}<AgentMarks
        presence={sidebar.presence ?? { agents: [], sandboxes: [] }}
        acks={sidebar.room.acks}
        {email}
        me={sidebar.room.me}
        person={sidebar.room.names?.[email] || sidebar.vb.name(email)}
        {lang}
        ago={sidebar.vb.ago}
        {phone}
        onself={email === sidebar.room.me ? onself : undefined}
      />{/snippet}
    {#snippet agents(
      email: string,
    )}{#if mine && email === sidebar.room.me}{@render mine()}{:else if !members}<AgentPresenceRows
          presence={sidebar.presence ?? { agents: [], sandboxes: [] }}
          {email}
          me={sidebar.room.me}
          t={sidebar.vb.t}
          name={sidebar.vb.name}
          ago={sidebar.vb.ago}
          locale={sidebar.locale}
        />{/if}{/snippet}
    <People
      room={sidebar.room}
      friends={sidebar.friends ?? []}
      vb={{
        t: sidebar.vb.t,
        name: sidebar.vb.name,
        ago: sidebar.vb.ago,
        avatarVersion: sidebar.vb.avatarVersion,
        notice: sidebar.vb.notice,
      }}
      {agents}
      marks={members ? marks : undefined}
      you={members ? sidebar.vb.t("você") : undefined}
      onself={members ? onself : undefined}
      selfHint={roomAgentText(lang, "footAgents")}
      onopen={sidebar.appNavigation?.controller.callbacks.connect}
      {members}
      {phone}
    />{/if}
</div>
