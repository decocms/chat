<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import type { Message, Room } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { cn } from "../../lib/studio/utils";
  import RichContent from "../rich-text/RichContent.svelte";
  import { permissionParts } from "../chat-interactive/permissionInput";
  import AskInput from "./AskInput.svelte";
  import { askMarkKey, askMarks, NO_MARK } from "./askMarks";
  import { pressKey } from "./slotMachine";
  import {
    alwaysLabel,
    answerText,
    askChoices,
    askRule,
    askTitle,
    askView,
    type ApproveRuleKey,
  } from "./asks";

  /**
   * The open request of the composer's slot: your Claude's questions that wait on you in this thread, under their row.
   * Options are numbered: a click, 1–9, or Enter on the focused one (↑/↓ move) picks. The last one, "Outra coisa…",
   * hands over to the composer, whose text answers the question. Esc folds the card and keeps what you marked
   * (askMarks.ts); only the row's x closes a question without an answer. Several questions are a slider: ←/→ move, an
   * answer goes to the next one, and "Revisar" shows every answer before "Enviar tudo". One question alone is sent at
   * once (no confirmation, #718). The keys work only while the card is open, and never while you type.
   */
  let {
    asks,
    room,
    vb,
    navigate,
    sending,
    onanswer,
    onalways,
    ontype,
    onfold,
    onleft,
    onchanged,
    early,
  }: {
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
     *     *  picked in a multi-select. */
    ontype: (ask: Message, prefill?: string) => void;
    onfold: () => void;
    /** The question on screen was closed elsewhere. */
    onleft: () => void;
    /** Another question is on screen, or "Revisar". */
    onchanged: () => void;
    /** What is on screen changed a moment ago: a press now was for what was there before. */
    early: () => boolean;
  } = $props();
  const uid = $props.id();
  let root = $state<HTMLElement | null>(null);
  let focusAt = $state(0);
  const marks = askMarks.state;
  const keyOf = (ask: Message) => askMarkKey(room.me, room.id, ask.id);
  const markOf = (ask: Message) => $marks[keyOf(ask)] ?? NO_MARK;
  const answerOf = (ask: Message) => markOf(ask).answer;
  const slider = $derived(asks.length > 1);
  // Only you change the question on screen: one that comes, or one that goes, never puts another one in its place.
  let currentId = $state<number | "review" | undefined>(
    untrack(
      () =>
        (asks.find((ask) => slider && answerOf(ask) === undefined) ?? asks[0])
          ?.id,
    ),
  );
  const reviewing = $derived(slider && currentId === "review");
  const current = $derived(asks.find((ask) => ask.id === currentId));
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
  const answeredAll = $derived(
    asks.every((ask) => answerOf(ask) !== undefined),
  );
  const someAnswered = $derived(
    asks.some((ask) => answerOf(ask) !== undefined),
  );
  // The question on screen was answered or closed elsewhere (the terminal, the user center): the card folds.
  $effect(() => {
    if (!current && !reviewing) untrack(onleft);
  });
  $effect(() => {
    void currentId;
    untrack(onchanged);
  });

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

  const slot = () => root?.closest<HTMLElement>("[data-composer-slot]");
  function canFocus() {
    if (!root?.isConnected) return false;
    const focused = document.activeElement;
    return (
      !focused ||
      focused === document.body ||
      !!slot()?.contains(focused) ||
      !!focused.closest("[data-composer]")
    );
  }
  async function focusOption(index: number) {
    focusAt = Math.max(0, Math.min(index, rows.length - 1));
    await tick();
    if (!canFocus()) return;
    root?.querySelector<HTMLElement>(`[data-ask-option="${focusAt}"]`)?.focus();
  }
  // You opened it: on a computer the options take the focus (not on a touch screen: no ring, no keyboard).
  onMount(() => {
    if (
      !window.matchMedia?.("(pointer: coarse)").matches &&
      !window.matchMedia?.(MOBILE_QUERY).matches
    )
      void focusOption(0);
  });

  function go(target: number | "review") {
    currentId = target;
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
      ...asks.map((ask) => ask.id),
      "review",
    ];
    const at = tabs.indexOf(reviewing ? "review" : (current?.id ?? -1));
    const next = tabs[(at + by + tabs.length) % tabs.length];
    if (next !== undefined) go(next);
  }
  /** After an answer in a slider: the next question without one, else Revisar. */
  function advance(from: number) {
    const after = asks.findIndex((ask) => ask.id === from);
    const rest = [...asks.slice(after + 1), ...asks.slice(0, after)];
    const next = rest.find((ask) => answerOf(ask) === undefined);
    go(next ? next.id : "review");
  }
  /** The answer of the question on screen: sent at once when it is the only one, else kept for "Enviar tudo". */
  function answer(text: string) {
    const ask = current;
    if (!ask || sending || !text.trim()) return;
    askMarks.set(keyOf(ask), { answer: text });
    if (slider) advance(ask.id);
    else onanswer([{ ask, text }]);
  }
  function sendAll() {
    if (sending) return;
    onanswer(
      asks.flatMap((ask) => {
        const text = answerOf(ask);
        return text === undefined ? [] : [{ ask, text }];
      }),
    );
  }
  function choose(index: number) {
    const ask = current,
      row = rows[index];
    if (!ask || !choices || sending || !row) return;
    focusAt = index;
    if (row.kind === "type") return typeHere();
    if (row.kind === "always") {
      if (rule) onalways(ask, rule);
      return;
    }
    if (choices.multi) {
      const now = markOf(ask).picked;
      askMarks.set(keyOf(ask), {
        picked: now.includes(row.at)
          ? now.filter((i) => i !== row.at)
          : [...now, row.at],
      });
      return;
    }
    answer(choices.options[row.at]!);
  }
  function confirmMulti() {
    const ask = current;
    if (ask && choices) answer(answerText(choices, markOf(ask).picked, ""));
  }
  /** "Outra coisa…": the composer takes over. On a question, it answers that question (the options picked in a
   *  multi-select come along). */
  function typeHere() {
    if (sending || !current) return;
    const prefill = choices?.multi
      ? answerText(choices, markOf(current).picked, "")
      : "";
    ontype(current, prefill || undefined);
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
    if (slot()?.contains(target)) return false;
    // Keys belong to the request only from inside it, or when nothing else has the focus.
    return target !== document.body && target !== document.documentElement;
  }
  function keydown(event: KeyboardEvent) {
    if (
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
      onfold();
      return;
    }
    // As the slot does for a key pressed inside it (ComposerSlot): this one had the focus nowhere.
    if (pressKey(key) && (event.repeat || early())) {
      event.preventDefault();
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
    if (/^[1-9]$/.test(key) && Number(key) <= rows.length) {
      event.preventDefault();
      choose(Number(key) - 1);
      return;
    }
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      void focusOption(
        (focusAt + (key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length,
      );
      return;
    }
    if (key === "Enter" && !event.shiftKey) {
      const target = event.target;
      // A focused control other than an option (a tab, Enviar, Enviar tudo) does its own Enter.
      if (
        target instanceof HTMLElement &&
        slot()?.contains(target) &&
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
)}<button
    type="button"
    {role}
    aria-checked={role ? on : undefined}
    data-ask-option={index}
    data-ask-always={rows[index]?.kind === "always" ? "" : undefined}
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
    ><span class="min-w-0 flex-1 break-words">{labelOf(index)}</span></button
  >{/snippet}

<svelte:window onkeydown={keydown} />
<div bind:this={root} data-ask-card class="flex min-w-0 flex-col gap-3">
  {#if slider}<div
      role="tablist"
      aria-label={vb.t("Pedidos do seu Claude")}
      data-ask-tabs
      class="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 pt-0.5 pb-0.5"
    >
      {#each asks as ask, index (ask.id)}{@const on =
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
          >{#if answerOf(ask) !== undefined}<Icon
              icon="check"
              size={12}
            />{:else}<span aria-hidden="true">{index + 1}</span>{/if}<span
            class="truncate">{tabOf(ask)}</span
          ></button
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

  {#if reviewing}<div data-ask-review class="flex min-w-0 flex-col gap-2">
      <p class="m-0 font-medium">{vb.t("Revise suas respostas")}</p>
      <ol class="m-0 flex list-none flex-col gap-1 p-0">
        {#each asks as ask (ask.id)}<li>
            <button
              type="button"
              data-ask-review-item={ask.id}
              class="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border-0 bg-background px-3 py-2 text-left font-sans text-sm text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              onclick={() => go(ask.id)}
              ><span class="shrink-0 text-muted-foreground">{tabOf(ask)}</span
              ><span
                class={cn(
                  "min-w-0 flex-1 truncate text-right",
                  answerOf(ask) !== undefined
                    ? "font-medium"
                    : "italic text-muted-foreground",
                )}
                >{answerOf(ask) !== undefined
                  ? optionLabel(answerOf(ask) ?? "")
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
          >{#if sending}<Spinner size="sm" />{/if}{vb.t("Enviar tudo")}</Button
        >
      </div>
    </div>
  {:else if current && view && choices}<div
      data-ask={current.id}
      data-ask-kind={view.kind}
      role={slider ? "tabpanel" : "group"}
      aria-labelledby={slider ? `${uid}-tab-${current.id}` : undefined}
      aria-label={slider ? undefined : vb.t(askTitle(view.kind))}
      class="flex min-w-0 flex-col gap-3"
    >
      {#if slider}<p class="m-0 min-w-0">
          <span class="font-medium">{vb.t(askTitle(view.kind))}</span
          >{#if view.header}<span class="text-muted-foreground"
              >{` · ${view.header}`}</span
            >{/if}
        </p>{/if}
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
          aria-label={vb.t(askTitle(view.kind))}
          class="flex min-w-0 flex-col gap-1"
        >
          {#each rows as row, index (index)}{#if row.kind !== "type"}{@render option(
                index,
                choices.multi ? "checkbox" : "radio",
                row.kind === "option" &&
                  (choices.multi
                    ? markOf(current).picked.includes(row.at)
                    : answerOf(current) === choices.options[row.at]),
              )}{/if}{/each}
        </div>
        {@render option(rows.length - 1, undefined, false)}
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <small
          aria-hidden="true"
          class="hidden text-xs text-muted-foreground md:inline"
          >{slider
            ? vb.t("1–9 escolhe · ←/→ muda de pedido · Esc recolhe")
            : vb.t("1–9 escolhe · Enter confirma · Esc recolhe")}</small
        >{#if choices.multi}<Button
            size="sm"
            data-ask-confirm
            disabled={sending || !markOf(current).picked.length}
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
</div>
