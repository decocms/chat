<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { Invite } from "./invite.svelte";
  import type { InviteOption } from "../model";
  import PersonFace from "../PersonFace.svelte";
  import { inviteByEmailText, suggestionText } from "./words";

  /** One suggestion: a person, or "Convidar <email> por email". A click picks it and the input keeps the focus. */
  let {
    id,
    option,
    selected,
    invite,
  }: {
    id: string;
    option: InviteOption;
    selected: boolean;
    invite: Invite;
  } = $props();
  const pick = (event: MouseEvent) => {
    event.preventDefault();
    invite.choose(option);
  };
</script>

<div
  {id}
  role="option"
  tabindex="-1"
  aria-selected={selected}
  aria-disabled={option.state ? true : undefined}
  data-invite-option={option.email}
  class={cn(
    "flex h-11 items-center gap-2.5 rounded-md px-2",
    option.state
      ? "cursor-default opacity-45"
      : "cursor-pointer aria-selected:bg-accent",
  )}
  onmousedown={pick}
>
  {#if option.typed}<span
      class="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
      ><Icon icon="mail-01" size={14} /></span
    ><span class="min-w-0 flex-1 truncate"
      >{inviteByEmailText(option.email, invite.t)}</span
    >{:else}<PersonFace
      email={option.email}
      version={invite.avatarVersion}
    /><span class="min-w-0 flex-1"
      ><span class="block truncate">{invite.label(option.email)}</span
      >{#if invite.named(option.email)}<span
          class="block truncate text-xs text-muted-foreground"
          >{option.email}</span
        >{/if}</span
    >{/if}
  <span class="ml-auto shrink-0 text-xs text-subtle-foreground"
    >{suggestionText(option, selected, invite.t)}</span
  >
</div>
