<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import { translateFailure } from "../snackbar/errors";
  import type { Message, Room } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { RequestRoomCommand } from "../../app/roomConnection";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import { cn } from "../../lib/studio/utils";
  import RichContent from "../rich-text/RichContent.svelte";
  import { permissionParts } from "../chat-interactive/permissionInput";
  import AskInput from "./AskInput.svelte";
  import {
    alwaysLabel,
    answerText,
    askChoices,
    askRule,
    askView,
  } from "./asks";
  import { COMPOSER_BOX, COMPOSER_FRAME } from "./shape";
  import {
    doneActions,
    doneTitle,
    firstDone,
    reviewWho,
    type DoneAction,
    type DoneWait,
  } from "../waits/doneAction";
  import { reviewAsk } from "../../../shared/reviewAsk";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { agentVia } from "../../lib/components/agent";
  import { KBD_CLASS } from "../app-navigation/shortcut";
  import { BADGE_ICON, type BadgeKind } from "../waits/badge";
  const BADGE_ICON_OF = (ref: string) =>
    BADGE_ICON[(ref[0] ?? "m") as BadgeKind] ?? BADGE_ICON.m;

  /**
   * "The composer becomes the request" (PO, Dec 2026, variant E, like Claude Code's question): your Claude's questions
   * that wait on you in this thread, in the composer's place. Options are numbered: a click, 1–9, or Enter on the
   * focused one (↑/↓ move) picks. The last one, "Outra coisa…", is an option like the others (as Claude Code's "Type
   * something"): it hands over to the composer, whose text answers the question. The x at the top right, or Esc, closes
   * the request without an answer (Valls, Dec 2026: Esc is leave): the room marks its questions closed "dismissed"
   * (ask.dismiss), so they do not come back on reload or on another device. Several questions are a slider: ←/→ move, an answer goes to the next one, and
   * "Revisar" shows every answer before "Enviar tudo". One question alone is sent at once (no confirmation, #718).
   * With no question of your Claude, the thread's other waits on you (`waits`: b, m, t, r) come first, the highest
   * one, with its actions from waits/doneAction.ts: Responder / ✓ Feito (m, b). A task of yours in review (t) is its
   * own card ("Pedido de ok", Pamela, deco.chat thread 3bf05c29): who asks, the task, one line of what was delivered
   * and the link (shared/reviewAsk.ts), then Aprovar (1), Pedir ajuste (2: a one-line reason to the agent, and the task
   * goes back to doing) and Depois (Esc: back to the pill). With no link, "Pedir o link" asks the agent for it.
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
    waits = [],
    onresolve,
    onclose,
  }: {
    asks: readonly Message[];
    room: Room;
    vb: ChatBridge;
    request: RequestRoomCommand;
    navigate: (id: number) => void;
    /** "Outra coisa…": the composer takes over. With a question, what you type there answers it (a reply to it);
     *  `prefill` is the options already picked in a multi-select. Without one, it is a normal message. */
    ontype: (ask: Message | undefined, prefill?: string) => void;
    /** The composer has the turn: the request stays (with its kept answers) but hidden, and its keys are off. */
    away?: boolean;
    /** The room took these answers: the composer drops their questions now, before the room's update. */
    onsent: (ids: number[]) => void;
    /** The composer's own send hook (the room asks for notifications on the first send). */
    onsend?: () => void;
    /** The thread's waits on you that the bar handles (b, m, t: waits/doneAction.ts), yours alone. */
    waits?: readonly DoneWait[];
    /** A wait is done: "undo" (✓ Feito, with Desfazer), "now" (✓ Ciente), "done" (the room already took the command
     *  that clears it: Aprovar, Devolver). */
    onresolve?: (wait: DoneWait, how: "undo" | "now" | "done") => void;
    /** The x or Esc on a wait (not a question): it folds back to its pill over the composer. */
    onclose?: () => void;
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
    // What did not go (a `t()` key) and its "Tentar de novo" (ds-aviso v4: "Não enviada · Tentar de novo" under the
    // buttons). A known reason ("Muitas tentativas.", a refusal) is its own sentence, with no button.
    failed = $state(""),
    again = $state<(() => void) | null>(null);
  function fail(error: string, action: string, retry: () => void) {
    const f = translateFailure(error, action);
    failed = f.text;
    again = f.action ? retry : null;
  }
  onDestroy(() => {
    active = false;
  });
  const open = $derived(asks);
  /** The thread's highest wait on you, with no question of your Claude waiting (b › m › t › r). */
  const waitNow = $derived(
    open.length ? undefined : firstDone(waits, ["b", "m", "t"]),
  );
  /** A task of yours in review: its card, not the list (Pedido de ok). */
  const review = $derived(!!waitNow?.ref.startsWith("t"));
  const ask = $derived(review ? reviewAsk(waitNow?.about) : {});
  const who = $derived(waitNow ? reviewWho(waitNow) : undefined);
  const whoName = $derived(who ? (who.known ? who.name : vb.t(who.name)) : "");
  /** The agent's post the card read (its avatar), when the room has it loaded. */
  const askPost = $derived(
    ask.msg === undefined
      ? undefined
      : room.messages.find((item) => item.id === ask.msg && !item.deleted),
  );
  const askLink = $derived.by(() => {
    if (!ask.url) return undefined;
    const gh =
      /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(?:pull|issues)\/(\d+))?/.exec(
        ask.url,
      );
    return gh
      ? {
          kind: "github" as const,
          label: gh[3] ? `${gh[1]}/${gh[2]} #${gh[3]}` : `${gh[1]}/${gh[2]}`,
        }
      : { kind: "preview" as const, label: vb.t("Prévia") };
  });
  /** "Pedir ajuste" open: the reason's field takes the buttons' place. */
  let adjusting = $state(false),
    reason = $state(""),
    linkAsked = $state(""),
    reasonField = $state<HTMLInputElement | null>(null);
  $effect(() => {
    const ref = waitNow?.ref;
    untrack(() => {
      if (adjusting && !ref?.startsWith("t")) adjusting = false;
      if (linkAsked && linkAsked !== ref) linkAsked = "";
    });
  });
  /** Its actions; "Outra coisa…" last when none of them hands over to the composer. */
  const waitActions = $derived.by((): DoneAction[] => {
    if (!waitNow) return [];
    const list = doneActions(waitNow);
    return review || list.some((action) => action.effect.kind === "compose")
      ? list
      : [...list, { label: "Outra coisa…", effect: { kind: "compose" } }];
  });
  const slider = $derived(open.length > 1);
  const reviewing = $derived(slider && currentId === "review");
  const current = $derived(
    reviewing
      ? undefined
      : (open.find((ask) => ask.id === currentId) ?? open[0]),
  );
  const view = $derived(current ? askView(current) : undefined);
  const choices = $derived(current ? askChoices(current) : undefined);
  /** "Aprovar sempre para <host>": the rule that this permission makes (its tool and the host of its URLs), or none. */
  const rule = $derived(current ? askRule(current) : null);
  /** The rows of the list, in order: the options, "Aprovar sempre para <host>" right after Aprovar when a rule can be
   *  made (an option like the others: a click or its number), and "Outra coisa…" last. `at` is the option's index in
   *  `choices.options`. */
  type Row =
    { kind: "option"; at: number } | { kind: "always" } | { kind: "type" };
  const rows = $derived.by((): Row[] => {
    const options = choices?.options ?? [];
    const list: Row[] = options.map((_, at) => ({ kind: "option", at }));
    const approve = options.indexOf("Aprovar");
    if (rule && !choices?.multi && approve >= 0)
      list.splice(approve + 1, 0, { kind: "always" });
    return [...list, { kind: "type" }];
  });
  /** A permission's body: what it does, and its input read as a command or fields (an empty one draws no box). */
  const parts = $derived(
    view?.kind === "permission"
      ? permissionParts(view.body, view.header)
      : { about: view?.body ?? "", input: { kind: "none" as const } },
  );
  const count = $derived(waitNow ? waitActions.length : rows.length);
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
  function labelOf(index: number) {
    if (waitNow) return vb.t(waitActions[index]?.label ?? "");
    const row = rows[index];
    if (row?.kind === "option")
      return optionLabel(choices?.options[row.at] ?? "");
    if (row?.kind === "always" && rule) return alwaysLabel(rule, vb.t);
    return vb.t("Outra coisa…");
  }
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
    again = null;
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
    again = null;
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
        sent_via: "web",
      }).catch((error: unknown) => ({
        ok: false as const,
        error: error instanceof Error ? error.message : "failed",
      }));
      if (!active) return;
      if (!result.ok) {
        fail(result.error, "Não enviada", () => void send(list));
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
    if (effect.kind === "adjust") {
      adjusting = true;
      reason = "";
      failed = "";
      again = null;
      await tick();
      reasonField?.focus();
      return;
    }
    if (effect.kind === "dismiss") {
      onclose?.();
      return;
    }
    if (effect.kind !== "command") return;
    sending = true;
    failed = "";
    again = null;
    const result = await request(effect.command).catch((error: unknown) => ({
      ok: false as const,
      error: error instanceof Error ? error.message : "failed",
    }));
    if (!active) return;
    sending = false;
    if (!result.ok) {
      fail(result.error, "Não enviada", () => void runWait(wait, action));
      return;
    }
    onresolve?.(wait, "done");
  }
  /** A line to the agent in the task's thread, as a reply to the post the card read (so the agent gets it). */
  const lineIds = new Map<string, string>();
  async function toAgent(wait: DoneWait, text: string, key: string) {
    return request({
      t: "msg",
      thread: wait.thread,
      text,
      files: [],
      ...(ask.msg !== undefined ? { reply_to: ask.msg } : {}),
      client_id:
        lineIds.get(key) ?? lineIds.set(key, crypto.randomUUID()).get(key)!,
      sent_via: "web",
    }).catch((error: unknown) => ({
      ok: false as const,
      error: error instanceof Error ? error.message : "failed",
    }));
  }
  /** Pedir ajuste → Enviar: "“<task>”: <reason>" to the agent, then the task goes back to doing. */
  async function sendAdjust() {
    const wait = waitNow,
      text = reason.trim();
    if (!wait || !text || sending) return;
    onsend?.();
    sending = true;
    failed = "";
    again = null;
    const sent = await toAgent(
      wait,
      `“${wait.text}”: ${text}`,
      `adjust:${wait.ref}:${text}`,
    );
    if (!active) return;
    if (!sent.ok) {
      sending = false;
      fail(sent.error, "Não enviada", () => void sendAdjust());
      return;
    }
    const back = () =>
      request({
        t: "task.status",
        id: wait.ref.slice(1),
        status: "doing",
      }).catch((error: unknown) => ({
        ok: false as const,
        error: error instanceof Error ? error.message : "failed",
      }));
    const moved = await back();
    if (!active) return;
    sending = false;
    if (!moved.ok) {
      // The line went: only the task's move is tried again.
      fail(moved.error, "Não deu para mover a tarefa.", () => {
        sending = true;
        void back().then((result) => {
          if (!active) return;
          sending = false;
          if (result.ok) onresolve?.(wait, "done");
          else fail(result.error, "Não deu para mover a tarefa.", () => {});
        });
      });
      return;
    }
    adjusting = false;
    onresolve?.(wait, "done");
  }
  /** "Pedir o link": the agent is asked for the delivery's link in the thread. */
  async function askLinkOf() {
    const wait = waitNow;
    if (!wait || sending) return;
    sending = true;
    failed = "";
    again = null;
    const sent = await toAgent(
      wait,
      vb.t("“{title}”: manda o link da entrega?", { title: wait.text }),
      `link:${wait.ref}`,
    );
    if (!active) return;
    sending = false;
    if (!sent.ok) {
      fail(sent.error, "Não enviada", () => void askLinkOf());
      return;
    }
    linkAsked = wait.ref;
  }
  function choose(index: number) {
    if (waitNow) {
      const action = waitActions[index];
      if (sending || !action) return;
      focusAt = index;
      void runWait(waitNow, action);
      return;
    }
    const ask = current;
    const row = rows[index];
    if (!ask || !choices || sending || !row) return;
    focusAt = index;
    if (row.kind === "type") {
      typeHere();
      return;
    }
    if (row.kind === "always") {
      void always();
      return;
    }
    if (choices.multi) {
      const now = picked[ask.id] ?? [];
      picked[ask.id] = now.includes(row.at)
        ? now.filter((i) => i !== row.at)
        : [...now, row.at];
      return;
    }
    answer(choices.options[row.at]!);
  }
  /** "Aprovar sempre para <host>": the room keeps the rule (yours, for your agents in this room), then this ask is
   *  approved as with Aprovar. A later ask that the rule matches is approved by the room and never shows. */
  async function always() {
    const ask = current,
      made = rule;
    if (!ask || !made || sending) return;
    onsend?.();
    sending = true;
    failed = "";
    again = null;
    const result = await request({
      t: "approveRule.add",
      tool: made.tool,
      host: made.host ?? null,
    }).catch((error: unknown) => ({
      ok: false as const,
      error: error instanceof Error ? error.message : "failed",
    }));
    if (!active) return;
    sending = false;
    if (!result.ok) {
      fail(result.error, "Não deu para criar a regra.", () => void always());
      return;
    }
    answer("Aprovar");
  }
  function confirmMulti() {
    const ask = current;
    if (!ask || !choices) return;
    answer(answerText(choices, picked[ask.id] ?? [], ""));
  }
  /** "Outra coisa…": the composer takes over. On a question, it answers that question (the options picked in a
   *  multi-select come along); in Revisar or on a wait, it is a normal message. */
  function typeHere() {
    if (sending) return;
    const ask = waitNow || reviewing ? undefined : current;
    const prefill =
      ask && choices?.multi
        ? answerText(choices, picked[ask.id] ?? [], "")
        : "";
    ontype(ask, prefill || undefined);
  }

  /** The x or Esc: closes the request without an answer. Every question on screen (the slider's too) is closed in the
   *  room (ask.dismiss); a wait folds back to its pill. While answers go out it waits: leaving would stop a multi-answer
   *  send halfway. */
  async function dismiss() {
    if (sending) return;
    if (waitNow) {
      onclose?.();
      return;
    }
    const ids = open.map((ask) => ask.id);
    if (!ids.length) return;
    sending = true;
    failed = "";
    again = null;
    const done: number[] = [];
    for (const id of ids) {
      const result = await request({ t: "ask.dismiss", id }).catch(
        (error: unknown) => ({
          ok: false as const,
          error: error instanceof Error ? error.message : "failed",
        }),
      );
      if (!active) return;
      if (result.ok) done.push(id);
    }
    sending = false;
    if (done.length < ids.length)
      fail("failed", "Não deu para fechar.", () => void dismiss());
    if (!done.length) return;
    for (const id of done) delete answers[id];
    currentId = null;
    onsent(done);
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
    // The reason's field keeps its keys: Esc goes back to the buttons, Enter sends (its form).
    if (adjusting) {
      if (key === "Escape" && !sending) {
        event.preventDefault();
        adjusting = false;
        failed = "";
        again = null;
        void focusOption(1);
      }
      return;
    }
    if (key === "Escape") {
      event.preventDefault();
      void dismiss();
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
    if (review) {
      if (key === "1" || key === "2") {
        event.preventDefault();
        choose(Number(key) - 1);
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
    data-ask-always={!waitNow && rows[index]?.kind === "always"
      ? ""
      : undefined}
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
  aria-label={review
    ? `${whoName} ${vb.t("terminou uma tarefa sua e pede seu ok")}`
    : waitNow
      ? vb.t(doneTitle(waitNow))
      : vb.t("Pedido do seu Claude")}
  class={cn(
    "relative flex shrink-0 flex-col bg-background font-sans text-sm text-foreground",
    COMPOSER_FRAME,
  )}
>
  <div
    class={cn(
      COMPOSER_BOX,
      "relative flex min-w-0 flex-col gap-3 p-3 animate-step-in motion-reduce:animate-none",
    )}
  >
    {#if !review}<IconButton
        label={waitNow ? vb.t("Fechar") : vb.t("Fechar sem responder")}
        size="icon-xs"
        data-ask-close
        disabled={sending}
        class="absolute top-2.5 right-2.5 text-muted-foreground hover:bg-secondary-hover hover:text-foreground"
        onclick={() => void dismiss()}><Icon icon="x" size={14} /></IconButton
      >{/if}
    {#if slider}<div
        role="tablist"
        aria-label={vb.t("Pedidos do seu Claude")}
        data-ask-tabs
        class="-mx-1 -mt-0.5 flex min-w-0 gap-1 overflow-x-auto px-1 pt-0.5 pr-8 pb-0.5"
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

    {#if waitNow && review}<div
        data-ask-wait={waitNow.ref}
        data-review-card
        role="group"
        aria-labelledby="{uid}-title"
        class="flex min-w-0 flex-col gap-3"
      >
        <div class="flex min-w-0 flex-col gap-1">
          <div
            class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"
          >
            <Avatar
              subject={{
                kind: "agent",
                via: askPost ? agentVia(askPost) : null,
              }}
              size="2xs"
            /><span id="{uid}-title" class="min-w-0 flex-1 truncate"
              ><span class="font-medium text-foreground">{whoName}</span>
              {vb.t("terminou uma tarefa sua e pede seu ok")}</span
            >{#if waitNow.ts}<time
                class="shrink-0 tabular-nums"
                datetime={new Date(waitNow.ts).toISOString()}
                >{vb.hhmm(waitNow.ts)}</time
              >{/if}
          </div>
          <p
            data-review-title
            class="m-0 break-words text-sm leading-6 font-medium text-foreground"
          >
            {waitNow.text}
          </p>
        </div>
        <div class="flex min-w-0 flex-col gap-2">
          {#if ask.summary}<p
              data-review-summary
              class="m-0 line-clamp-2 break-words text-sm text-muted-foreground"
            >
              {ask.summary}
            </p>{/if}
          {#if ask.url && askLink}<div
              data-review-link
              class="flex min-w-0 items-center gap-2"
            >
              {#if askLink.kind === "github"}<a
                  href={ask.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  data-rich-link="github"
                  class="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground underline decoration-current/35 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
                  ><svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    fill="currentColor"
                    class="size-4 shrink-0"
                    ><path
                      d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
                    ></path></svg
                  ><span class="truncate">{askLink.label}</span></a
                >{:else}<Button
                  variant="link"
                  size="xs"
                  href={ask.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  data-review-preview
                  class="h-auto px-0"
                  >{askLink.label}<Icon
                    icon="link-external-01"
                    size={12}
                  /></Button
                >{/if}
            </div>{:else}<div
              data-review-nolink
              class="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground"
            >
              <Icon icon="link-01" size={12} /><span
                >{vb.t("Sem link da entrega")} ·</span
              >{#if linkAsked === waitNow.ref}<span data-review-link-asked
                  >{vb.t("Pedido enviado")}</span
                >{:else}<Button
                  variant="link"
                  size="xs"
                  data-review-ask-link
                  class="h-auto px-0 text-xs font-medium"
                  disabled={sending}
                  onclick={() => void askLinkOf()}
                  >{vb.t("Pedir o link")}</Button
                >{/if}
            </div>{/if}
        </div>
        {#if adjusting}<form
            data-review-adjust-form
            class="flex min-w-0 flex-col gap-1.5"
            onsubmit={(event) => {
              event.preventDefault();
              void sendAdjust();
            }}
          >
            <div class="flex min-w-0 items-center gap-2">
              <Input
                bind:ref={reasonField}
                bind:value={reason}
                data-review-reason
                placeholder={vb.t("O que ajustar?")}
                aria-label={vb.t("O que ajustar?")}
                disabled={sending}
                class="h-9 min-w-0 flex-1"
              /><Button
                type="submit"
                data-review-adjust-send
                disabled={sending || !reason.trim()}
                aria-busy={sending || undefined}
                class="h-9"
                >{#if sending}<Spinner size="sm" />{/if}{vb.t("Enviar")}</Button
              ><Button
                variant="ghost"
                data-review-adjust-cancel
                disabled={sending}
                class="h-9 md:hidden"
                onclick={() => {
                  adjusting = false;
                  failed = "";
                  again = null;
                }}>{vb.t("Cancelar")}</Button
              >
            </div>
            <small class="text-xs text-muted-foreground"
              >{who?.known
                ? vb.t("Vai pro {name} nesta thread · Esc cancela", {
                    name: whoName,
                  })
                : vb.t("Vai pro agent nesta thread · Esc cancela")}</small
            >
          </form>{:else}<div
            data-ask-options
            class="flex min-w-0 flex-wrap items-center gap-2"
          >
            <Button
              size="sm"
              data-ask-option="0"
              data-review-approve
              disabled={sending}
              class="max-md:h-10"
              onclick={() => choose(0)}
              >{vb.t("Aprovar")}<kbd
                aria-hidden="true"
                class={cn(
                  KBD_CLASS,
                  "hidden border-primary-foreground/30 bg-transparent text-primary-foreground/80 md:inline",
                )}>1</kbd
              ></Button
            ><Button
              size="sm"
              variant="outline"
              data-ask-option="1"
              data-review-adjust
              disabled={sending}
              class="max-md:h-10"
              onclick={() => choose(1)}
              >{vb.t("Pedir ajuste")}<kbd
                aria-hidden="true"
                class={cn(KBD_CLASS, "hidden md:inline")}>2</kbd
              ></Button
            ><span class="flex-1"></span><Button
              size="sm"
              variant="ghost"
              data-ask-option="2"
              data-review-later
              disabled={sending}
              class="max-md:h-10"
              onclick={() => choose(2)}>{vb.t("Depois")}</Button
            >
          </div>{/if}
      </div>
    {:else if waitNow}<div
        data-ask-wait={waitNow.ref}
        role="group"
        aria-labelledby="{uid}-title"
        class="flex min-w-0 flex-col gap-3"
      >
        <div class="flex min-w-0 items-start gap-2 pr-7">
          <span
            aria-hidden="true"
            class={cn(
              "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-background",
              waitNow.ref.startsWith("b")
                ? "text-destructive-text"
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
          >{vb.t("1–9 escolhe · Enter confirma · Esc fecha")}</small
        >
      </div>
    {:else if reviewing}<div
        data-ask-review
        class="flex min-w-0 flex-col gap-2"
      >
        <p class="m-0 pr-7 font-medium">{vb.t("Revise suas respostas")}</p>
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
        <div class="flex min-w-0 items-start gap-2 pr-7">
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
            {#each rows as row, index (index)}{#if row.kind !== "type"}{@render option(
                  index,
                  choices.multi ? "checkbox" : "radio",
                  row.kind === "option" &&
                    (choices.multi
                      ? (picked[current.id] ?? []).includes(row.at)
                      : answers[current.id] === choices.options[row.at]),
                  false,
                  false,
                )}{/if}{/each}
          </div>
          {@render option(rows.length - 1, undefined, false, false, false)}
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <small
            aria-hidden="true"
            class="hidden text-xs text-muted-foreground md:inline"
            >{slider
              ? vb.t("1–9 escolhe · ←/→ muda de pedido · Esc fecha")
              : vb.t("1–9 escolhe · Enter confirma · Esc fecha")}</small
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
    {#if failed}<p
        role="alert"
        data-ask-failed
        class="m-0 flex min-h-6 flex-wrap items-center gap-x-1 text-xs"
      >
        <span class="flex items-center gap-1 text-destructive-text"
          ><Icon icon="alert-circle" size={12} />{vb.t(failed)}</span
        >{#if again}{@const retry = again}<span
            aria-hidden="true"
            class="text-muted-foreground">·</span
          ><Button
            variant="link"
            size="sm"
            data-ask-retry
            class="h-auto px-1 text-xs"
            disabled={sending}
            onclick={() => {
              failed = "";
              again = null;
              again = null;
              retry();
            }}>{vb.t("Tentar de novo")}</Button
          >{/if}
      </p>{/if}
  </div>
</section>
