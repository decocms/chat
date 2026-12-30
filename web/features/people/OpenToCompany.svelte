<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import { useRoomOrg } from "./roomOrg";
  /** "Aberta pra @<domain>": a member with a company email opens the room to that domain (never a DM). */
  let {
    roomId,
    domain,
    t,
    explain = false,
    class: className,
  }: {
    roomId: string;
    domain: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    /** The invite modal: a line under the label says what the switch does. */
    explain?: boolean;
    class?: string;
  } = $props();
  const org = useRoomOrg(untrack(() => roomId));
  const orgState = org.state;
  onDestroy(() => org.release());
</script>

<div data-room-org={$orgState.org ? "open" : "private"} class={className}>
  <label class="flex min-h-10 cursor-pointer items-center gap-2">
    <Icon icon="users-01" size={16} class="shrink-0 text-muted-foreground" />
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="truncate">{t("Aberta pra @{domain}", { domain })}</span>
      {#if explain}<span
          data-room-org-explain
          class="text-xs text-muted-foreground"
          >{$orgState.org
            ? t(
                "Quem tem email @{domain} entra direto pelo link. Outros pedem pra entrar e alguém da sala libera.",
                { domain },
              )
            : t(
                "Quem abrir o link pede pra entrar e alguém da sala libera.",
              )}</span
        >{/if}
    </span>
    <Switch
      checked={!!$orgState.org}
      disabled={$orgState.busy || !$orgState.loaded}
      aria-busy={$orgState.busy || undefined}
      onCheckedChange={(open) => void org.set(open, domain)}
    />
  </label>
  {#if $orgState.error}<p
      role="alert"
      class="m-0 pb-2 text-xs text-destructive-text"
    >
      {$orgState.error}
    </p>{/if}
</div>
