<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import { teamWide } from "../../room-layout/teamWide";
  import { memberGroups, type PeopleRoom } from "../model";
  import MemberCards from "./MemberCards.svelte";

  /** The pane beside the chat, like Discord's member list: Online / Offline / Invited with counts. */
  let {
    room,
    hideSelf = false,
    t,
    member,
  }: {
    room: PeopleRoom;
    hideSelf?: boolean;
    t: ChatBridge["t"];
    /** One person's row. */
    member: Snippet<[string]>;
  } = $props();
  const groups = $derived(memberGroups(room, hideSelf, t));
</script>

{#each groups as group (group.key)}<h4
    data-member-group={group.key}
    class="m-0 px-2 pt-4 pb-1 text-xs font-semibold text-muted-foreground first-of-type:pt-1"
  >
    {group.title} — {group.list.length}
  </h4>
  {#if $teamWide === "b"}<MemberCards
      list={group.list}
      me={room.me}
      {member}
    />{:else}{#each group.list as email (email)}{@render member(
        email,
      )}{/each}{/if}{/each}
