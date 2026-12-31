<script lang="ts">
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import MemberRow from "./MemberRow.svelte";
  import { invitedTo, joinedPeople } from "./model";
  import type { Panel } from "./panel.svelte";
  import type { PeopleState } from "./session";

  /** The sidebar's list: everyone in the room, then who was invited. */
  let { panel, view }: { panel: Panel; view: PeopleState } = $props();
  const joined = $derived(
    joinedPeople(panel.props.room, panel.props.hideSelf ?? false),
  );
  const invited = $derived(invitedTo(panel.props.room));
</script>

{#each joined as email (email)}<MemberRow {email} {panel} {view} />{/each}
{#if invited.length}<SectionHeader
    title={panel.props.vb.t("Convidados")}
    level={4}
  />
  {#each invited as email (email)}<MemberRow
      {email}
      {panel}
      {view}
    />{/each}{/if}
