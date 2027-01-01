<script lang="ts">
  import type { Message } from "../../../../shared/room";
  import AskCard from "../AskCard.svelte";
  import type { ApproveRuleKey } from "../asks";
  import type { SlotCard } from "../slotRows";
  import type { OpenAsks } from "./asks.svelte";
  import type { AskReplies } from "./reply.svelte";
  import type { ComposerThread } from "./thread.svelte";
  /** The open questions of this thread, under their row of the slot: what you pick goes to the room, and "Outra coisa…"
   *  to the field. */
  let {
    here,
    asks,
    replies,
    row,
  }: {
    here: ComposerThread;
    asks: OpenAsks;
    replies: AskReplies;
    row: SlotCard;
  } = $props();
  const answer = (list: Parameters<AskReplies["send"]>[0]) =>
    void replies.send(list, row.fold);
  const always = (ask: Message, rule: ApproveRuleKey) =>
    void replies.always(ask, rule, row.fold);
  const typeIt = (ask: Message, prefill?: string) => {
    row.fold();
    void here.type(ask, prefill);
  };
  const fold = () => {
    row.fold();
    here.toField();
  };
</script>

<AskCard
  asks={asks.list}
  room={here.props.room}
  vb={here.props.vb}
  navigate={here.props.navigate}
  sending={replies.sending}
  onanswer={answer}
  onalways={always}
  ontype={typeIt}
  onfold={fold}
  onleft={row.left}
  onchanged={row.changed}
  early={row.early}
/>
