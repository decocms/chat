<script lang="ts">
  import { onDestroy, tick, untrack } from "svelte";
  import type { Message } from "../../../shared/room";
  import type { ComposerProps } from "./types";
  import type { CommandOutcome } from "../../../shared/commands";
  import AskCard from "./AskCard.svelte";
  import ComposerForm from "./ComposerForm.svelte";
  import { askMarkKey, askMarks } from "./askMarks";
  import {
    askShort,
    askSummary,
    askTitle,
    askView,
    composerAsks,
    type ApproveRuleKey,
  } from "./asks";
  import {
    reviewRow,
    stoppedRow,
    waitRow,
    type SlotCard,
    type SlotNeedView,
  } from "./slotRows";
  import { ownStopped, stoppedAgents, stoppedWait } from "../chat/stopped";
  import { SNACK_COPY } from "../snackbar/model";
  import { snackbar } from "../snackbar/store";
  import { firstDone, reviewJumps, type DoneWait } from "../waits/doneAction";
  import { flatText } from "../../../shared/inline/flatten";
  import { roomHasThread } from "../../../shared/call";
  import { dialogLayer } from "./restDialog.svelte";
  import ScheduleSheet from "../schedule/ScheduleSheet.svelte";
  import { createScheduleDesk } from "../schedule/desk";
  import { scheduledNeed } from "../schedule/rows";
  import {
    scheduled,
    scheduledHere,
    scheduledKey,
    scheduledRoom,
  } from "../schedule/store";
  import { whenText } from "../schedule/times";
  /**
   * The composer of a thread: the field, and what waits for you here as one row over it (ComposerSlot): your Claude's
   * questions, your agent that stopped, a message for you, a review. A question opens under its row (AskCard).
   * Its last option, "Outra coisa…", hands over to the field: what you type there is a reply to the question, so it
   * answers it. An answer or a close the room took drops its question at once; the room's update confirms it.
   */
  let props: ComposerProps = $props();
  const scope = $derived(`${props.room.me}:${props.room.id}:${props.thread}`);
  const t = $derived(props.vb.t);
  // A question older than ASK_LIFE_MS leaves by itself (asks.ts composerAsks): `now` moves on.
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
  const draft = $derived(entry.state);
  const waiting = $derived(
    composerAsks(props.room, props.thread, now).filter(
      (ask) =>
        !sent.includes(ask.id) &&
        !$unsent.some((item) => item.replyId === ask.id),
    ),
  );
  const asks = $derived(props.hidden ? [] : waiting);
  const markOf = (ask: number) => askMarkKey(props.room.me, props.room.id, ask);
  // A question answered elsewhere (the terminal, the user center) takes your marks with it.
  let known: { scope: string; ids: number[] } = { scope: "", ids: [] };
  $effect(() => {
    const ids = waiting.map((ask) => ask.id);
    if (known.scope === scope)
      for (const id of known.ids)
        if (!ids.includes(id)) askMarks.clear(markOf(id));
    known = { scope, ids };
  });
  /** The question that the field answers now: the draft replies to it. Its answer is private (src/privateAsk.ts), so
   *  the composer sends no typing.start for it. */
  const answering = $derived(asks.find((ask) => ask.id === $draft.replyId));

  let sending = $state(false),
    active = true;
  /** Still the thread that this began in. */
  const here = () => {
    const began = scope;
    return () => active && scope === began;
  };
  // One client id per question until the room takes its answer: a retry after an unclear failure is the same send.
  const sendIds: Record<number, string> = {};
  /** The failures of this composer, each with the questions that failed. They go with it, and with their questions. */
  let results: readonly { id: number; ids: readonly number[] }[] = [];
  const stillWaiting = (ids: readonly number[]) =>
    ids.filter((id) => waiting.some((ask) => ask.id === id));
  /** "Tentar de novo" is for `ids`, those of them that still wait then, and never for a question that came later. */
  function failed(
    error: string,
    action: string,
    ids: readonly number[],
    retry: (ids: readonly number[]) => void,
  ) {
    if (!stillWaiting(ids).length) return;
    const id = snackbar.fail(error, action, () => {
      const left = stillWaiting(ids);
      if (left.length) retry(left);
    });
    results = [...results.filter((result) => result.id !== id), { id, ids }];
  }
  $effect(() => {
    void waiting;
    const over = results.filter(({ ids }) => !stillWaiting(ids).length);
    results = results.filter((result) => !over.includes(result));
    for (const { id } of over) snackbar.dismiss({ id });
  });
  const outcome = (run: Promise<CommandOutcome>) =>
    run.catch((error: unknown) => ({
      ok: false as const,
      error: error instanceof Error ? error.message : "failed",
    }));
  function gone(ids: number[]) {
    for (const id of ids) askMarks.clear(markOf(id));
    sent = [...sent, ...ids];
  }
  /** Sends the answers. The first that fails stops it: the card folds, the slot says so with "Tentar de novo", and the
   *  question comes back with its marks. */
  async function send(
    list: readonly { ask: Message; text: string }[],
    fold: () => void,
  ) {
    if (sending || !list.length) return;
    props.onsend?.();
    sending = true;
    const current = here(),
      done: number[] = [];
    let error: string | null = null;
    for (const { ask, text } of list) {
      const id = (sendIds[ask.id] ??= crypto.randomUUID());
      const result = await outcome(
        props.request({
          t: "msg",
          thread: ask.thread,
          text,
          files: [],
          reply_to: ask.id,
          // One answer per question: the room returns the first one if this send repeats.
          client_id: id,
          sent_via: "web",
        }),
      );
      if (!current()) return;
      if (!result.ok) {
        error = result.error;
        break;
      }
      done.push(ask.id);
    }
    sending = false;
    if (done.length) gone(done);
    if (error === null) return;
    fold();
    const rest = list.slice(done.length);
    failed(
      error,
      SNACK_COPY.answer,
      rest.map(({ ask }) => ask.id),
      (ids) =>
        void send(
          rest.filter(({ ask }) => ids.includes(ask.id)),
          fold,
        ),
    );
  }
  /** "Aprovar sempre para <host>": the room keeps the rule (yours, for your agents in this room), then this ask is
   *  approved as with Aprovar. A later ask that the rule matches is approved by the room and never shows. */
  async function always(ask: Message, rule: ApproveRuleKey, fold: () => void) {
    if (sending) return;
    props.onsend?.();
    sending = true;
    const current = here();
    const result = await outcome(
      props.request({
        t: "approveRule.add",
        tool: rule.tool,
        host: rule.host ?? null,
      }),
    );
    if (!current()) return;
    sending = false;
    if (result.ok) return void send([{ ask, text: "Aprovar" }], fold);
    fold();
    failed(
      result.error,
      "Não deu para criar a regra.",
      [ask.id],
      () => void always(ask, rule, fold),
    );
  }
  /** "Fechar sem responder": the room marks every question of the row closed "dismissed" (ask.dismiss), so they do not
   *  come back on reload or on another device. */
  async function dismiss(ids: readonly number[]) {
    if (sending) return;
    const current = here(),
      done: number[] = [];
    sending = true;
    for (const id of ids) {
      const result = await outcome(props.request({ t: "ask.dismiss", id }));
      if (!current()) return;
      if (result.ok) done.push(id);
    }
    sending = false;
    if (done.length) gone(done);
    if (done.length < ids.length)
      failed(
        "failed",
        "Não deu para fechar.",
        ids.filter((id) => !done.includes(id)),
        (left) => void dismiss(left),
      );
  }
  async function type(ask: Message | undefined, prefill?: string) {
    const into = entry;
    if (ask) into.reply(ask, prefill);
    await tick();
    into.focus();
  }

  // The thread's other waits on you (waits/doneAction.ts). A delivered thread no longer asks to be marked done here: an
  // open thread of yours (e) is in the Inbox's "Pra fazer" only (Gimenes, 04/12, D2).
  const waits = $derived(props.hidden ? [] : (props.waits ?? []));
  /** Responder: a reply to the message that waits, else a message in the thread; sending it resolves the wait. */
  function reply(wait: DoneWait) {
    const id = Number(wait.ref.slice(1));
    void type(
      props.room.messages.find((item) => item.id === id && !item.deleted),
    );
  }
  // ✓ Feito: the wait leaves every list at once (`hideWait`, the state module's `resolve`), and goes to the server when
  // "Desfazer" goes: its time ended, ✕, a second ✓ Feito, or you left the thread.
  const UNDO_MS = 5_000;
  let undo: number | undefined;
  let cleared = $state<string[]>([]);
  const settleUndo = () => {
    if (undo !== undefined) snackbar.dismiss({ id: undo });
    undo = undefined;
  };
  /** `done`: what else shows it (an agent that stopped, from the room's acks) leaves with it. */
  function finish(wait: DoneWait, done?: string) {
    settleUndo();
    if (done) cleared = [...cleared, done];
    const back = () => (cleared = cleared.filter((key) => key !== done));
    const hold = props.hideWait?.(wait.ref),
      // This room's resolve: the composer may show another room when Desfazer's time is up.
      resolveWait = props.resolveWait;
    undo = snackbar.notice(
      t("Feito"),
      UNDO_MS,
      {
        label: t("Desfazer"),
        run: () => {
          back();
          hold?.settle("refused");
        },
      },
      {
        tone: "done",
        onend: () =>
          void Promise.resolve(resolveWait?.(wait.ref)).then((ok) => {
            if (!ok) back();
            hold?.settle(ok ? "ok" : "refused");
          }),
      },
    );
  }
  onDestroy(() => (active = false));

  // "Programar envio" (features/schedule): yours in this thread, and what you do with them.
  let said = $state("");
  const say = (text: string) => {
    said = "";
    void tick().then(() => (said = text));
  };
  const desk = $derived.by(() => {
    void scope;
    return untrack(() =>
      createScheduleDesk({
        request: (command) => props.request(command),
        say: (text) => say(t(text)),
      }),
    );
  });
  $effect(() => {
    const mine = desk;
    return () => mine.dispose();
  });
  const deskState = $derived(desk.state);
  dialogLayer(
    () => props.rest,
    () => $deskState.sheet !== null,
    () => desk.closeAll(),
  );
  const all = scheduled.state;
  const waitingRoom = $derived(
    scheduledRoom($all, scheduledKey(props.room.me, props.room.id)),
  );
  const planned = $derived(
    props.scheduling
      ? scheduledHere(waitingRoom.items, props.thread, (thread) =>
          roomHasThread(props.room, thread),
        )
      : [],
  );
  // The room has a newer list than this page (the page opened, another tab changed it, or one was sent).
  const ask = $derived(
    props.scheduling && waitingRoom.stale ? waitingRoom.ask : null,
  );
  $effect(() => {
    if (ask === null) return;
    void untrack(() => props.request({ t: "schedule.list" })).catch(() => {});
  });
  // With nothing open, why a change did not happen is a result in the slot.
  $effect(() => {
    const { problem, sheet } = $deskState;
    if (!problem || sheet) return;
    untrack(() => {
      snackbar.fail(problem.reason, problem.action);
      desk.solved();
    });
  });
  let sendAt: ((at: number) => Promise<string | null>) | null = null;
  const schedule = $derived(
    props.scheduling
      ? {
          count: planned.length,
          openList: () => desk.open({ kind: "list" }),
          openPicker: () => desk.open({ kind: "when" }),
          attach: (send: (at: number) => Promise<string | null>) => {
            sendAt = send;
            return () => {
              if (sendAt === send) sendAt = null;
            };
          },
          scheduled: (at: number) =>
            say(
              t("Programada para {when}", {
                when: whenText(at, Date.now(), locale, t),
              }),
            ),
        }
      : undefined,
  );
  const locale = $derived(props.vb.locale || "pt-BR");
  const showText = (text: string) =>
    flatText(
      text,
      (kind, id) =>
        kind === "agent" ? props.vb.agentsById?.[id]?.full : undefined,
      undefined,
      null,
    );
  const scheduleNeed = $derived.by((): SlotNeedView | null => {
    if (!props.scheduling || props.hidden) return null;
    const need = scheduledNeed(
      planned,
      $deskState.sheet?.kind === "list" ? null : $deskState.undo,
      now,
      locale,
      t,
      {
        undo: () => void desk.undo(),
        open: () => desk.open({ kind: "list" }),
      },
    );
    return need && { ...need, detail: need.detail && showText(need.detail) };
  });
  // The page goes away: "Feito" goes to the server now.
  const onpagehide = () => settleUndo();
  // You left the thread: "Desfazer" goes, and so does a "Tentar de novo" of its questions.
  $effect(() => {
    void scope;
    return () => {
      settleUndo();
      for (const { id } of results) snackbar.dismiss({ id });
      results = [];
      sending = false;
    };
  });
  // "Pedido de ok" (Pamela, deco.chat thread 3bf05c29): a task of yours in review is no card. "Ver" goes to the agent's
  // message that asks for the ok, lit, as a #m link does; with several, each press goes to the next one, the oldest
  // first. You answer there, in the conversation, and the room takes the task out of review.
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

  const askNeed = $derived.by((): SlotNeedView | null => {
    const first = answering ?? asks[0];
    if (!first) return null;
    const { kind } = askView(first),
      short = askShort(kind),
      one = asks.length === 1;
    const base = {
      id: "ask",
      kind: "ask" as const,
      icon: "clock" as const,
      about: asks.map((ask) => ask.id).join(),
    };
    // You are writing its answer. A text to a permission is a deny: permission_wait reads only the options as a yes.
    if (answering)
      return {
        ...base,
        pinned: true,
        title: t(
          kind === "question" ? askTitle(kind) : "O texto conta como Negar",
        ),
        short: t(kind === "question" ? short : "Conta como Negar"),
        detail: askSummary(first),
        actions: [
          { key: "back", label: t("Voltar"), run: () => entry.clearReply() },
        ],
      };
    return {
      ...base,
      title: one
        ? t(askTitle(kind))
        : t("{n} pedidos do seu Claude", { n: asks.length }),
      short: one ? t(short) : t("{n} pedidos", { n: asks.length }),
      detail: askSummary(first),
      ...(one ? { openDetail: askView(first).header } : {}),
      actions: [],
      close: {
        label: t("Fechar sem responder"),
        disabled: sending,
        run: () => void dismiss(asks.map((ask) => ask.id)),
      },
    };
  });
  // An agent of yours that stopped (chat/stopped.ts): "Tentar de novo" opens it again. ✓ Feito resolves its wait (b),
  // which takes the notice from the room too: the way out for an agent opened by hand. Its question may be in another
  // thread: "Responder" goes there.
  const stopped = $derived.by((): SlotNeedView[] => {
    if (props.hidden) return [];
    const wait = waits.find((one) => one.ref.startsWith("b"));
    // The wait can come before the room's ack: the picture of the thread (RoomSkeleton) has only the wait.
    if (
      wait &&
      ![...stoppedAgents(props.room, now).values()].some(
        (at) => at.ask || at.ack?.email === props.room.me,
      )
    )
      return [
        {
          ...stoppedRow(t, { note: wait.text, done: () => finish(wait) }),
          id: wait.ref,
          kind: "stuck",
        },
      ];
    return ownStopped(props.room, props.thread, now).flatMap(({ ack, ask }) => {
      const key = `stopped:${ack.agent_id ?? ack.name ?? ack.who}:${ack.ts}`;
      if (cleared.includes(key)) return [];
      const { machine, retry } = props.stoppedAgent?.(ack) ?? {},
        own = stoppedWait(waits, ack);
      return [
        {
          ...stoppedRow(t, {
            agent: ack.name || ack.who,
            machine,
            note: ack.note,
            ...(ask
              ? { answer: () => props.navigate(ask.id, ask.thread) }
              : { retry, done: own && (() => finish(own, key)) }),
          }),
          id: key,
          kind: "stuck" as const,
        },
      ];
    });
  });
  const needs = $derived.by((): SlotNeedView[] => {
    const message = firstDone(waits, ["m"]);
    return [
      ...(askNeed ? [askNeed] : []),
      ...stopped,
      ...(message
        ? [
            {
              ...waitRow(
                message,
                t,
                message.author_name || props.vb.name(message.author),
                () => reply(message),
                () => finish(message),
              ),
              id: message.ref,
              kind: "message" as const,
            },
          ]
        : []),
      ...(jumps.length
        ? [
            {
              ...reviewRow(jumps, jumpAt, t, jump),
              id: "review",
              kind: "review" as const,
            },
          ]
        : []),
      ...(scheduleNeed ? [scheduleNeed] : []),
    ];
  });
  // The phone's bar says "Esperando você" while a row here waits for you, never longer. Your own message that waits for
  // its time does not.
  const waitsForYou = $derived(needs.length > (scheduleNeed ? 1 : 0));
  $effect(() => {
    const now = waitsForYou;
    untrack(() => props.rest?.onwaiting?.(now));
  });
  onDestroy(() => props.rest?.onwaiting?.(false));
</script>

<svelte:window {onpagehide} />
{#snippet card({ fold, left, changed, early }: SlotCard)}<AskCard
    {asks}
    room={props.room}
    vb={props.vb}
    navigate={props.navigate}
    {sending}
    onanswer={(list) => void send(list, fold)}
    onalways={(ask, rule) => void always(ask, rule, fold)}
    ontype={(ask, prefill) => {
      fold();
      void type(ask, prefill);
    }}
    onfold={() => {
      fold();
      if (!props.rest?.on) entry.focus();
    }}
    onleft={left}
    onchanged={changed}
    {early}
  />{/snippet}
{#key props.drafts}{#key scope}<ComposerForm
      {...props}
      {needs}
      {card}
      {schedule}
      answering={!!answering}
      sendTyping={answering ? undefined : props.sendTyping}
    />{/key}{/key}
{#if props.scheduling}<p role="status" data-schedule-said class="sr-only">
    {said}
  </p>
  {#key desk}<ScheduleSheet
      {desk}
      items={planned}
      {now}
      {t}
      {locale}
      show={showText}
      onschedule={(at) => sendAt?.(at) ?? Promise.resolve("")}
      onclosed={() => {
        if (!props.rest?.on) entry.focus();
      }}
    />{/key}{/if}
