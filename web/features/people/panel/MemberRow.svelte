<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import {
    canRemove,
    hasDeclined,
    isHere,
    isInvited,
    type PersonToRemove,
  } from "../model";
  import type { PeoplePanelProps } from "../PeoplePanel.svelte";
  import PersonFace from "../PersonFace.svelte";
  import type { PeopleState } from "../session";
  import { memberRow } from "./look";
  import MemberFace from "./MemberFace.svelte";
  import MemberInvite from "./MemberInvite.svelte";
  import MemberMenu from "./MemberMenu.svelte";
  import MemberName from "./MemberName.svelte";
  import MemberRemove from "./MemberRemove.svelte";
  import SelfAgents from "./SelfAgents.svelte";
  import type { Opening } from "./opening.svelte";
  import type { PanelRequests } from "./requests.svelte";

  /** One person: their face, name, agents' chip and actions, then their agents under it. */
  const props: PeoplePanelProps & {
    email: string;
    view: PeopleState;
    requests: PanelRequests;
    opening: Opening;
    onremove: (person: PersonToRemove, button: HTMLElement) => void;
  } = $props();
  const email = $derived(props.email);
  const pending = $derived(isInvited(props.room, email));
  const here = () => isHere(props.room, email);
  const label = () => props.room.names?.[email] || props.vb.name(email);
  const busy = () => !!props.view.pending[email];
  const removable = () => canRemove(props.room, email);
  /** Your own row in the members pane opens your agents: SelfAgents stretches over it, under the other controls. */
  const self = $derived(
    !!props.members && !!props.onself && email === props.room.me,
  );
  const hasMenu = () =>
    email !== props.room.me && (!!props.onopen || removable());
  const open = () => void props.opening.open(email);
  const remove = (button: HTMLElement) =>
    props.onremove({ email, action: "remove" }, button);
</script>

<div
  class={cn(
    memberRow,
    props.members && "h-11 gap-3",
    self && "relative isolate",
    !here() &&
      (props.members
        ? "opacity-50 hover:opacity-100"
        : "text-muted-foreground"),
  )}
  data-person={email}
  data-self-row={self ? "" : undefined}
>
  {#if pending}<span class="flex shrink-0"
      ><PersonFace
        {email}
        version={props.vb.avatarVersion}
        class={props.members ? "size-8" : "size-5"}
      /></span
    >{:else}<MemberFace
      {email}
      label={label()}
      here={here()}
      members={props.members}
      vb={props.vb}
    />{/if}
  <MemberName
    {email}
    label={label()}
    members={props.members}
    you={email === props.room.me ? props.you : undefined}
    under={self}
    t={props.vb.t}
    opening={props.opening.person === email}
    onopen={props.onopen && !pending ? open : undefined}
  />
  {#if self}<SelfAgents
      kind="hint"
      label={props.selfHint}
      onopen={props.onself}
    />{/if}
  {@render props.marks?.(email)}
  {#if self}<SelfAgents
      kind="chevron"
      label={props.selfHint}
      onopen={props.onself}
    />{/if}
  {#if pending}<MemberInvite
      {email}
      declined={hasDeclined(props.room, email)}
      busy={busy()}
      t={props.vb.t}
      oncopy={props.requests.copyInvite}
      onresend={props.requests.resend}
    />{/if}
  {#if props.members && !pending && props.phone}{#if hasMenu()}<MemberMenu
        {email}
        label={label()}
        removable={removable()}
        busy={busy()}
        t={props.vb.t}
        onopen={props.onopen && open}
        onremove={remove}
      />{/if}{:else}<MemberRemove
      {email}
      kind={pending ? "invite" : props.members ? "member" : "person"}
      removable={removable()}
      busy={busy()}
      t={props.vb.t}
      onremove={remove}
    />{/if}
</div>
{@render props.agents?.(email)}
