<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { Invite } from "./invite.svelte";

  /** In the row of an invite that waits: "Cancelar convite" or "Manter". */
  let {
    email,
    busy,
    invite,
  }: { email: string; busy: boolean; invite: Invite } = $props();
  const cancel = () => void invite.cancel(email);
</script>

<Button
  variant="destructive"
  size="xs"
  data-invite-cancel-confirm={email}
  disabled={busy}
  aria-busy={busy || undefined}
  onclick={cancel}
  >{#if busy}<Spinner size="xs" />{/if}{invite.t("Cancelar convite")}</Button
>
<Button variant="ghost" size="xs" disabled={busy} onclick={invite.keep}
  >{invite.t("Manter")}</Button
>
