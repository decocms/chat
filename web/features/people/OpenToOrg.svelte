<script lang="ts">
  import { errorText } from "../snackbar/errors";
  import { onDestroy, untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import { useRoomOrg } from "./roomOrg";
  /** "Aberta para membros da <organização>": a room of a deco organization opens to that organization's members, who
   *  then join with one click. Shown only to a member of that organization (the server names it only for them). A
   *  main room is always open: its switch is on and fixed. Beside "Aberta pra @<domain>" (OpenToCompany). */
  let {
    roomId,
    t,
    explain = false,
    class: className,
  }: {
    roomId: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    /** The invite modal: a line under the label says what the switch does. */
    explain?: boolean;
    class?: string;
  } = $props();
  const org = useRoomOrg(untrack(() => roomId));
  const orgState = org.state;
  onDestroy(() => org.release());
</script>

{#if $orgState.loaded && $orgState.orgId && $orgState.orgName}<div
    data-room-org-open={$orgState.orgOpen ? "open" : "private"}
    class={className}
  >
    <label class="flex min-h-10 cursor-pointer items-center gap-2">
      <Icon icon="users-01" size={16} class="shrink-0 text-muted-foreground" />
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate"
          >{t("Aberta para membros da {org}", { org: $orgState.orgName })}</span
        >
        {#if explain || $orgState.orgMain}<span
            data-room-org-open-explain
            class="text-xs text-muted-foreground"
            >{$orgState.orgMain
              ? t("A sala principal da organização fica sempre aberta.")
              : $orgState.orgOpen
                ? t("Quem é da {org} entra direto pelo link.", {
                    org: $orgState.orgName,
                  })
                : t(
                    "Quem abrir o link pede pra entrar e alguém da sala libera.",
                  )}</span
          >{/if}
      </span>
      <Switch
        checked={$orgState.orgOpen}
        disabled={$orgState.busy || $orgState.orgMain}
        aria-busy={$orgState.busy || undefined}
        onCheckedChange={(open) => void org.setOrgOpen(open)}
      />
    </label>
    {#if $orgState.error}<p
        role="alert"
        class="m-0 pb-2 text-xs text-destructive-text"
      >
        {t(
          errorText($orgState.error, "Não deu para mudar quem entra na sala."),
        )}
      </p>{/if}
  </div>{/if}
