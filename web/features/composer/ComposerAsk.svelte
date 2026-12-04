<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import type { Message, Room } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { RequestRoomCommand } from "../../app/roomConnection";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { cn } from "../../lib/studio/utils";
  import RichContent from "../rich-text/RichContent.svelte";
  import { permissionParts } from "../chat-interactive/permissionInput";
  import AskInput from "./AskInput.svelte";
  import { answerText, askChoices, askView } from "./asks";
  import { COMPOSER_BOX, COMPOSER_FRAME } from "./shape";
  import {
    doneActions,
    doneTitle,
    firstDone,
    type DoneAction,
    type DoneWait,
  } from "../waits/doneAction";
  import { BADGE_ICON, type BadgeKind } from "../waits/badge";
  const BADGE_ICON_OF = (ref: string) =>
    BADGE_ICON[(ref[0] ?? "m") as BadgeKind] ?? BADGE_ICON.m;

  /**
   * "The composer becomes the request" (PO, Dec 2026, variant E, like Claude Code's question): your Claude's questions
   * that wait on you in this thread, in the composer's place. Options are numbered: a click, 1–9, or Enter on the
   * focused one (↑/↓ move) picks. The last one, "Outra coisa…", is an option like the others (as Claude Code's "Type
   * something"): it hands over to the composer, whose text answers the question. Esc does the same. Several questions
   * are a slider: ←/→ move, an answer goes to the next one, and
   * "Revisar" shows every answer before "Enviar tudo". One question alone is sent at once (no confirmation, #718).
   * With no question waiting, `markDone` (a delivered thread, still open) asks to mark the thread done with the same
   * keys: 1 / Enter "Marcar feito" (the status pill's `epic.status`), 2 "Ainda não", 3 / Esc the composer.
   * With no question of your Claude, the thread's other waits on you (`waits`: b, m, t, r) come first, the highest
   * one, with its actions from waits/doneAction.ts: Responder / ✓ Feito (m, b), ✓ Ciente (r), Aprovar / Devolver (t).
   */
  let {
    asks,
    room,
    vb,
    request,
    navigate,
    ontype,
    away = false,
    onsent,
    onsend,
    markDone,
    onmarked,
    ondismiss,
    waits = [],
    onresolve,
  }: {
    asks: readonly Message[];
    room: Room;
    vb: ChatBridge;
    request: RequestRoomCommand;
    navigate: (id: number) => void;
    /** "Outra coisa…" / Esc: the composer takes over. With a question, what you type there answers it (a reply to it);
     *  `prefill` is the options already picked in a multi-select. Without one, it is a normal message. */
    ontype: (ask: Message | undefined, prefill?: string) => void;
    /** The composer has the turn: the request stays (with its kept answers) but hidden, and its keys are off. */
    away?: boolean;
    /** The room took these answers: the composer drops their questions now, before the room's update. */
    onsent: (ids: number[]) => void;
    /** The composer's own send hook (the room asks for notifications on the first send). */
    onsend?: () => void;
    /** A delivered thread, still open: with no question waiting, the request asks to mark it done. */
    markDone?: string;
    /** The room marked the thread done: the composer drops the request now, before the room's update. */
    onmarked?: () => void;
    /** "Ainda não": the composer does not ask again in this thread. */
    ondismiss?: () => void;
    /** The thread's waits on you that the bar handles (b, m, t, r: waits/doneAction.ts), yours alone. */
    waits?: readonly DoneWait[];
    /** A wait is done: "undo" (✓ Feito, with Desfazer), "now" (✓ Ciente), "done" (the room already took the command
     *  that clears it: Aprovar, Devolver). */
    onresolve?: (wait: DoneWait, how: "undo" | "now" | "done") => void;
  } = $props();
  const uid = $props.id();
  let root = $state<HTMLElement | null>(null);
  let active = true;
  // Per question (its message id): the options picked (a multi-select's), and the answer kept for "Enviar tudo" in a
  // slider.
  let picked = $state<Record<number, number[]>>({}),
    answers = $state<Record<number, string>>({});
  let currentId = $state<number | "review" | null>(null),
    focusAt = $state(0),
    sending = $state(false),
    failed = $state("");
  onDestroy(() => {
    active = false;
  });
  const open = $derived(asks);
  /** The thread's highest wait on you, with no question of your Claude waiting (b › m › t › r). */
  const waitNow = $derived(
    open.length ? undefined : firstDone(waits, ["b", "m", "t", "r"]),
  );
  /** Its actions; "Outra coisa…" last when none of them hands over to the composer. */
  const waitActions = $derived.by((): DoneAction[] => {
    if (!waitNow) return [];
    const list = doneActions(waitNow);
    return list.some((action) => action.effect.kind === "compose")
      ? list
      : [...list, { label: "Outra coisa…", effect: { kind: "compose" } }];
  });
  /** The mark-done request: a delivered thread and no question of your Claude, nor other wait, waiting. */
  const doneMode = $derived(!open.length && !waitNow && !!markDone);
  const slider = $derived(open.length > 1);
  const reviewing = $derived(slider && currentId === "review");
  const current = $derived(
    reviewing
      ? undefined
      : (open.find((ask) => ask.id === currentId) ?? open[0]),
  );
  const view = $derived(current ? askView(current) : undefined);
  const choices = $derived(current ? askChoices(current) : undefined);
  /** A permission's body: what it does, and its input read as a command or fields (an empty one draws no box). */
  const parts = $derived(
    view?.kind === "permission"
      ? permissionParts(view.body, view.header)
      : { about: view?.body ?? "", input: { kind: "none" as const } },
  );
  /** The options and "Outra coisa…" last. */
  const count = $derived(
    waitNow
      ? waitActions.length
      : doneMode
        ? 3
        : (choices?.options.length ?? 0) + 1,
  );
  const answeredAll = $derived(open.every((ask) => ask.id in answers));
  const someAnswered = $derived(open.some((ask) => ask.id in answers));
  // A question answered elsewhere (the terminal, the user center) leaves the slider with its kept answer.
  $effect(() => {
    const ids = new Set(asks.map((ask) => ask.id));
    untrack(() => {
      for (const key of Object.keys(answers))
        if (!ids.has(Number(key))) delete answers[Number(key)];
      if (typeof currentId === "number" && !ids.has(currentId))
        currentId = null;
      if (currentId === "review" && open.length < 2) currentId = null;
    });
  });

  const titleOf = (kind: string) =>
    kind === "plan"
      ? vb.t("Seu Claude quer seguir com este plano")
      : kind === "permission"
        ? vb.t("Seu Claude pede permissão")
        : vb.t("Seu Claude pergunta");
  const tabOf = (ask: Message) => {
    const { header, kind } = askView(ask);
    return (
      header ||
      (kind === "plan"
        ? vb.t("Plano")
        : kind === "permission"
          ? vb.t("Permissão")
          : vb.t("Pergunta"))
    );
  };
  const labelOf = (index: number) =>
    waitNow
      ? vb.t(waitActions[index]?.label ?? "")
      : doneMode
        ? index === 0
          ? vb.t("Marcar feito")
          : index === 1
            ? vb.t("Ainda não")
            : vb.t("Outra coisa…")
        : index < (choices?.options.length ?? 0)
          ? optionLabel(choices?.options[index] ?? "")
          : vb.t("Outra coisa…");
  /** The options of a permission or a plan come from the hook in Portuguese ("Aprovar", "Negar"); the answer stays. */
  const optionLabel = (option: string) =>
    option === "Aprovar"
      ? vb.t("Aprovar")
      : option === "Negar"
        ? vb.t("Negar")
        : option;

  function canFocus() {
    if (!active || !root?.isConnected) return false;
    const focused = document.activeElement;
    return (
      !focused ||
      focused === document.body ||
      root.contains(focused) ||
      !!focused.closest("[data-composer]")
    );
  }
  async function focusOption(index: number) {
    focusAt = Math.max(0, Math.min(index, count - 1));
    await tick();
    if (!canFocus()) return;
    root?.querySelector<HTMLElement>(`[data-ask-option="${focusAt}"]`)?.focus();
  }
  // On a computer the request takes the focus as the composer would (not on a touch screen: no keyboard pops up).
  onMount(() => {
    if (
      !window.matchMedia?.("(pointer: coarse)").matches &&
      !window.matchMedia?.(MOBILE_QUERY).matches
    )
      void focusOption(0);
  });
  // Back from the composer: the focus comes back to the options.
  let wasAway = false;
  $effect(() => {
    const now = away;
    if (wasAway && !now) void focusOption(0);
    wasAway = now;
  });

  function go(target: number | "review") {
    currentId = target;
    failed = "";
    if (target === "review")
      void tick().then(() => {
        if (canFocus())
          root?.querySelector<HTMLElement>("[data-ask-send-all]")?.focus();
      });
    else void focusOption(0);
  }
  function step(by: number) {
    if (!slider) return;
    const tabs: (number | "review")[] = [
      ...open.map((ask) => ask.id),
      "review",
    ];
    const at = tabs.indexOf(reviewing ? "review" : (current?.id ?? -1));
    const next = tabs[(at + by + tabs.length) % tabs.length];
    if (next !== undefined) go(next);
  }
  /** After an answer in a slider: the next question without one, else Revisar. */
  function advance(from: number) {
    const after = open.findIndex((ask) => ask.id === from);
    const rest = [...open.slice(after + 1), ...open.slice(0, after)];
    const next = rest.find((ask) => !(ask.id in answers));
    go(next ? next.id : "review");
  }

  // One client id per question until the room takes its answer: a retry after an unclear failure is the same send.
  const sendIds = new Map<number, string>();
  async function send(list: readonly { ask: Message; text: string }[]) {
    if (sending || !list.length) return;
    onsend?.();
    sending = true;
    failed = "";
    const done: number[] = [];
    for (const { ask, text } of list) {
      const result = await request({
        t: "msg",
        thread: ask.thread,
        text,
        files: [],
        reply_to: ask.id,
        // One answer per question: the room returns the first one if this send repeats.
        client_id:
          sendIds.get(ask.id) ??
          sendIds.set(ask.id, crypto.randomUUID()).get(ask.id)!,
      }).catch((error: unknown) => ({
        ok: false as const,
        error: error instanceof Error ? error.message : "failed",
      }));
      if (!active) return;
      if (!result.ok) {
        failed = vb.t("Não deu pra enviar. Tente de novo.");
        break;
      }
      done.push(ask.id);
      delete answers[ask.id];
    }
    sending = false;
    if (!done.length) return;
    currentId = null;
    onsent(done);
    void focusOption(0);
  }
  /** The answer of the question on screen: sent at once when it is the only one, else kept for "Enviar tudo". */
  function answer(text: string) {
    const ask = current;
    if (!ask || sending || !text.trim()) return;
    if (!slider) {
      void send([{ ask, text }]);
      return;
    }
    answers[ask.id] = text;
    advance(ask.id);
  }
  function sendAll() {
    void send(
      open.flatMap((ask) =>
        ask.id in answers ? [{ ask, text: answers[ask.id]! }] : [],
      ),
    );
  }
  /** "Marcar feito": the same command as the status pill's "Marcar feito" (EpicActions, Book.setEpicStatus). */
  async function markThreadDone() {
    const id = markDone;
    if (!id || sending) return;
    sending = true;
    failed = "";
    const result = await request({
      t: "epic.status",
      id,
      status: "done",
    }).catch((error: unknown) => ({
      ok: false as const,
      error: error instanceof Error ? error.message : "failed",
    }));
    if (!active) return;
    sending = false;
    if (!result.ok) {
      failed = vb.t("Não deu pra enviar. Tente de novo.");
      return;
    }
    onmarked?.();
  }
  /** One action of the thread's wait (waits/doneAction.ts). */
  async function runWait(wait: DoneWait, action: DoneAction) {
    const effect = action.effect;
    if (effect.kind === "compose") {
      // Responder: a reply to the message that waits (m, b), else a message in the thread; sending it resolves it.
      const id = Number(wait.ref.slice(1));
      const message = /^[mb]/.test(wait.ref)
        ? room.messages.find((item) => item.id === id && !item.deleted)
        : undefined;
      ontype(message);
      return;
    }
    if (effect.kind === "resolve") {
      onresolve?.(wait, effect.undo ? "undo" : "now");
      return;
    }
    if (effect.kind !== "command") return;
    sending = true;
    failed = "";
    const result = await request(effect.command).catch((error: unknown) => ({
      ok: false as const,
      error: error instanceof Error ? error.message : "failed",
    }));
    if (!active) return;
    sending = false;
    if (!result.ok) {
      failed = vb.t("Não deu pra enviar. Tente de novo.");
      return;
    }
    onresolve?.(wait, "done");
  }
  function choose(index: number) {
    if (waitNow) {
      const action = waitActions[index];
      if (sending || !action) return;
      focusAt = index;
      void runWait(waitNow, action);
      return;
    }
    if (doneMode) {
      if (sending || index < 0 || index >= count) return;
      focusAt = index;
      if (index === 0) void markThreadDone();
      else if (index === 1) ondismiss?.();
      else typeHere();
      return;
    }
    const ask = current;
    if (!ask || !choices || sending || index < 0 || index >= count) return;
    focusAt = index;
    if (index === choices.options.length) {
      typeHere();
      return;
    }
    if (choices.multi) {
      const now = picked[ask.id] ?? [];
      picked[ask.id] = now.includes(index)
        ? now.filter((i) => i !== index)
        : [...now, index];
      return;
    }
    answer(choices.options[index]!);
  }
  function confirmMulti() {
    const ask = current;
    if (!ask || !choices) return;
    answer(answerText(choices, picked[ask.id] ?? [], ""));
  }
  /** "Outra coisa…" or Esc: the composer takes over. On a question, it answers that question (the options picked in a
   *  multi-select come along); in Revisar or on "Marcar feito", it is a normal message. */
  function typeHere() {
    if (sending) return;
    const ask = waitNow || doneMode || reviewing ? undefined : current;
    const prefill =
      ask && choices?.multi
        ? answerText(choices, picked[ask.id] ?? [], "")
        : "";
    ontype(ask, prefill || undefined);
  }

  function blocked(event: KeyboardEvent) {
    const target = event.target;
    if (
      document.querySelector(
        'dialog[open],[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"]',
      )
    )
      return true;
    if (!(target instanceof HTMLElement)) return false;
    if (root?.contains(target)) return false;
    // Keys belong to the request only from inside it, or when nothing else has the focus.
    return target !== document.body && target !== document.documentElement;
  }
  function keydown(event: KeyboardEvent) {
    if (
      !active ||
      away ||
      !root?.isConnected ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      blocked(event)
    )
      return;
    const key = event.key;
    if (key === "Escape") {
      event.preventDefault();
      // While answers go out the request stays: leaving it would stop a multi-answer send halfway.
      typeHere();
      return;
    }
    if (slider && (key === "ArrowLeft" || key === "ArrowRight")) {
      event.preventDefault();
      step(key === "ArrowRight" ? 1 : -1);
      return;
    }
    if (reviewing) {
      if (key === "Enter" && someAnswered) {
        event.preventDefault();
        sendAll();
      }
      return;
    }
    if (/^[1-9]$/.test(key) && Number(key) <= count) {
      event.preventDefault();
      choose(Number(key) - 1);
      return;
    }
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      void focusOption(
        (focusAt + (key === "ArrowDown" ? 1 : count - 1)) % count,
      );
      return;
    }
    if (key === "Enter" && !event.shiftKey) {
      const target = event.target;
      // A focused control other than an option (a tab, Enviar, Enviar tudo) does its own Enter.
      if (
        target instanceof HTMLElement &&
        root?.contains(target) &&
        !target.hasAttribute("data-ask-option")
      )
        return;
      event.preventDefault();
      choose(focusAt);
    }
  }
</script>

{#snippet option(
  index: number,
  role: "radio" | "checkbox" | undefined,
  on: boolean,
  muted: boolean,
  edited: boolean,
)}<button
    type="button"
    {role}
    aria-checked={role ? on : undefined}
    data-ask-option={index}
    tabindex={focusAt === index ? 0 : -1}
    disabled={sending}
    onfocus={() => (focusAt = index)}
    onclick={() => choose(index)}
    class={cn(
      "group flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left font-sans text-sm text-foreground transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-default disabled:opacity-60 md:min-h-9",
      on
        ? "border-primary bg-primary/10"
        : "border-transparent bg-background hover:border-border",
      focusAt === index && "border-border",
    )}
    ><span
      aria-hidden="true"
      class={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-md border border-border text-xs tabular-nums",
        on
          ? "border-primary bg-primary text-primary-foreground"
          : "text-muted-foreground",
      )}
      >{#if on}<Icon icon="check" size={12} />{:else if index < 9}{index +
          1}{/if}</span
    ><span
      class={cn("min-w-0 flex-1 break-words", muted && "text-muted-foreground")}
      >{labelOf(index)}</span
    >{#if edited}<Icon icon="pencil-01" size={14} />{/if}</button
  >{/snippet}

<svelte:window onkeydown={keydown} />
<section
  bind:this={root}
  hidden={away}
  data-composer-ask
  aria-label={waitNow
    ? vb.t(doneTitle(waitNow))
    : doneMode
      ? vb.t("Marcar a thread como feita")
      : vb.t("Pedido do seu Claude")}
  class={cn(
    "relative flex shrink-0 flex-col bg-background font-sans text-sm text-foreground",
    COMPOSER_FRAME,
  )}
>
  <div
    class={cn(
      COMPOSER_BOX,
      "flex min-w-0 flex-col gap-3 p-3 animate-step-in motion-reduce:animate-none",
    )}
  >
    {#if slider}<div
        role="tablist"
        aria-label={vb.t("Pedidos do seu Claude")}
        data-ask-tabs
        class="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 pb-0.5"
      >
        {#each open as ask, index (ask.id)}{@const on =
            current?.id === ask.id}<button
            type="button"
            role="tab"
            id="{uid}-tab-{ask.id}"
            aria-selected={on}
            data-ask-tab={ask.id}
            tabindex={on ? 0 : -1}
            class={cn(
              "flex h-7 max-w-40 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border px-2.5 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-ring",
              on
                ? "bg-foreground text-background"
                : "bg-background text-muted-foreground hover:text-foreground",
            )}
            onclick={() => go(ask.id)}
            >{#if ask.id in answers}<Icon icon="check" size={12} />{:else}<span
                aria-hidden="true">{index + 1}</span
              >{/if}<span class="truncate">{tabOf(ask)}</span></button
          >{/each}<button
          type="button"
          role="tab"
          aria-selected={reviewing}
          data-ask-tab="review"
          tabindex={reviewing ? 0 : -1}
          class={cn(
            "flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border px-2.5 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-ring",
            reviewing
              ? "bg-foreground text-background"
              : "bg-background text-muted-foreground hover:text-foreground",
          )}
          onclick={() => go("review")}
          ><Icon icon="list" size={12} />{vb.t("Revisar")}</button
        >
      </div>{/if}

    {#if waitNow}<div
        data-ask-wait={waitNow.ref}
        role="group"
        aria-labelledby="{uid}-title"
        class="flex min-w-0 flex-col gap-3"
      >
        <div class="flex min-w-0 items-start gap-2">
          <span
            aria-hidden="true"
            class={cn(
              "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-background",
              waitNow.ref.startsWith("b")
                ? "text-destructive"
                : "text-brand-purple-text",
            )}><Icon icon={BADGE_ICON_OF(waitNow.ref)} size={14} /></span
          >
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <p id="{uid}-title" class="m-0 font-medium leading-6">
              {vb.t(doneTitle(waitNow))}
            </p>
            {#if waitNow.text}<p
                class="m-0 line-clamp-3 break-words text-muted-foreground"
              >
                {waitNow.text}
              </p>{/if}
          </div>
        </div>
        <div data-ask-options class="flex min-w-0 flex-col gap-1">
          {#each waitActions as action, index (action.label)}{@render option(
              index,
              undefined,
              false,
              !action.primary && action.effect.kind !== "compose",
              false,
            )}{/each}
        </div>
        <small
          aria-hidden="true"
          class="hidden text-xs text-muted-foreground md:block"
          >{vb.t("1–9 escolhe · Enter confirma · Esc escreve")}</small
        >
      </div>
    {:else if doneMode}<div
        data-ask-mark-done={markDone}
        role="group"
        aria-labelledby="{uid}-title"
        class="flex min-w-0 flex-col gap-3"
      >
        <div class="flex min-w-0 items-start gap-2">
          <span
            aria-hidden="true"
            class="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-background text-success"
            ><Icon icon="check-circle" size={14} /></span
          >
          <p id="{uid}-title" class="m-0 min-w-0 flex-1 font-medium leading-6">
            {vb.t("Isso foi entregue. Marcar a thread como feita?")}
          </p>
        </div>
        <!-- "Outra coisa…" is an action, not a choice: it sits after the radiogroup, with the same look. -->
        <div data-ask-options class="flex min-w-0 flex-col gap-1">
          <div
            role="radiogroup"
            aria-labelledby="{uid}-title"
            class="flex min-w-0 flex-col gap-1"
          >
            {@render option(0, "radio", false, false, false)}{@render option(
              1,
              "radio",
              false,
              true,
              false,
            )}
          </div>
          {@render option(2, undefined, false, false, false)}
        </div>
        <small
          aria-hidden="true"
          class="hidden text-xs text-muted-foreground md:block"
          >{vb.t("1–3 escolhe · Enter confirma · Esc escreve")}</small
        >
      </div>
    {:else if reviewing}<div
        data-ask-review
        class="flex min-w-0 flex-col gap-2"
      >
        <p class="m-0 font-medium">{vb.t("Revise suas respostas")}</p>
        <ol class="m-0 flex list-none flex-col gap-1 p-0">
          {#each open as ask (ask.id)}<li>
              <button
                type="button"
                data-ask-review-item={ask.id}
                class="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border-0 bg-background px-3 py-2 text-left font-sans text-sm text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                onclick={() => go(ask.id)}
                ><span class="shrink-0 text-muted-foreground">{tabOf(ask)}</span
                ><span
                  class={cn(
                    "min-w-0 flex-1 truncate text-right",
                    ask.id in answers
                      ? "font-medium"
                      : "italic text-muted-foreground",
                  )}
                  >{ask.id in answers
                    ? optionLabel(answers[ask.id] ?? "")
                    : vb.t("sem resposta")}</span
                ><Icon icon="pencil-01" size={14} /></button
              >
            </li>{/each}
        </ol>
        <div class="flex flex-wrap items-center justify-end gap-2">
          {#if !answeredAll}<small class="mr-auto text-muted-foreground"
              >{vb.t("Só as respondidas vão agora.")}</small
            >{/if}<Button
            size="sm"
            data-ask-send-all
            disabled={!someAnswered || sending}
            aria-busy={sending || undefined}
            onclick={sendAll}
            >{#if sending}<Spinner size="sm" />{/if}{vb.t(
              "Enviar tudo",
            )}</Button
          >
        </div>
      </div>
    {:else if current && view && choices}<div
        data-ask={current.id}
        data-ask-kind={view.kind}
        role={slider ? "tabpanel" : "group"}
        aria-labelledby={slider ? `${uid}-tab-${current.id}` : `${uid}-title`}
        class="flex min-w-0 flex-col gap-3"
      >
        <div class="flex min-w-0 items-start gap-2">
          <span
            aria-hidden="true"
            class="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-background text-muted-foreground"
            ><Icon icon="clock" size={14} /></span
          >
          <p id="{uid}-title" class="m-0 min-w-0 flex-1 leading-6">
            <span class="font-medium">{titleOf(view.kind)}</span
            >{#if view.header}<span class="text-muted-foreground"
                >{` · ${view.header}`}</span
              >{/if}
          </p>
        </div>
        {#if parts.about || parts.input.kind !== "none"}<div
            data-ask-body
            class="flex max-h-[35dvh] min-w-0 flex-col gap-2 overflow-y-auto rounded-lg bg-background px-3 py-2"
          >
            {#if parts.about}<RichContent
                text={parts.about}
                {room}
                actions={{ navigate, openFile: () => {} }}
                names={vb.knownNames}
                pageUrl={vb.pageUrl}
                t={vb.t}
              />{/if}<AskInput input={parts.input} />
          </div>{/if}

        <div data-ask-options class="flex min-w-0 flex-col gap-1">
          <div
            role={choices.multi ? "group" : "radiogroup"}
            aria-labelledby="{uid}-title"
            class="flex min-w-0 flex-col gap-1"
          >
            {#each choices.options as label, index (index)}{@render option(
                index,
                choices.multi ? "checkbox" : "radio",
                choices.multi
                  ? (picked[current.id] ?? []).includes(index)
                  : answers[current.id] === label,
                false,
                false,
              )}{/each}
          </div>
          {@render option(
            choices.options.length,
            undefined,
            false,
            false,
            false,
          )}
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <small
            aria-hidden="true"
            class="hidden text-xs text-muted-foreground md:inline"
            >{slider
              ? vb.t("1–9 escolhe · ←/→ muda de pedido · Esc escreve")
              : vb.t("1–9 escolhe · Enter confirma · Esc escreve")}</small
          >{#if choices.multi}<Button
              size="sm"
              data-ask-confirm
              disabled={sending || !(picked[current.id] ?? []).length}
              aria-busy={sending || undefined}
              onclick={confirmMulti}
              >{#if sending}<Spinner size="sm" />{/if}{slider
                ? vb.t("Próxima")
                : vb.t("Enviar")}</Button
            >{/if}
        </div>
      </div>{/if}
    {#if sending && !reviewing}<p
        role="status"
        class="m-0 text-xs text-muted-foreground"
      >
        {vb.t("Enviando…")}
      </p>{/if}
    {#if failed}<p role="alert" class="m-0 text-xs text-destructive">
        {failed}
      </p>{/if}
  </div>
</section>
