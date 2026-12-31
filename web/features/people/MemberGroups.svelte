<script lang="ts">
  import { teamWide } from "../room-layout/teamWide";
  import MemberCards from "./MemberCards.svelte";
  import MemberRow from "./MemberRow.svelte";
  import { memberGroups } from "./model";
  import type { Panel } from "./panel.svelte";
  import type { PeopleState } from "./session";

  /** The pane beside the chat, like Discord's member list: Online / Offline / Invited with counts. */
  let { panel, view }: { panel: Panel; view: PeopleState } = $props();
  const groups = $derived(
    memberGroups(
      panel.props.room,
      panel.props.hideSelf ?? false,
      panel.props.vb.t,
    ),
  );
</script>

{#each groups as group (group.key)}<h4
    data-member-group={group.key}
    class="m-0 px-2 pt-4 pb-1 text-xs font-semibold text-muted-foreground first-of-type:pt-1"
  >
    {group.title} — {group.list.length}
  </h4>
  {#if $teamWide === "b"}<MemberCards
      list={group.list}
      {panel}
      {view}
    />{:else}{#each group.list as email (email)}<MemberRow
        {email}
        {panel}
        {view}
      />{/each}{/if}{/each}
