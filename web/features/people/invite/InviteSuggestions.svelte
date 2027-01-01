<script lang="ts">
  import type { Invite } from "./invite.svelte";
  import InviteSuggestion from "./InviteSuggestion.svelte";
  import { nobodyText } from "./words";

  /** The list under the invite field: people you share rooms with, or the typed email. */
  let { ids, invite }: { ids: string; invite: Invite } = $props();
</script>

<div
  id={`${ids}-list`}
  role="listbox"
  data-invite-suggestions
  class="absolute inset-x-0 top-full z-10 mt-1 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
>
  {#each invite.options as option, index (option.email)}<InviteSuggestion
      id={`${ids}-opt-${index}`}
      {option}
      selected={index === invite.active}
      {invite}
    />{:else}<div
      class="px-2 py-2 text-sm text-muted-foreground"
      data-invite-empty
    >
      {nobodyText(invite.query.trim(), invite.t)}
      <span class="block text-xs"
        >{invite.t(
          "Digite o email completo para convidar quem ainda não usa o deco.chat.",
        )}</span
      >
    </div>{/each}
</div>
