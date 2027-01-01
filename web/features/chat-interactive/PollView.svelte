<script lang="ts">
  import CardBox from "../../lib/studio/Card.svelte";
  import { countVotes, pollView } from "./model";
  import PollClose from "./poll/PollClose.svelte";
  import PollFoot from "./poll/PollFoot.svelte";
  import PollRow from "./poll/PollRow.svelte";
  import { createVoting, type PollProps } from "./poll/voting.svelte";
  import { votesText } from "./poll/words";

  /** A poll: its question, a row for each option, and its close. */
  const props: PollProps = $props();
  const voting = createVoting(() => props);
  const view = $derived(pollView(props.poll, props.room.me));
</script>

<!-- The same card and top gap (mt-2) as the message's file and thread cards. -->
<CardBox
  size="tile"
  data-poll={props.poll.id}
  class="mt-2 max-w-md font-sans text-sm"
>
  {#snippet child({ props: box })}<section {...box}>
      <header class="flex items-baseline justify-between gap-3">
        <h4
          class="m-0 min-w-0 break-words font-sans text-sm font-medium tracking-normal [font-variation-settings:normal]"
        >
          {props.poll.question}
        </h4>
        <span
          data-poll-votes
          class="shrink-0 text-xs tabular-nums text-muted-foreground"
          >{votesText(countVotes(view), props.vb.t)}</span
        >
      </header>
      <div class="grid gap-1.5">
        {#each view.rows as row (row.index)}<PollRow
            {row}
            {voting}
            vb={props.vb}
          />{/each}
      </div>
      <PollFoot closed={props.poll.closed} {voting} t={props.vb.t} />
    </section>{/snippet}
</CardBox>
<PollClose {voting} t={props.vb.t} />
