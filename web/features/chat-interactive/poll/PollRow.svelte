<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { PollRow } from "../model";
  import PollVoters from "./PollVoters.svelte";
  import type { Voting } from "./voting.svelte";
  import { votesText } from "./words";

  /** One option of a poll. The vote button stretches over the whole row; the faces sit above it so hovering them opens
   *  the voter list instead of voting. */
  let { row, voting, vb }: { row: PollRow; voting: Voting; vb: ChatBridge } =
    $props();
  const votes = $derived(votesText(row.count, vb.t));
  const vote = (event: MouseEvent) => voting.vote(row.index, event);
</script>

<div
  data-vote-row={row.index}
  class="relative flex min-h-9 w-full items-center gap-2 overflow-hidden rounded-lg border border-solid px-3 py-2 font-sans text-sm transition-colors {row.mine
    ? 'border-brand-purple/60 bg-brand-purple/15 has-[[data-vote]:enabled:hover]:bg-brand-purple/25'
    : 'border-transparent bg-muted has-[[data-vote]:enabled:hover]:bg-secondary-hover'}"
>
  <!-- The fill is a native progress value, since inline styles are not allowed here. --><progress
    aria-hidden="true"
    data-vote-bar
    value={row.percent}
    max="100"
    class="pointer-events-none absolute inset-0 block h-full w-full appearance-none border-0 bg-transparent [&::-moz-progress-bar]:bg-current [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-current {row.mine
      ? 'text-brand-purple/25'
      : 'text-input'}"
  ></progress><button
    type="button"
    data-vote={row.index}
    aria-pressed={row.mine}
    aria-label={`${row.label}: ${votes} (${row.percent}%)`}
    disabled={!voting.canVote || voting.waiting}
    onclick={vote}
    class="absolute inset-0 rounded-lg border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-ring enabled:cursor-pointer disabled:cursor-default"
  ></button>{#if row.winner}<Icon
      icon="trophy-01"
      size={16}
      class="pointer-events-none relative shrink-0 {row.mine
        ? 'text-brand-purple-text'
        : ''}"
    />{:else if row.mine}<Icon
      icon="check"
      size={16}
      class="pointer-events-none relative shrink-0 text-brand-purple-text"
    />{/if}<span
    class="pointer-events-none relative min-w-0 flex-1 break-words {row.mine
      ? 'font-medium'
      : ''}">{row.label}</span
  >{#if row.voters.length}<PollVoters {row} {votes} {vb} />{/if}<span
    class="pointer-events-none relative shrink-0 text-xs tabular-nums {row.mine
      ? 'font-semibold text-brand-purple-text'
      : 'text-muted-foreground'}">{row.percent}%</span
  >
</div>
