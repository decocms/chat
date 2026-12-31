<script lang="ts">
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import { cn } from "../../lib/studio/cn";
  import { quietAction } from "./look";
  import { hasDeclined } from "./model";
  import type { Panel } from "./panel.svelte";

  /** On the row of someone invited: their answer so far, and copiar / reenviar while it waits. */
  let { email, busy, panel }: { email: string; busy: boolean; panel: Panel } =
    $props();
  const t = $derived(panel.props.vb.t);
  const declined = $derived(hasDeclined(panel.props.room, email));
  const copy = () => panel.copyInvite(email);
  const resend = () => panel.resend(email);
</script>

<Badge
  variant="muted"
  data-invite-state={declined ? "declined" : "waiting"}
  title={declined
    ? t("Recusou o convite")
    : t("Convidada(o), ainda não respondeu")}
  >{declined ? t("recusou") : t("aguardando")}</Badge
>
{#if !declined}<Button
    variant="ghost"
    size="xs"
    class={cn(quietAction, "px-1.5")}
    data-copyinv={email}
    title={t(
      "Copiar a mensagem de convite (link da sala + setup do agent) para mandar no WhatsApp",
    )}
    onclick={copy}>{t("copiar")}</Button
  >
  <Button
    variant="ghost"
    size="xs"
    class={cn(quietAction, "px-1.5")}
    data-resend={email}
    disabled={busy}
    onclick={resend}>{t("reenviar")}</Button
  >{/if}
