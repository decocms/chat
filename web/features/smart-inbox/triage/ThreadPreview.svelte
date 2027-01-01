<script lang="ts">
  import type { RowLook } from "../day/look";
  import type { TriageScreen } from "./screen.svelte";
  import { threadOf } from "./thread";
  import ThreadLast from "./ThreadLast.svelte";
  import ThreadLines from "./ThreadLines.svelte";
  import { lastLine } from "./words";
  /** The thread of the item: its newest messages, or the last line that the summary knows. Nothing while it is read. */
  let { screen, look }: { screen: TriageScreen; look: RowLook } = $props();
  const row = $derived(screen.row);
  const got = $derived(row ? screen.triage.reads.threads[row.key] : undefined);
  const thread = $derived(
    row &&
      threadOf(row, got, screen.reply.room, screen.reply.outbox, screen.vb),
  );
</script>

{#if thread}<ThreadLines
    {thread}
    t={look.words.t}
    onopen={screen.triage.actions.open}
    onretry={screen.reply.retry}
    sent={screen.reply.sent}
    ondiscard={screen.reply.discard}
  />{:else if row && got !== undefined}<ThreadLast
    last={lastLine(look.words, row)}
    age={look.words.age(row.since)}
    t={look.words.t}
  />{/if}
