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
  import { answerText, askChoices, askView } from "./asks";
  import { COMPOSER_BOX, COMPOSER_FRAME } from "./shape";

  /**
   * "The composer becomes the request" (PO, Dec 2026, variant E, like Claude Code's question): your Claude's questions
   * that wait on you in this thread, in the composer's place. Options are numbered: a click, 1–9, or Enter on the
   * focused one (↑/↓ move) picks. The last one, "Outra coisa…", opens a box whose text is the answer. Esc (or
   * "Conversar") gives the composer back. Several questions are a slider: ←/→ move, an answer goes to the next one, and
   * "Revisar" shows every answer before "Enviar tudo". One question alone is sent at once (no confirmation, #718).
   * With no question waiting, `markDone` (a delivered thread, still open) asks to mark the thread done with the same
   * keys: 1 / Enter "Marcar feito" (the status pill's `epic.status`), 2 "Ainda não", Esc conversar.
   */
  let {
    asks,
    room,
    vb,
    request,
    navigate,
    onchat,
    onsent,
    onsend,
    markDone,
    onmarked,
    ondismiss,
  }: {
    asks: readonly Message[];
    room: Room;
    vb: ChatBridge;
    request: RequestRoomCommand;
    navigate: (id: number) => void;
    /** Esc / "Conversar": the normal composer comes back, with this request as a pill above it. */
    onchat: () => void;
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
  } = $props();
  const uid = $props.id();
  let root = $state<HTMLElement | null>(null),
    box = $state<HTMLTextAreaElement | null>(null);
  let active = true;
  // Per question (its message id): the options picked (a multi-select's), what was typed in "Outra coisa…", and the
  // answer kept for "Enviar tudo" in a slider.
  let picked = $state<Record<number, number[]>>({}),
    typed = $state<Record<number, string>>({}),
    answers = $state<Record<number, string>>({});
  let currentId = $state<number | "review" | null>(null),
    editing = $state(false),
    focusAt = $state(0),
    sending = $state(false),
    failed = $state("");
  onDestroy(() => {
    active = false;
  });
  const open = $derived(asks);
  /** The mark-done request: a delivered thread and no question of your Claude waiting. */
  const doneMode = $derived(!open.length && !!markDone);
  const slider = $derived(open.length > 1);
  const reviewing = $derived(slider && currentId === "review");
  const current = $derived(
    reviewing
      ? undefined
      : (open.find((ask) => ask.id === currentId) ?? open[0]),
  );
  const view = $derived(current ? askView(current) : undefined);
  const choices = $derived(current ? askChoices(current) : undefined);
  /** The options and "Outra coisa…" last. */
  const count = $derived(doneMode ? 2 : (choices?.options.length ?? 0) + 1);
  const answeredAll = $derived(open.every((ask) => ask.id in answers));
  const someAnswered = $derived(open.some((ask) => ask.id in answers));
  // A question answered elsewhere (the terminal, the user center) leaves the slider with its kept answer.
  $effect(() => {
    const ids = new Set(asks.map((ask) => ask.id));
    untrack(() => {
      for (const key of Object.keys(answers))
        if (!ids.has(Number(key))) delete answers[Number(key)];
      if (typeof currentId === "number" && !ids.has(currentId)) {
        currentId = null;
        editing = false;
      }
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
    doneMode
      ? index === 0
        ? vb.t("Marcar feito")
        : vb.t("Ainda não")
      : index < (choices?.options.length ?? 0)
        ? (choices?.options[index] ?? "")
        : vb.t("Outra coisa…");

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
  async function focusBox() {
    await tick();
    if (active && box?.isConnected) box.focus();
  }
  // On a computer the request takes the focus as the composer would (not on a touch screen: no keyboard pops up).
  onMount(() => {
    if (
      !window.matchMedia?.("(pointer: coarse)").matches &&
      !window.matchMedia?.(MOBILE_QUERY).matches
    )
      void focusOption(0);
  });

  function go(target: number | "review") {
    currentId = target;
    editing = false;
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
    editing = false;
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
    editing = false;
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
  function choose(index: number) {
    if (doneMode) {
      if (sending || index < 0 || index >= count) return;
      focusAt = index;
      if (index === 0) void markThreadDone();
      else ondismiss?.();
      return;
    }
    const ask = current;
    if (!ask || !choices || sending || index < 0 || index >= count) return;
    focusAt = index;
    if (index === choices.options.length) {
      editing = true;
      void focusBox();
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
    answer(answerText(choices, picked[ask.id] ?? [], typed[ask.id] ?? ""));
  }
  function submitTyped() {
    const ask = current;
    if (!ask || !choices || !view) return;
    const text = answerText(
      choices,
      choices.multi ? (picked[ask.id] ?? []) : [],
      typed[ask.id] ?? "",
    );
    // A permission or a plan reads any text that starts like "ok" or "sim" as an approval (permission_wait): a typed
    // answer there is a deny, as the box says, so it goes with "Negar" first.
    answer(view.kind === "question" || !text.trim() ? text : `Negar: ${text}`);
  }
  function back() {
    editing = false;
    void focusOption(count - 1);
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
      !root?.isConnected ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      blocked(event)
    )
      return;
    if (editing) {
      if (event.target !== box) return;
      if (event.key === "Escape") {
        event.preventDefault();
        back();
      } else if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        submitTyped();
      }
      return;
    }
    const key = event.key;
    if (key === "Escape") {
      event.preventDefault();
      // While answers go out the request stays: leaving it would stop a multi-answer send halfway.
      if (!sending) onchat();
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
      // A focused control other than an option (Conversar, a tab, Confirmar) does its own Enter.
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
  data-composer-ask
  aria-label={doneMode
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

    {#if doneMode}<div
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
        <div
          role="radiogroup"
          aria-labelledby="{uid}-title"
          data-ask-options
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
        <div class="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={sending}
            data-ask-chat
            onclick={onchat}
            ><Icon icon="message-circle-01" size={14} />{vb.t(
              "Conversar",
            )}</Button
          ><small
            aria-hidden="true"
            class="hidden text-xs text-muted-foreground md:inline"
            >{vb.t("1–2 escolhe · Enter confirma · Esc conversar")}</small
          >
        </div>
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
                    ? answers[ask.id]
                    : vb.t("sem resposta")}</span
                ><Icon icon="pencil-01" size={14} /></button
              >
            </li>{/each}
        </ol>
        <div class="flex flex-wrap items-center justify-end gap-2">
          {#if !answeredAll}<small class="mr-auto text-muted-foreground"
              >{vb.t("Só as respondidas vão agora.")}</small
            >{/if}<Button
            variant="ghost"
            size="sm"
            disabled={sending}
            onclick={onchat}
            ><Icon icon="message-circle-01" size={14} />{vb.t(
              "Conversar",
            )}</Button
          ><Button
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
        {#if view.body}<div
            data-ask-body
            class="max-h-[35dvh] min-w-0 overflow-y-auto rounded-lg bg-background px-3 py-2"
          >
            <RichContent
              text={view.body}
              {room}
              actions={{ navigate, openFile: () => {} }}
              names={vb.knownNames}
              pageUrl={vb.pageUrl}
              t={vb.t}
            />
          </div>{/if}

        {#if editing}<div data-ask-other class="flex min-w-0 flex-col gap-2">
            <label for="{uid}-other" class="text-xs text-muted-foreground"
              >{vb.t(
                "Escreva o que o Claude deve fazer",
              )}{#if view.kind !== "question"}{" · "}{vb.t(
                  "Numa permissão, conta como Negar (o hook só repassa a decisão).",
                )}{/if}</label
            >
            <textarea
              bind:this={box}
              id="{uid}-other"
              data-ask-other-box
              rows="3"
              value={typed[current.id] ?? ""}
              oninput={(event) =>
                (typed[current!.id] = event.currentTarget.value)}
              disabled={sending}
              class="min-h-20 w-full resize-y rounded-lg border border-border bg-background px-3 py-2 font-sans text-sm text-foreground outline-none focus-visible:border-ring"
            ></textarea>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" data-ask-back onclick={back}
                ><Icon icon="arrow-left" size={14} />{vb.t(
                  "voltar pro pedido",
                )}</Button
              ><Button
                size="sm"
                data-ask-other-send
                disabled={sending ||
                  !answerText(
                    choices,
                    choices.multi ? (picked[current.id] ?? []) : [],
                    typed[current.id] ?? "",
                  )}
                aria-busy={sending || undefined}
                onclick={submitTyped}
                >{#if sending}<Spinner size="sm" />{/if}{slider
                  ? vb.t("Próxima")
                  : vb.t("Enviar")}</Button
              >
            </div>
          </div>
        {:else}<div
            role={choices.multi ? "group" : "radiogroup"}
            aria-labelledby="{uid}-title"
            data-ask-options
            class="flex min-w-0 flex-col gap-1"
          >
            {#each Array.from({ length: count }, (_, i) => i) as index (index)}{@const other =
                index === choices.options.length}{@render option(
                index,
                choices.multi && !other
                  ? "checkbox"
                  : other
                    ? undefined
                    : "radio",
                !other &&
                  (choices.multi
                    ? (picked[current.id] ?? []).includes(index)
                    : answers[current.id] === choices.options[index]),
                other,
                other && !!typed[current.id]?.trim(),
              )}{/each}
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              data-ask-chat
              disabled={sending}
              onclick={onchat}
              ><Icon icon="message-circle-01" size={14} />{vb.t(
                "Conversar",
              )}</Button
            ><small
              aria-hidden="true"
              class="hidden text-xs text-muted-foreground md:inline"
              >{slider
                ? vb.t("1–9 escolhe · ←/→ muda de pedido · Esc conversar")
                : vb.t("1–9 escolhe · Enter confirma · Esc conversar")}</small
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
        {/if}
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
