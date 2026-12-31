<script lang="ts">
  import { on } from "svelte/events";
  import { cn } from "../../lib/studio/cn";
  import { memberRow } from "./look";
  import MemberActions from "./MemberActions.svelte";
  import MemberFace from "./MemberFace.svelte";
  import MemberInvite from "./MemberInvite.svelte";
  import MemberName from "./MemberName.svelte";
  import { isHere, isInvited } from "./model";
  import type { Panel } from "./panel.svelte";
  import PersonFace from "./PersonFace.svelte";
  import SelfAgents from "./SelfAgents.svelte";
  import type { PeopleState } from "./session";

  /** One person: their face, name, agents' chip and actions, then their agents under it. */
  let {
    email,
    panel,
    view,
  }: { email: string; panel: Panel; view: PeopleState } = $props();
  const given = $derived(panel.props);
  const pending = $derived(isInvited(given.room, email));
  const here = () => isHere(given.room, email);
  const self = $derived(
    !!given.members && !!given.onself && email === given.room.me,
  );
  /** Your row opens your agents: the row itself takes the click (its own buttons keep theirs), and the hint or the
   *  chevron is the keyboard's way in. */
  const opensAgents = (row: HTMLElement) =>
    on(row, "click", ({ target }) => {
      const own =
        target instanceof Element &&
        target.closest("button, a, input") &&
        !target.closest("[data-self-agents]");
      if (!own) given.onself?.(row);
    });
</script>

<div
  class={cn(
    memberRow,
    given.members && "h-11 gap-3",
    self && "cursor-pointer",
    !here() &&
      (given.members
        ? "opacity-50 hover:opacity-100"
        : "text-muted-foreground"),
  )}
  data-person={email}
  data-self-row={self ? "" : undefined}
  {@attach self && opensAgents}
>
  {#if pending}<span class="flex shrink-0"
      ><PersonFace
        {email}
        version={given.vb.avatarVersion}
        class={given.members ? "size-8" : "size-5"}
      /></span
    >{:else}<MemberFace {email} here={here()} {panel} />{/if}
  <MemberName {email} {pending} {panel} />
  {#if self}<SelfAgents kind="hint" label={given.selfHint} />{/if}
  {@render given.marks?.(email)}
  {#if self}<SelfAgents kind="chevron" label={given.selfHint} />{/if}
  {#if pending}<MemberInvite
      {email}
      busy={!!view.pending[email]}
      {panel}
    />{/if}
  <MemberActions {email} {pending} busy={!!view.pending[email]} {panel} />
</div>
{@render given.agents?.(email)}
