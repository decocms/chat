<script lang="ts">
  import type { CallLine } from "../../../../shared/call";
  import type { Room } from "../../../../shared/room";
  import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { callLength, callSentence } from "./callLine";
  /** What happened to a call: who started it, how long it was, or that nobody answered; "Entrar" while it is on. */
  let {
    message: m,
    line,
    room,
    vb,
    join,
  }: {
    message: ChatMessage;
    line: CallLine;
    room: Room;
    vb: ChatBridge;
    /** None: the call is over, or you are in it. */
    join?: () => void;
  } = $props();
  const sentence = $derived(callSentence(line, m, room, vb));
</script>

<div
  id={`m${m.id}`}
  data-chat-message={m.id}
  data-call-line={line.state}
  class="mt-3 flex items-center gap-3 px-3 py-1 font-sans text-sm text-muted-foreground"
>
  <span
    class={[
      "flex size-8 shrink-0 items-center justify-center rounded-full",
      line.state === "missed"
        ? "bg-muted text-muted-foreground"
        : "bg-success text-success-foreground",
    ]}><Icon icon="phone" size={14} /></span
  >
  <p class="m-0 min-w-0 flex-1">
    {sentence.before}<strong class="font-medium text-foreground"
      >{sentence.name}</strong
    >{sentence.after}{#if line.state === "ended"}<span>
        · {callLength(vb, line.minutes)}</span
      >{/if}
    <time class="ml-1 text-xs" datetime={new Date(m.ts).toISOString()}
      >{vb.hhmm(m.ts)}</time
    >
  </p>
  {#if join}<Button
      data-call-line-join
      size="sm"
      variant="success"
      class="shrink-0 rounded-full"
      onclick={join}
      ><Icon icon="phone" size={14} />{vb.t("Entrar na call")}</Button
    >{/if}
</div>
