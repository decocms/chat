<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import type { Panel } from "./panel.svelte";
  import { openChatText } from "./words";

  /** A person's name, a link to your DM with them, their email under it, and "você" on yours. */
  let {
    email,
    pending,
    panel,
  }: { email: string; pending: boolean; panel: Panel } = $props();
  const given = $derived(panel.props);
  const label = $derived(panel.label(email));
  const open = () => void panel.open(email);
</script>

<span class={cn("flex min-w-0 flex-col", !given.members && "flex-1")}
  >{#if given.onopen && !pending}<button
      type="button"
      data-open-dm={email}
      title={email}
      aria-label={openChatText(label, given.vb.t)}
      aria-busy={panel.opening === email}
      class={cn(
        "min-w-0 flex-1 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-left font-sans text-sm leading-5 text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        given.members && "text-[0.9375rem]",
      )}
      onclick={open}>{label}</button
    >{:else}<span
      class={cn("min-w-0 flex-1 truncate", given.members && "text-[0.9375rem]")}
      title={email}>{label}</span
    >{/if}{#if label !== email}<!-- The email is the identity: anyone can set any name and photo (Gui #7256). In the members pane it shows on hover or focus only (Pamela, mock v3). --><span
      class={cn(
        "block truncate text-xs text-muted-foreground",
        given.members &&
          "hidden group-hover/member:block group-focus-within/member:block",
      )}
      data-person-email>{email}</span
    >{/if}</span
>{#if given.members && given.you && email === given.room.me}<span
    data-person-you
    class="-ml-1 shrink-0 text-xs text-muted-foreground">{given.you}</span
  >{/if}{#if given.members}<span class="flex-1"></span>{/if}
