<script lang="ts">
  import { onDestroy, tick, untrack } from "svelte";
  import type { Message } from "../../../shared/room";
  import type { ComposerProps } from "./types";
  import ComposerForm from "./ComposerForm.svelte";
  import ComposerAsk from "./ComposerAsk.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import {
    askView,
    composerAsks,
    dismissMarkDone,
    markDoneDismissed,
    markDoneKey,
    offersMarkDone,
    pendingAgentQuestion,
    threadLaunched,
  } from "./asks";
  import { doneTitle, firstDone, type DoneWait } from "../waits/doneAction";
  import { BADGE_ICON, type BadgeKind } from "../waits/badge";
  let props: ComposerProps = $props();
  const scope = $derived(`${props.room.me}:${props.room.id}:${props.thread}`);
  // Your Claude's questions that wait on you here take the composer's place (ComposerAsk). Its last option, "Outra
  // coisa…" (or Esc), gives the turn to the composer: what you type there is a reply to the question, so it answers it.
  // An answer the room took drops its question at once; the room's update confirms it.
  let sent = $state<number[]>([]);
  const entry = $derived(
    props.drafts.entry({
      account: props.room.me,
      roomId: props.room.id,
      thread: props.thread,
    }),
  );
  // A typed answer that is on its way (or failed, in the thread as "Não enviada") also takes its question away;
  // "Apagar" on it brings the question back.
  const unsent = $derived(entry.outbox);
  const asks = $derived(
    props.hidden
      ? []
      : composerAsks(props.room, props.thread).filter(
          (ask) =>
            !sent.includes(ask.id) &&
            !$unsent.some((item) => item.replyId === ask.id),
        ),
  );
  // A delivered thread, still open, with no question waiting: the composer asks to mark it done (variant E, 6th case).
  // "Ainda não" stops it for this thread in this tab; "Marcar feito" drops it at once (the room's update confirms).
  // It opens expanded only when an agent's launch (shipped: true) is the thread's last word (threadLaunched); otherwise it starts
  // collapsed as the pill over the composer (Gimenes, thread 3fc92ba9). An agent's question still waiting hides it.
  const launched = $derived(threadLaunched(props.room, props.thread));
  const doneKey = $derived(markDoneKey(props.room, props.thread));
  let dismissed = $state<string[]>([]),
    marked = $state<string[]>([]);
  const markDone = $derived(
    !props.hidden &&
      !asks.length &&
      !marked.includes(doneKey) &&
      !dismissed.includes(doneKey) &&
      !markDoneDismissed(doneKey) &&
      !pendingAgentQuestion(props.room, props.thread) &&
      (launched || offersMarkDone(props.room, props.thread))
      ? props.thread
      : undefined,
  );
  // The thread's other waits on you (b, m, t, r: waits/doneAction.ts) are the same bar, with their own actions. One
  // resolved here leaves at once; ✓ Feito waits UNDO_MS for Desfazer before it reaches the server.
  const UNDO_MS = 5000;
  // Keys are room/ref: a ref (m12) is only unique in its room.
  let doneHere = $state<string[]>([]);
  let undo = $state<{
    key: string;
    commit: () => void;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const waits = $derived(
    props.hidden
      ? []
      : (props.waits ?? []).filter(
          (wait) => !doneHere.includes(`${props.room.id}/${wait.ref}`),
        ),
  );
  const waitHere = $derived(
    asks.length ? undefined : firstDone(waits, ["b", "m", "t", "r"]),
  );
  function settleUndo() {
    if (!undo) return;
    clearTimeout(undo.timer);
    undo.commit();
    undo = null;
  }
  function resolved(wait: DoneWait, how: "undo" | "now" | "done") {
    settleUndo();
    const key = `${props.room.id}/${wait.ref}`;
    doneHere = [...doneHere, key];
    if (how === "done") return;
    // The room's resolve now: the composer may show another room when Desfazer's time is up.
    const resolveWait = props.resolveWait;
    const commit = () =>
      void Promise.resolve(resolveWait?.(wait.ref)).then((ok) => {
        if (ok === false) doneHere = doneHere.filter((item) => item !== key);
      });
    if (how === "now") commit();
    else undo = { key, commit, timer: setTimeout(settleUndo, UNDO_MS) };
  }
  function undoDone() {
    if (!undo) return;
    clearTimeout(undo.timer);
    const key = undo.key;
    doneHere = doneHere.filter((item) => item !== key);
    undo = null;
  }
  // Leaving the thread sends what Desfazer still held.
  onDestroy(settleUndo);
  const holding = $derived(!!asks.length || !!waitHere || !!markDone);
  let chatIn = $state(""),
    opened = $state("");
  /** The mark-done request without high confidence: collapsed to the pill until a click opens it. */
  const folded = $derived(
    !asks.length &&
      (!!waitHere || (!!markDone && !launched)) &&
      opened !== scope,
  );
  const chatting = $derived(chatIn === scope || folded);
  /** The question that the composer answers now (its draft replies to it), if any. */
  let answering = $state<number | null>(null);
  $effect(() => {
    if (!holding && chatIn) chatIn = "";
    if (!markDone && !waitHere && opened) opened = "";
    if (!chatting && answering !== null) answering = null;
  });
  // The draft leaves the question when its reply goes: you send the answer (it leaves the box at once, and the
  // question goes while the answer is unsent: see `asks`), or you dismiss the reply (Esc, ×). Then the request comes
  // back, with the next question if one waits.
  $effect(() => {
    const id = answering,
      draftEntry = entry;
    if (id === null) return;
    return draftEntry.state.subscribe((draft) => {
      if (draft.replyId === id) return;
      answering = null;
      chatIn = "";
    });
  });
  // A typed answer that the room refused for good comes back to the box with its reply and error (drafts.ts): the
  // composer takes the turn again, so the text and the error show, and Esc still goes back to the request.
  $effect(() => {
    const draftEntry = entry;
    return draftEntry.state.subscribe((draft) => {
      untrack(() => {
        if (!draft.error || draft.replyId === undefined || answering !== null)
          return;
        if (!asks.some((ask) => ask.id === draft.replyId)) return;
        answering = draft.replyId;
        chatIn = scope;
      });
    });
  });
  async function type(ask: Message | undefined, prefill?: string) {
    const draft = entry;
    if (ask) draft.reply(ask, prefill);
    chatIn = scope;
    answering = ask ? ask.id : null;
    await tick();
    draft.focus();
  }
  // The pill names the question the composer answers, else the first one waiting.
  const first = $derived.by(() => {
    const ask = asks.find((item) => item.id === answering) ?? asks[0];
    return ask ? askView(ask) : undefined;
  });
</script>

{#key props.drafts}{#key scope}{#if holding}<ComposerAsk
        {asks}
        {markDone}
        {waits}
        onresolve={resolved}
        onmarked={() => (marked = [...marked, doneKey])}
        ondismiss={() => {
          dismissMarkDone(doneKey);
          dismissed = [...dismissed, doneKey];
        }}
        room={props.room}
        vb={props.vb}
        request={props.request}
        navigate={props.navigate}
        away={chatting}
        ontype={(ask, prefill) => void type(ask, prefill)}
        onsent={(ids) => (sent = [...sent, ...ids])}
        onsend={props.onsend}
      />{/if}{#if holding && chatting}<div
        class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-2 md:px-2"
      >
        <button
          type="button"
          data-ask-pill
          class="flex h-7 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 font-sans text-xs font-medium text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          onclick={() => {
            if (answering !== null) entry.clearReply();
            chatIn = "";
            opened = scope;
          }}
          ><Icon
            icon={first
              ? "clock"
              : waitHere
                ? BADGE_ICON[waitHere.ref[0] as BadgeKind]
                : "check-circle"}
            size={12}
          /><span class="truncate"
            >{!first && waitHere
              ? props.vb.t(doneTitle(waitHere))
              : !first
                ? props.vb.t("Isso foi entregue")
                : first.kind === "plan"
                  ? props.vb.t("Seu Claude quer seguir com este plano")
                  : first.kind === "permission"
                    ? props.vb.t("Seu Claude pede permissão")
                    : props.vb.t("Seu Claude pergunta")}{first?.header
              ? ` · ${first.header}`
              : ""}</span
          >{#if asks.length > 1}<span
              class="shrink-0 rounded-full bg-foreground px-1.5 text-background"
              >{asks.length}</span
            >{/if}<span class="shrink-0 text-muted-foreground"
            >{answering !== null
              ? props.vb.t("voltar pro pedido")
              : props.vb.t("Responder")}</span
          ></button
        >{#if answering !== null && first && first.kind !== "question"}<small
            data-ask-deny-hint
            class="text-xs text-muted-foreground"
            >{props.vb.t(
              "O texto conta como Negar (o hook só repassa a decisão).",
            )}</small
          >{/if}
      </div>{/if}{#if undo}<div
        role="status"
        data-done-undo={undo.key}
        class="flex min-w-0 items-center gap-2 px-3 pt-2 font-sans text-xs text-muted-foreground md:px-2"
      >
        <Icon icon="check" size={12} /><span>{props.vb.t("Feito")}</span>
        <button
          type="button"
          data-done-undo-button
          class="cursor-pointer rounded border-0 bg-transparent p-0 font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          onclick={undoDone}>{props.vb.t("Desfazer")}</button
        >
      </div>{/if}<ComposerForm
      {...props}
      hidden={props.hidden || (holding && !chatting)}
    />{/key}{/key}
