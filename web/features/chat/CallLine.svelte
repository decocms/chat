<script lang="ts">
  import { parseCallLine } from "../../../shared/call";
  import type { Room } from "../../../shared/room";
  import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
  import { createCallApi } from "../call/callApi";
  import { callHub } from "../call/hub";
  import { callPeople, isInCall, ringingMe } from "./call-line/callLine";
  import CallEvent from "./call-line/CallEvent.svelte";
  import CallRinging from "./call-line/CallRinging.svelte";
  /** A call's line in the chat (a message with tag "call", src/book.ts callStarted), like a system line: a phone,
   *  who and what, the time. While the call is on, "Entrar"; while a DM's call rings me, the ringing block. */
  let {
    message: m,
    room,
    vb,
  }: { message: ChatMessage; room: Room; vb: ChatBridge } = $props();
  const line = $derived(parseCallLine(m.text));
  const people = $derived(callPeople(room));
  const on = () => line?.state === "on" && people.length > 0;
  // The ring ends at its time even when no word comes (a lost notice).
  let now = $state.raw(Date.now());
  const ring = $derived(on() ? ringingMe(room, m, now) : null);
  $effect(() => {
    const until = room.ring?.until;
    if (!until || until <= Date.now()) return;
    const end = () => {
      now = Date.now();
    };
    const timer = setTimeout(end, until - Date.now() + 50);
    return () => clearTimeout(timer);
  });
  // The room's call session is the app's (hub.ts): the room's view shows the stage once it joins.
  const join = () => callHub().session(room.id).join();
  const decline = () =>
    void createCallApi()
      .decline(room.id)
      .catch(() => {});
</script>

{#if ring}<CallRinging
    messageId={m.id}
    from={ring.from}
    {vb}
    {decline}
    answer={join}
  />{:else if line}<CallEvent
    message={m}
    {line}
    {room}
    {vb}
    join={on() && !isInCall(people, room.me) ? join : undefined}
  />{:else}<p
    id={`m${m.id}`}
    data-chat-message={m.id}
    class="m-0 mt-3 px-3 font-sans text-sm text-muted-foreground"
  >
    {m.text}
  </p>{/if}
