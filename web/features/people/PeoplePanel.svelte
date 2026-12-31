<script lang="ts">
  import { closedRoom, isSmartInboxId } from "../../../shared/dm";
  import BotsSection from "../hooks/BotsSection.svelte";
  import AccessRequests from "./AccessRequests.svelte";
  import InviteDialog from "./InviteDialog.svelte";
  import MemberGroups from "./MemberGroups.svelte";
  import MemberList from "./MemberList.svelte";
  import { joinedPeople } from "./model";
  import { createPeoplePanel } from "./panel.svelte";
  import PeopleEmpty from "./PeopleEmpty.svelte";
  import PeopleInvite from "./PeopleInvite.svelte";
  import PeopleOutcomes from "./PeopleOutcomes.svelte";
  import RemovePerson from "./RemovePerson.svelte";
  import type { PeoplePanelProps } from "./types";
  import WhoMayEnter from "./WhoMayEnter.svelte";

  /** "Equipe": who is in the room, who was invited, who asks to enter, and who may walk in. */
  const props: PeoplePanelProps = $props();
  const panel = createPeoplePanel(() => props);
  const outcome = panel.session;
  const view = $derived($outcome);
  /** A smart Inbox is only for its owner: nobody to invite. */
  const solo = $derived(isSmartInboxId(props.room.id));
  const alone = $derived(
    !solo && !joinedPeople(props.room, props.hideSelf ?? false).length,
  );
</script>

<section
  {@attach panel.root}
  tabindex="-1"
  data-people-panel
  class="@container mt-auto shrink-0 space-y-0.5 font-sans text-sm leading-5 text-sidebar-foreground outline-none"
>
  <AccessRequests {panel} {view} />
  {#if !solo}<PeopleInvite {panel} />{/if}
  {#if props.members}<MemberGroups {panel} {view} />{:else}<MemberList
      {panel}
      {view}
    />{/if}
  {#if alone}<PeopleEmpty {panel} />{/if}
  {#if !props.members}<WhoMayEnter
      room={props.room}
      t={props.vb.t}
      class="px-2 pt-3"
    />{/if}
  {#if !closedRoom(props.room.id)}<BotsSection
      roomId={props.room.id}
      t={props.vb.t}
    />{/if}
  <PeopleOutcomes {view} vb={props.vb} />
</section>
<InviteDialog
  bind:open={panel.inviting}
  room={props.room}
  friends={props.friends}
  vb={props.vb}
  request={props.request}
  returnFocus={panel.afterInvite}
/>
<RemovePerson {panel} {view} />
