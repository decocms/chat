<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { Invite } from "./invite.svelte";
  import PersonFace from "../PersonFace.svelte";
  import { removePersonText } from "../words";

  /** One picked email; red, with the reason as its title, when it can't be invited. */
  let {
    email,
    issue,
    invite,
  }: { email: string; issue: string | null; invite: Invite } = $props();
  const remove = () => invite.drop(email);
</script>

<span
  data-invite-chip={email}
  data-invite-chip-issue={issue ? "" : undefined}
  title={issue || email}
  class={cn(
    "inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-muted pr-1 pl-0.5 text-[0.8125rem]",
    issue && "bg-destructive/10 text-destructive-text",
  )}
  ><PersonFace {email} version={invite.avatarVersion} class="size-5.5" /><span
    class="truncate"
    >{invite.friends.includes(email) ? invite.label(email) : email}</span
  ><button
    type="button"
    aria-label={removePersonText(email, invite.t)}
    disabled={invite.sending}
    class="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground hover:bg-border hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid disabled:cursor-not-allowed"
    onclick={remove}><Icon icon="x" class="size-3" /></button
  ></span
>
