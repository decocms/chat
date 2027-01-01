<script lang="ts" module>
  import type { Message, Room } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { ApproveRuleKey } from "./asks";
  export type AskCardProps = {
    asks: readonly Message[];
    room: Room;
    vb: ChatBridge;
    navigate: (id: number) => void;
    /** An answer is on its way. */
    sending: boolean;
    onanswer: (list: readonly { ask: Message; text: string }[]) => void;
    /** "Aprovar sempre para <host>": the rule, then the approval. */
    onalways: (ask: Message, rule: ApproveRuleKey) => void;
    /** "Outra coisa…": the composer takes over; what you type answers this question. `prefill`: the options already
     *  picked in a multi-select. */
    ontype: (ask: Message, prefill?: string) => void;
    onfold: () => void;
    /** The question on screen was closed elsewhere. */
    onleft: () => void;
    /** Another question is on screen, or "Revisar". */
    onchanged: () => void;
    /** What is on screen changed a moment ago: a press now was for what was there before. */
    early: () => boolean;
  };
</script>

<script lang="ts">
  import AskQuestion from "./ask/AskQuestion.svelte";
  import AskReview from "./ask/AskReview.svelte";
  import AskTabs from "./ask/AskTabs.svelte";
  import { askKeys } from "./ask/keys";
  import { AskSlider } from "./ask/slider.svelte";
  import { askMarks } from "./askMarks";

  /**
   * The open request of the composer's slot: your Claude's questions that wait on you in this thread, under their row.
   * Options are numbered: a click, 1–9, or Enter on the focused one (↑/↓ move) picks. The last one, "Outra coisa…",
   * hands over to the composer, whose text answers the question. Esc folds the card and keeps what you marked
   * (askMarks.ts); only the row's x closes a question without an answer. Several questions are a slider: ←/→ move, an
   * answer goes to the next one, and "Revisar" shows every answer before "Enviar tudo". One question alone is sent at
   * once (no confirmation, #718). The keys work only while the card is open, and never while you type.
   */
  const props: AskCardProps = $props();
  const uid = $props.id();
  const marks = askMarks.state;
  const slider = new AskSlider({
    get props() {
      return props;
    },
    get marks() {
      return $marks;
    },
  });
  const keydown = askKeys(slider, {
    onfold: () => props.onfold(),
    early: () => props.early(),
  });
</script>

<svelte:window onkeydown={keydown} />
<div
  bind:this={slider.focus.root}
  data-ask-card
  class="flex min-w-0 flex-col gap-3"
>
  {#if slider.on}<AskTabs
      {slider}
      asks={props.asks}
      {uid}
      t={props.vb.t}
    />{/if}

  {#if slider.reviewing}<AskReview
      {slider}
      asks={props.asks}
      sending={props.sending}
      t={props.vb.t}
    />
  {:else if slider.current}<AskQuestion
      {slider}
      ask={slider.current}
      {uid}
      room={props.room}
      vb={props.vb}
      navigate={props.navigate}
      sending={props.sending}
    />{/if}
  {#if props.sending && !slider.reviewing}<p
      role="status"
      class="m-0 text-xs text-muted-foreground"
    >
      {props.vb.t("Enviando…")}
    </p>{/if}
</div>
