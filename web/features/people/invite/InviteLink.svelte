<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { companyDomain, inOrgRoom } from "../access";
  import type { Invite } from "./invite.svelte";
  import OpenToCompany from "../OpenToCompany.svelte";
  import OpenToOrg from "../OpenToOrg.svelte";

  /** "Ou mande o link da sala", and who may walk in with it (never in a Sala privada). */
  let { invite }: { invite: Invite } = $props();
  const t = $derived(invite.t);
  const domain = $derived(invite.private ? null : companyDomain(invite.room));
  const copy = () => void invite.copyLink();
</script>

<div>
  <p
    class="m-0 mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"
  >
    <Icon icon="link-01" size={14} />{t("Ou mande o link da sala")}
  </p>
  <div
    class="flex items-center gap-2 rounded-lg border border-border bg-muted py-1 pr-1 pl-3"
  >
    <code
      data-invite-link
      class="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground"
      >{invite.link}</code
    >
    <Button variant="secondary" size="xs" data-invite-copy-link onclick={copy}
      ><Icon icon={invite.linkCopied ? "check" : "copy-01"} />{invite.linkCopied
        ? t("Copiado!")
        : t("Copiar link")}</Button
    >
  </div>
  {#if domain}<OpenToCompany
      roomId={invite.room.id}
      {domain}
      {t}
      explain
      class="mt-2 px-0.5"
    />{/if}
  {#if !invite.private && inOrgRoom(invite.room)}<OpenToOrg
      roomId={invite.room.id}
      {t}
      explain
      class="mt-2 px-0.5"
    />{/if}
</div>
