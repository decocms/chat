<script lang="ts">
  import People from "../people/People.svelte";
  import PinnedItems from "../pins/PinnedItems.svelte";
  import AgentPresenceRows from "../room-sidebar/AgentPresenceRows.svelte";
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
  }: {
    part: "pins" | "people";
    sidebar: SidebarProps;
    /** Desktop: the pane beside the chat, laid out like a member list. */
    members?: boolean;
    /** Equipe: your own agents under your name, with their switches and "Conectar agent" (RoomScene). */
    mine?: Snippet;
  } = $props();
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
    {#snippet agents(
      email: string,
    )}{#if mine && email === sidebar.room.me}{@render mine()}{:else}<AgentPresenceRows
          presence={sidebar.presence ?? { agents: [], sandboxes: [] }}
          {email}
          me={sidebar.room.me}
          t={sidebar.vb.t}
          name={sidebar.vb.name}
          ago={sidebar.vb.ago}
          locale={sidebar.locale}
          surface={members ? "background" : "sidebar"}
          large={members}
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
      onopen={sidebar.appNavigation?.controller.callbacks.connect}
      {members}
    />{/if}
</div>
