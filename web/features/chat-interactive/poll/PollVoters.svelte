<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import HoverCard from "../../../lib/components/HoverCard.svelte";
  import type { PollRow } from "../model";
  import { votersText } from "./words";

  /** Who voted in an option: up to three faces, and all the names on hover. */
  let { row, votes, vb }: { row: PollRow; votes: string; vb: ChatBridge } =
    $props();
</script>

<HoverCard side="top" delay={400}
  >{#snippet trigger(props)}<button
      {...props}
      type="button"
      data-vote-voters={row.index}
      aria-label={votersText(row.label, vb.t)}
      class="relative z-10 flex cursor-default items-center rounded-full border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-ring"
      ><span class="flex -space-x-1"
        >{#each row.voters.slice(0, 3) as email (email)}<Avatar
            subject={{
              kind: "person",
              email,
              version: vb.avatarVersion(email),
            }}
            size="xs"
            data-avatar="person"
            class="size-[18px] shadow-[0_0_0_1.5px_var(--vb-card)]"
          />{/each}{#if row.voters.length > 3}<span
            data-vote-more
            class="relative flex size-[18px] items-center justify-center rounded-full bg-muted text-[0.5625rem] font-medium tabular-nums text-muted-foreground shadow-[0_0_0_1.5px_var(--vb-card)]"
            >+{row.voters.length - 3}</span
          >{/if}</span
      ></button
    >{/snippet}
  <p class="m-0 mb-3 font-medium">{row.label} · {votes}</p>
  {#each row.voters as email (email)}<div
      data-vote-voter
      class="flex items-center gap-2"
    >
      <Avatar
        subject={{
          kind: "person",
          email,
          version: vb.avatarVersion(email),
        }}
        size="xs"
        data-avatar="person"
      /><span class="min-w-0 flex-1 break-words">{vb.name(email)}</span>
    </div>{/each}
</HoverCard>
