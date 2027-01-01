<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Badge from "../../../lib/studio/Badge.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { cn } from "../../../lib/studio/cn";
  import { quietAction } from "./look";

  /** On the row of someone invited: their answer so far, and copiar / reenviar while it waits. */
  let {
    email,
    declined,
    busy,
    t,
    oncopy,
    onresend,
  }: {
    email: string;
    /** They said no. */
    declined: boolean;
    busy: boolean;
    t: ChatBridge["t"];
    oncopy: (email: string) => void;
    onresend: (email: string) => void;
  } = $props();
  const copy = () => oncopy(email);
  const resend = () => onresend(email);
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
