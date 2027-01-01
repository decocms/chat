<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { PeopleRequest } from "./api";
  import type { PeopleRoom } from "./model";

  export type PeoplePanelProps = {
    room: PeopleRoom;
    friends?: string[];
    vb: {
      t: ChatBridge["t"];
      name: (email: string) => string;
      ago: (ts: number) => string;
      avatarVersion: (email: string) => number | null | undefined;
      /** The room's notice at the foot of the screen ("Convite enviado"). */
      notice?: (text: string) => void;
    };
    /** Under a person's row (the sidebar: their agents; Equipe: "Adicionar agent" under yours). */
    agents?: Snippet<[string]>;
    /** On the right of a person's row (Equipe): their agents' chip (AgentMarks). */
    marks?: Snippet<[string]>;
    /** The word after your own name in the members pane ("você"). */
    you?: string;
    /** The members pane: a click or tap on your own row opens your agents with their switches (`anchor`: the row). */
    onself?: (anchor: HTMLElement) => void;
    /** The short hint on your row's hover ("Seus agents"). */
    selfHint?: string;
    request?: PeopleRequest;
    /** Desktop sidebar: you sit at its foot, not in the list. */
    hideSelf?: boolean;
    /** Opens your DM with this person (the app's `connect`): their name is a link to it. */
    onopen?: (email: string) => Promise<unknown>;
    /** The pane beside the chat, like Discord's member list: Online / Offline / Invited with counts, bigger
     * faces, offline people dimmed. */
    members?: boolean;
    /** A phone (members pane): ⋮ on each row with "Abrir conversa" and "Remover da sala". */
    phone?: boolean;
  };
</script>

<script lang="ts">
  import { closedRoom, isSmartInboxId } from "../../../shared/dm";
  import BotsSection from "../hooks/BotsSection.svelte";
  import InviteDialog from "./InviteDialog.svelte";
  import { joinedPeople } from "./model";
  import AccessRequests from "./panel/AccessRequests.svelte";
  import MemberGroups from "./panel/MemberGroups.svelte";
  import MemberList from "./panel/MemberList.svelte";
  import MemberRow from "./panel/MemberRow.svelte";
  import { createOpening } from "./panel/opening.svelte";
  import PeopleEmpty from "./panel/PeopleEmpty.svelte";
  import PeopleInvite from "./panel/PeopleInvite.svelte";
  import PeopleOutcomes from "./panel/PeopleOutcomes.svelte";
  import { createRemoval } from "./panel/removal.svelte";
  import RemovePerson from "./panel/RemovePerson.svelte";
  import { createPanelRequests } from "./panel/requests.svelte";
  import WhoMayEnter from "./panel/WhoMayEnter.svelte";

  /** "Equipe": who is in the room, who was invited, who asks to enter, and who may walk in. */
  const props: PeoplePanelProps = $props();
  const requests = createPanelRequests(() => props);
  const requestState = requests.state;
  const view = $derived($requestState);
  let root: HTMLElement | null = null;
  const removal = createRemoval(
    () => props.room,
    requests,
    () => root,
  );
  const opening = createOpening(() => props.onopen);
  const joined = $derived(joinedPeople(props.room, props.hideSelf ?? false));
  /** A smart Inbox is only for its owner: nobody to invite. */
  const solo = $derived(isSmartInboxId(props.room.id));

  // "Convidar pessoas" opens the invite modal (Discord's pattern, Pamela, thread 9fea5a73).
  let inviting = $state.raw(false);
  let toggle: HTMLButtonElement | null = null;
  const invite = (event: MouseEvent) => {
    if (event.currentTarget instanceof HTMLButtonElement)
      toggle = event.currentTarget;
    inviting = true;
  };
  const afterInvite = () => (toggle?.isConnected ? toggle : root);
</script>

{#snippet member(email: string)}<MemberRow
    {...props}
    {email}
    {view}
    {requests}
    {opening}
    onremove={removal.ask}
  />{/snippet}
<section
  bind:this={root}
  tabindex="-1"
  data-people-panel
  class="@container mt-auto shrink-0 space-y-0.5 font-sans text-sm leading-5 text-sidebar-foreground outline-none"
>
  <AccessRequests
    room={props.room}
    vb={props.vb}
    {view}
    onapprove={requests.approve}
    onrefuse={removal.ask}
  />
  {#if !solo}<PeopleInvite
      room={props.room}
      members={props.members}
      t={props.vb.t}
      oninvite={invite}
    />{/if}
  {#if props.members}<MemberGroups
      room={props.room}
      hideSelf={props.hideSelf}
      t={props.vb.t}
      {member}
    />{:else}<MemberList
      {joined}
      room={props.room}
      t={props.vb.t}
      {member}
    />{/if}
  {#if !solo && !joined.length}<PeopleEmpty
      t={props.vb.t}
      oninvite={invite}
    />{/if}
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
  bind:open={inviting}
  room={props.room}
  friends={props.friends}
  vb={props.vb}
  request={props.request}
  returnFocus={afterInvite}
/>
<RemovePerson room={props.room} {removal} {view} t={props.vb.t} />
