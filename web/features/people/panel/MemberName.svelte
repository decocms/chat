<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { cn } from "../../../lib/studio/cn";
  import { openChatText } from "./words";

  /** A person's name, a link to your DM with them, their email under it, and "você" on yours. */
  let {
    email,
    label,
    members = false,
    you,
    under = false,
    t,
    opening = false,
    onopen,
  }: {
    email: string;
    label: string;
    members?: boolean;
    /** The word after your own name. */
    you?: string;
    /** A button is stretched under this text (SelfAgents): the text lets the click through. */
    under?: boolean;
    t: ChatBridge["t"];
    /** Your DM with them is opening. */
    opening?: boolean;
    /** Opens it. None: the name is only text. */
    onopen?: () => void;
  } = $props();
  const through = () => under && "pointer-events-none";
</script>

<span class={cn("flex min-w-0 flex-col", !members && "flex-1", through())}
  >{#if onopen}<button
      type="button"
      data-open-dm={email}
      title={email}
      aria-label={openChatText(label, t)}
      aria-busy={opening}
      class={cn(
        "min-w-0 flex-1 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-left font-sans text-sm leading-5 text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        members && "text-[0.9375rem]",
        under && "pointer-events-auto",
      )}
      onclick={onopen}>{label}</button
    >{:else}<span
      class={cn("min-w-0 flex-1 truncate", members && "text-[0.9375rem]")}
      title={email}>{label}</span
    >{/if}{#if label !== email}<!-- The email is the identity: anyone can set any name and photo (Gui #7256). In the members pane it shows on hover or focus only (Pamela, mock v3). --><span
      class={cn(
        "block truncate text-xs text-muted-foreground",
        members &&
          "hidden group-hover/member:block group-focus-within/member:block",
      )}
      data-person-email>{email}</span
    >{/if}</span
>{#if members && you}<span
    data-person-you
    class={cn("-ml-1 shrink-0 text-xs text-muted-foreground", through())}
    >{you}</span
  >{/if}{#if members}<span class={cn("flex-1", through())}></span>{/if}
