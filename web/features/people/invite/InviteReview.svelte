<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Invite } from "./invite.svelte";
  import PersonFace from "../PersonFace.svelte";
  import { historyText, typeNameText } from "./words";

  /** A Sala privada's step before the send: who will read the whole history, and the room's name to confirm it. */
  let { invite }: { invite: Invite } = $props();
  const ids = $props.id();
  const { t, label, named } = $derived(invite);
  const confirmOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    invite.confirmName();
  };
</script>

<div data-private-invite-confirm class="flex flex-col gap-3">
  <div
    role="alert"
    class="flex gap-2.5 rounded-lg bg-warning/10 px-3 py-2.5 text-foreground"
  >
    <Icon
      icon="alert-triangle"
      size={16}
      class="mt-0.5 shrink-0 text-warning"
    />
    <div class="min-w-0">
      <p class="m-0 font-medium">
        {historyText(invite.ready, label, t)}
      </p>
      <p class="m-0 text-muted-foreground">
        {t(
          "Mensagens, threads, doc e arquivos, desde o começo. Todos na sala veem quem entrou e quem convidou.",
        )}
      </p>
    </div>
  </div>
  <ul class="m-0 flex list-none flex-col gap-1 p-0" data-private-invite-people>
    {#each invite.ready as email (email)}<li
        class="flex min-h-9 items-center gap-2.5"
      >
        <PersonFace {email} version={invite.avatarVersion} /><span
          class="min-w-0 flex-1 truncate">{label(email)}</span
        >{#if named(email)}<span class="truncate text-xs text-muted-foreground"
            >{email}</span
          >{/if}
      </li>{/each}
  </ul>
  <div>
    <label
      id={`${ids}-label`}
      for={`${ids}-name`}
      class="mb-1.5 block text-xs font-semibold text-muted-foreground"
      >{typeNameText(invite.room, t)}</label
    >
    <input
      {@attach invite.nameField}
      bind:value={invite.typedName}
      id={`${ids}-name`}
      aria-labelledby={`${ids}-label`}
      data-private-invite-name
      type="text"
      autocomplete="off"
      spellcheck={false}
      disabled={invite.sending}
      class="h-9 w-full rounded-lg border border-input bg-card px-3 font-sans text-sm text-foreground outline-none placeholder:text-subtle-foreground focus:border-foreground focus:ring-3 focus:ring-foreground/10"
      onkeydown={confirmOnEnter}
    />
  </div>
</div>
