<script lang="ts">
  import { onDestroy, tick, untrack } from "svelte";
  import type { Message } from "../../../shared/room";
  import type { ComposerProps } from "./types";
  import ComposerForm from "./ComposerForm.svelte";
  import ComposerAsk from "./ComposerAsk.svelte";
  import TypingLine from "./TypingLine.svelte";
  import { typingLine } from "./typing";
  import Icon from "../../lib/studio/Icon.svelte";
  import { askView, composerAsks } from "./asks";
  import {
    doneTitle,
    firstDone,
    reviewChip,
    reviewJumps,
    type DoneWait,
  } from "../waits/doneAction";
  import { BADGE_ICON, type BadgeKind } from "../waits/badge";
  let props: ComposerProps = $props();
  const scope = $derived(`${props.room.me}:${props.room.id}:${props.thread}`);
  // Your Claude's questions that wait on you here take the composer's place (ComposerAsk). Its last option, "Outra
  // coisa…", gives the turn to the composer: what you type there is a reply to the question, so it answers it. Its x
  // (or Esc) closes them without an answer. An answer or a close the room took drops its question at once; the room's
  // update confirms it. A question older than ASK_LIFE_MS leaves by itself (asks.ts composerAsks): `now` moves on.
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });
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
      : composerAsks(props.room, props.thread, now).filter(
          (ask) =>
            !sent.includes(ask.id) &&
            !$unsent.some((item) => item.replyId === ask.id),
        ),
  );
  // A delivered thread no longer asks to be marked done here: an open thread of yours (e) is in the Inbox's "Pra
  // fazer" only (Gimenes, 04/12, D2).
  // The thread's other waits on you (m, t: waits/doneAction.ts) are the same bar, with their own actions. Not b: an agent
  // of yours that stopped is said on the presence line (chat/stopped.ts), and a bar here would move the chat. One
  // resolved here leaves at once; ✓ Feito waits UNDO_MS for Desfazer before it reaches the server.
  const UNDO_MS = 5000;
  // What you resolved here leaves every list at once, also while Desfazer can take it back (`hideWait`, the state
  // module's `resolve`): the bar reads the waits as drawn.
  let undo = $state<{
    key: string;
    hold: { settle(outcome: "ok" | "refused" | "lost"): void } | undefined;
    commit: () => void;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const waits = $derived(props.hidden ? [] : (props.waits ?? []));
  const waitHere = $derived(asks.length ? undefined : firstDone(waits, ["m"]));
  // "Pedido de ok" (Pamela, deco.chat thread 3bf05c29): a task of yours in review is no card. Its chip goes to the
  // agent's message that asks for the ok, lit, as a #m link does; with several, each click goes to the next one, the
  // oldest first. You answer there, in the conversation, and the room takes the task out of review.
  const jumps = $derived(reviewJumps(waits));
  let jumpAt = $state(0);
  const jumpKey = $derived(jumps.map((jump) => jump.msg).join(","));
  $effect(() => {
    void jumpKey;
    untrack(() => (jumpAt = 0));
  });
  function jump() {
    const next = jumps[jumpAt % jumps.length];
    if (!next) return;
    jumpAt = (jumpAt + 1) % jumps.length;
    props.navigate(next.msg);
  }
  function settleUndo() {
    if (!undo) return;
    clearTimeout(undo.timer);
    undo.commit();
    undo = null;
  }
  function resolved(wait: DoneWait, how: "undo" | "now" | "done") {
    settleUndo();
    const hold = props.hideWait?.(wait.ref);
    // A command did it (Aprovar, Marcar feito): the wait stays hidden until /api/me has it gone.
    if (how === "done") return hold?.settle("ok");
    // The room's resolve now: the composer may show another room when Desfazer's time is up.
    const resolveWait = props.resolveWait;
    const commit = () =>
      void Promise.resolve(resolveWait?.(wait.ref)).then((ok) =>
        hold?.settle(ok ? "ok" : "refused"),
      );
    if (how === "now") commit();
    else
      undo = {
        key: `${props.room.id}/${wait.ref}`,
        hold,
        commit,
        timer: setTimeout(settleUndo, UNDO_MS),
      };
  }
  function undoDone() {
    if (!undo) return;
    clearTimeout(undo.timer);
    undo.hold?.settle("refused");
    undo = null;
  }
  // Leaving the thread sends what Desfazer still held.
  onDestroy(settleUndo);
  const holding = $derived(!!asks.length || !!waitHere);
  let chatIn = $state(""),
    opened = $state("");
  /** A wait of the thread: collapsed to the pill until a click opens it. */
  const folded = $derived(!asks.length && !!waitHere && opened !== scope);
  const chatting = $derived(chatIn === scope || folded);
  /** The row over the box: the request's pill (a question or a wait, folded), and the review chip. */
  const pillRow = $derived(
    (holding && chatting) || (jumps.length > 0 && !holding),
  );
  /** The question that the composer answers now (its draft replies to it), if any. Its answer is private
   *  (src/privateAsk.ts), so the composer sends no typing.start for it. */
  let answering = $state<number | null>(null);
  // The others who type: over the top row (the request's pill, else the Desfazer row, else the box), never over a row.
  const typingNow = $derived(typingLine(props.typing ?? [], props.vb.t));
  $effect(() => {
    if (!holding && chatIn) chatIn = "";
    if (!waitHere && opened) opened = "";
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
        {waits}
        onresolve={resolved}
        onclose={() => (opened = "")}
        room={props.room}
        vb={props.vb}
        request={props.request}
        navigate={props.navigate}
        away={chatting}
        ontype={(ask, prefill) => void type(ask, prefill)}
        onsent={(ids) => (sent = [...sent, ...ids])}
        onsend={props.onsend}
      />{/if}{#if pillRow}<div
        class="relative flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-2 md:px-2"
      >
        {#if typingNow}<TypingLine text={typingNow} />{/if}
        {#if holding && chatting}<button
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
          >{/if}{#if jumps.length}<button
            type="button"
            data-review-chip
            data-review-jump={jumps[jumpAt % jumps.length]?.msg}
            class="flex h-7 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 font-sans text-xs font-medium text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            onclick={jump}
            ><Icon icon={BADGE_ICON.t} size={12} /><span class="truncate"
              >{reviewChip(jumps, props.vb.t)}</span
            ><span class="shrink-0 text-muted-foreground"
              >{jumps.length > 1 && jumpAt > 0
                ? props.vb.t("Próximo")
                : props.vb.t("Ver")}</span
            ></button
          >{/if}{#if holding && chatting && answering !== null && first && first.kind !== "question"}<small
            data-ask-deny-hint
            class="text-xs text-muted-foreground"
            >{props.vb.t(
              "O texto conta como Negar (o hook só repassa a decisão).",
            )}</small
          >{/if}
      </div>{/if}{#if undo}<div
        role="status"
        data-done-undo={undo.key}
        class="relative flex min-w-0 items-center gap-2 px-3 pt-2 font-sans text-xs text-muted-foreground md:px-2"
      >
        {#if typingNow && !pillRow}<TypingLine text={typingNow} />{/if}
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
      typing={holding || undo || pillRow ? [] : props.typing}
      sendTyping={answering === null ? props.sendTyping : undefined}
    />{/key}{/key}
