<script lang="ts">
  import Badge from "../../../lib/studio/Badge.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { Invite } from "./invite.svelte";
  import { canRemove, hasDeclined } from "../model";
  import type { PeopleState } from "../session";
  import { cancelInviteText } from "./words";

  /** An invite's answer so far, and copiar / reenviar / cancelar behind the row's hover. */
  let {
    email,
    view,
    invite,
  }: { email: string; view: PeopleState; invite: Invite } = $props();
  const t = $derived(invite.t);
  const declined = $derived(hasDeclined(invite.room, email));
  const busy = $derived(!!view.pending[email]);
  const copied = () =>
    view.clipboard?.email === email && view.clipboard.status === "copied";
  const copy = () => invite.copy(email);
  const resend = () => invite.resend(email);
  const askToCancel = () => invite.askToCancel(email);
</script>

<Badge
  variant="muted"
  data-invite-state={declined ? "declined" : "waiting"}
  class={declined ? "text-destructive-text" : undefined}
  >{declined ? t("recusou") : t("aguardando")}</Badge
>
<span
  class="hidden items-center gap-0.5 group-hover/invite:inline-flex group-focus-within/invite:inline-flex [@media(hover:none)]:inline-flex"
>
  {#if !declined && !invite.private}<Button
      variant="ghost"
      size="xs"
      class="px-1.5"
      data-copyinv={email}
      title={t(
        "Copiar a mensagem de convite (link da sala + setup do agent) para mandar no WhatsApp",
      )}
      onclick={copy}>{copied() ? t("copiado!") : t("copiar")}</Button
    ><Button
      variant="ghost"
      size="xs"
      class="px-1.5"
      data-resend={email}
      disabled={busy}
      aria-busy={busy || undefined}
      onclick={resend}
      >{#if view.pending[email] === "resend"}<Spinner size="xs" />{/if}{t(
        "reenviar",
      )}</Button
    >{/if}
  {#if canRemove(invite.room, email)}<IconButton
      variant="ghost-destructive"
      size="icon-xs"
      data-remove={email}
      label={cancelInviteText(email, t)}
      disabled={busy}
      onclick={askToCancel}><Icon icon="x" /></IconButton
    >{/if}
</span>
