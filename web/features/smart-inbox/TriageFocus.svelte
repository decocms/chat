<script lang="ts">
  import { Portal } from "bits-ui";
  import { untrack } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { RowLook } from "./day/look";
  import type { BriefTriage } from "./day/triage.svelte";
  import PhoneTriage from "./triage/PhoneTriage.svelte";
  import { TriageScreen } from "./triage/screen.svelte";
  import WideTriage from "./triage/WideTriage.svelte";
  /**
   * "Triar agora" as a focus mode (mock v8, deco.chat thread 2ab5c1c0; spec chat-ux inbox.triage-focus): one item at a
   * time over the whole frame, the rail still beside it. Top: "Triagem", ‹ "Feito hoje: N · N esperando" › (a
   * continuous queue: what gets a new answer joins it, next; deco.chat thread 1bc9d93e, direction B), "esc Sair". Center: the
   * room and what to do, the title and "Resumo da thread". Right: the thread, its newest messages drawn as the room draws
   * them (chat/Message.svelte, `still`: no actions), scrolled to the newest, with a quiet "Mensagens anteriores estão
   * na thread" at the top when it has older ones (the header's "Abrir a thread" opens it), and the room's own composer
   * bound to the thread (triageReply.ts): the @ list and mentions as in the room, and your reply at the end of the
   * thread at once, dimmed with "enviando…" until the thread's copy takes its place (Pamela, m7815 and m7825).
   * E concluir, S adiar (Amanhã 9h, Segunda 9h, Escolher…), R responder (Enter sends and goes on), M manter aberta on a
   * "parece concluída" (shown on every item, off with its reason elsewhere), D dispensar até precisar de você (private;
   * deco.chat thread 732daf8a), J/K and ← → move, Esc leaves. Each action goes to the server at once, with 5 s of
   * "Desfazer" (SmartBrief's UndoBar, Z); while it
   * is on its way the item's actions wait, and its stamp shows once the server took it. Back on a settled item (‹ or K)
   * its stamp shows and another action can take its place (canSettle; a concluded thread opens again). On a phone (max-md): a full-screen sheet, swipe to move, buttons for the keys. It draws and listens; SmartBrief keeps the
   * state.
   */
  let {
    triage,
    look,
    done,
    waiting,
    vb,
  }: {
    triage: BriefTriage;
    look: RowLook;
    /** "Feito hoje: N": what you did with today's summary. */
    done: number;
    /** "N esperando": what is still open in the queue, the item on screen included. */
    waiting: number;
    /** The Inbox chat's formatting (names, times, copy): the thread's messages use it, with their room's names. */
    vb: ChatBridge;
  } = $props();
  const screen = new TriageScreen(
    untrack(() => triage),
    () => vb,
  );
</script>

<svelte:window onkeydowncapture={screen.key} />

<Portal>
  {#if look.wide}<WideTriage
      {screen}
      {look}
      {done}
      {waiting}
    />{:else}<PhoneTriage {screen} {look} {done} {waiting} />{/if}
</Portal>
