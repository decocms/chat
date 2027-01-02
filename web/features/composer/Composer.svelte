<script lang="ts">
  import { ScheduleHere } from "../schedule/here.svelte";
  import ScheduleSheet from "../schedule/ScheduleSheet.svelte";
  import { scheduled, scheduledKey, scheduledRoom } from "../schedule/store";
  import ComposerForm from "./ComposerForm.svelte";
  import type { SlotCard } from "./slotRows";
  import type { ComposerProps } from "./types";
  import AskHere from "./waiting/AskHere.svelte";
  import { OpenAsks } from "./waiting/asks.svelte";
  import { WaitsDone } from "./waiting/done.svelte";
  import { ComposerNeeds } from "./waiting/needs.svelte";
  import { AskReplies } from "./waiting/reply.svelte";
  import { ComposerThread } from "./waiting/thread.svelte";
  /**
   * The composer of a thread: the field, and what waits for you here as one row over it (ComposerSlot): your Claude's
   * questions, your agent that stopped, a message for you, a review. A question opens under its row (AskCard).
   * Its last option, "Outra coisa…", hands over to the field: what you type there is a reply to the question, so it
   * answers it. An answer or a close the room took drops its question at once; the room's update confirms it.
   */
  const props: ComposerProps = $props();
  const here = new ComposerThread(props);
  const { outbox, state: draft } = $derived(here.entry);
  const asks = new OpenAsks(here, {
    get unsent() {
      return outbox.current;
    },
    get replyId() {
      return draft.current.replyId;
    },
  });
  const replies = new AskReplies(here, asks);
  const done = new WaitsDone(props);
  const allScheduled = scheduled.state;
  const schedule: ScheduleHere = new ScheduleHere(here, {
    get state() {
      return $deskState;
    },
    get room() {
      const { me, id } = props.room;
      return scheduledRoom($allScheduled, scheduledKey(me, id));
    },
  });
  const deskState = $derived(schedule.desk.state);
  const needs = new ComposerNeeds(here, { asks, replies, done, schedule });
  // You left the thread: "Desfazer" goes, and so does a "Tentar de novo" of its questions.
  $effect(() => {
    void here.scope;
    return () => {
      done.settle();
      replies.leave();
    };
  });
</script>

<!-- The page goes away: "Feito" goes to the server now. -->
<svelte:window onpagehide={done.settle} />
{#snippet card(row: SlotCard)}<AskHere
    {here}
    {asks}
    {replies}
    {row}
  />{/snippet}
{#key props.drafts}{#key here.scope}<ComposerForm
      {...props}
      needs={needs.list}
      {card}
      schedule={schedule.port}
      answering={!!asks.answering}
      sendTyping={asks.answering ? undefined : props.sendTyping}
    />{/key}{/key}
{#if props.scheduling}<p role="status" data-schedule-said class="sr-only">
    {schedule.said}
  </p>
  {#key schedule.desk}<ScheduleSheet
      desk={schedule.desk}
      items={schedule.items}
      now={here.now}
      t={props.vb.t}
      locale={schedule.locale}
      show={schedule.show}
      onschedule={schedule.send}
      onclosed={here.toField}
    />{/key}{/if}
