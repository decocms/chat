<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import type { Invite } from "./invite.svelte";
  import InviteChip from "./InviteChip.svelte";
  import InviteSuggestions from "./InviteSuggestions.svelte";
  import { inviteHint } from "./words";

  /** "Pessoas": the picked emails as chips, the input, its suggestions and the line under it. */
  let { invite }: { invite: Invite } = $props();
  const ids = $props.id();
  const t = $derived(invite.t);
  const bad = $derived(invite.picked.some((person) => person.issue));
</script>

<div>
  <label
    id={`${ids}-label`}
    for={`${ids}-q`}
    class="mb-1.5 block text-xs font-semibold text-muted-foreground"
    >{t("Pessoas")}</label
  >
  <div class="relative">
    <div
      data-invite-field
      class={cn(
        "relative isolate flex min-h-11 cursor-text flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5 transition-[border-color,box-shadow] focus-within:border-foreground focus-within:ring-3 focus-within:ring-foreground/10",
        bad && "border-destructive focus-within:border-destructive",
      )}
    >
      <!-- Under the chips: a press beside them goes to the input, a press on one does not. -->
      <label
        for={`${ids}-q`}
        aria-hidden="true"
        class="absolute -inset-px -z-1 cursor-text rounded-lg"
      ></label>
      {#each invite.picked as person (person.email)}<InviteChip
          {...person}
          {invite}
        />{/each}
      <input
        {@attach invite.field}
        bind:value={invite.query}
        id={`${ids}-q`}
        aria-labelledby={`${ids}-label`}
        data-invite-input
        type="text"
        inputmode="email"
        placeholder={invite.picked.length
          ? ""
          : t("Nome ou email — separe vários com vírgula")}
        autocomplete="off"
        autocapitalize="none"
        spellcheck={false}
        role="combobox"
        aria-expanded={invite.listOpen}
        aria-controls={`${ids}-list`}
        aria-activedescendant={invite.listOpen && invite.options[invite.active]
          ? `${ids}-opt-${invite.active}`
          : undefined}
        disabled={invite.sending}
        class="h-7 min-w-36 flex-1 border-0 bg-transparent px-1 font-sans text-sm text-foreground outline-none placeholder:text-subtle-foreground"
        oninput={invite.typing}
        onkeydown={invite.key}
        onblur={invite.closeList}
      />
    </div>
    {#if invite.listOpen}<InviteSuggestions {ids} {invite} />{/if}
  </div>
  <p
    data-invite-hint
    class={cn(
      "m-0 mt-1.5 text-xs",
      bad ? "text-destructive-text" : "text-muted-foreground",
    )}
  >
    {inviteHint(invite.picked, invite.friends, t)}
  </p>
</div>
