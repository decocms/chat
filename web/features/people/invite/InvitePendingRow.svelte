<script lang="ts">
  import type { Invite } from "./invite.svelte";
  import InviteCancel from "./InviteCancel.svelte";
  import InvitePendingActions from "./InvitePendingActions.svelte";
  import PersonFace from "../PersonFace.svelte";
  import type { PeopleState } from "../session";
  import { issueText } from "../words";

  /** One invite that waits: who, its actions, and why the last one failed. */
  let {
    email,
    view,
    invite,
  }: { email: string; view: PeopleState; invite: Invite } = $props();
  const issue = $derived(view.issues[email]);
  const notCopied = $derived(
    view.clipboard?.email === email && view.clipboard.status === "failed",
  );
</script>

<div
  data-invite-row={email}
  class="group/invite flex min-h-10 items-center gap-2.5 rounded-lg pr-1 pl-0.5 hover:bg-accent focus-within:bg-accent"
>
  <PersonFace {email} version={invite.avatarVersion} />
  <span class="min-w-0 flex-1">
    <span class="block truncate">{invite.label(email)}</span>
    {#if invite.named(email)}<span
        class="block truncate text-xs text-muted-foreground">{email}</span
      >{/if}
  </span>
  {#if invite.confirming === email}<InviteCancel
      {email}
      busy={!!view.pending[email]}
      {invite}
    />{:else}<InvitePendingActions {email} {view} {invite} />{/if}
</div>
{#if issue}<p
    role="alert"
    class="m-0 px-1 pb-1 text-xs break-words text-destructive-text"
  >
    {issueText(issue, "Convite não enviado.", invite.t)}
  </p>{/if}
{#if notCopied}<p
    role="alert"
    class="m-0 px-1 pb-1 text-xs text-destructive-text"
  >
    {invite.t("Não deu para copiar.")}
  </p>{/if}
