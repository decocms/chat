<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Invite } from "./invite.svelte";
  import InvitePendingRow from "./InvitePendingRow.svelte";
  import { invitedTo } from "../model";
  import { pendingInvitesText } from "./words";

  /** "Convites pendentes": who was invited and is not in yet. */
  let { invite }: { invite: Invite } = $props();
  const session = $derived(invite.session);
  const view = $derived($session);
  const invited = $derived(invitedTo(invite.room));
</script>

<div data-invite-pending>
  <p class="m-0 mb-1.5 text-xs font-semibold text-muted-foreground">
    {pendingInvitesText(invited.length, invite.t)}
  </p>
  {#each invited as email (email)}<InvitePendingRow
      {email}
      {view}
      {invite}
    />{:else}<div
      data-invite-pending-empty
      class="flex items-center gap-2.5 rounded-lg border border-dashed border-border px-3 py-2.5 text-muted-foreground"
    >
      <Icon icon="mail-01" size={16} class="shrink-0" />{invite.t(
        "Nenhum convite pendente. Quem você convidar aparece aqui até aceitar.",
      )}
    </div>{/each}
</div>
