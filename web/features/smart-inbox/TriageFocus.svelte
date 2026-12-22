<script lang="ts" module>
  import type { BriefRow, Receipt } from "./brief";
  /** One item of the triage: its row in the summary and what you did with it here (null: still open). */
  export type FocusItem = {
    key: string;
    row: BriefRow;
    did: Receipt["did"] | null;
  };
  /** What the triage asks of the summary (SmartBrief owns the state, the undo and the server). */
  export type FocusActions = {
    /** E, M and S: the item leaves the queue; SmartBrief sends it to the server after the exit's "Desfazer". */
    settle(kind: "done" | "kept" | "snoozed", until?: number): void;
    /** R: your reply, sent now in the thread. False: it did not go. */
    reply(text: string): Promise<boolean>;
    go(index: number): void;
    exit(): void;
    open(): void;
  };
</script>

<script lang="ts">
  import { getLocalTimeZone, type DateValue } from "@internationalized/date";
  import { Portal } from "bits-ui";
  import { onDestroy, onMount, tick } from "svelte";
  import AvatarTile from "../../lib/studio/AvatarTile.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Calendar from "../../lib/studio/Calendar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import { KBD_CLASS } from "../app-navigation/shortcut";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { briefKey, nextMondayAt9, tomorrowAt9 } from "./brief";
  /**
   * "Triar agora" as a focus mode (mock v8, deco.chat thread 2ab5c1c0; spec chat-ux inbox.triage-focus): one item at a
   * time over the whole frame, the rail still beside it. Top: "Triagem", ‹ dots › "k de n", "esc Sair". Center: the
   * room and what to do, the title and "Resumo da thread". Right: the thread (its last line for now) and a reply field.
   * E concluir, S adiar (Amanhã 9h, Segunda 9h, Escolher…), R responder (Enter sends and goes on), M manter aberta on a
   * "parece concluída", J/K and ← → move, Esc leaves. Under 768 px: a full-screen sheet, swipe to move, buttons for
   * the keys. It draws and listens; SmartBrief keeps the state.
   */
  let {
    items,
    at,
    actions,
    t,
    lang,
    icon,
    age,
    verb,
    proof,
    remindText,
    error = null,
  }: {
    items: FocusItem[];
    at: number;
    actions: FocusActions;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    lang: "pt" | "en";
    icon: (book: string) => string | null;
    age: (ts: number) => string;
    verb: (v: string) => string;
    proof: (d: { proof: string; quote?: string }) => string;
    remindText: (row: BriefRow) => string;
    error?: string | null;
  } = $props();

  const item = $derived(items[at] ?? null);
  const row = $derived(item?.row ?? null);
  // Computer or phone: the same breakpoint as the app's (md, 48rem).
  const query =
    typeof matchMedia === "function" ? matchMedia("(min-width: 48rem)") : null;
  let wide = $state(query?.matches ?? true);
  const onMedia = (event: MediaQueryListEvent) => (wide = event.matches);
  onMount(() => query?.addEventListener("change", onMedia));
  onDestroy(() => query?.removeEventListener("change", onMedia));

  let root = $state<HTMLElement | null>(null);
  onMount(() => void tick().then(() => root?.focus()));

  /** "Resumo da thread": for now the ask's one line (the thread doc's **Agora:** paragraph comes from the server in
   *  phase 2). */
  const summary = (r: BriefRow) =>
    r.group === "needs"
      ? r.line
        ? `${r.who ? `${r.who}: ` : ""}${r.line}`
        : r.title
      : r.group === "done"
        ? proof(r)
        : [
            r.who ? t("espera {name}", { name: r.who.name }) : "",
            r.line ? `${t("você")}: ${r.line}` : "",
          ]
            .filter(Boolean)
            .join(" · ") || r.title;
  /** The thread's last line we know of: who wrote it, when, what. */
  const last = (r: BriefRow) =>
    r.group === "needs"
      ? r.line
        ? { who: r.who ?? r.room, text: r.line }
        : null
      : r.group === "done"
        ? r.quote
          ? { who: r.room, text: r.quote }
          : null
        : r.line
          ? { who: t("Você"), text: r.line }
          : null;
  const place = (r: BriefRow) =>
    r.group === "needs"
      ? verb(r.verb)
      : r.group === "done"
        ? t("parece concluída")
        : t("parada há {t}", { t: age(r.since) });
  /** 2–3 short answers, shown only while you reply. */
  const suggestions = (r: BriefRow) =>
    r.group === "needs"
      ? [
          t("Pode seguir."),
          t("Vou olhar e volto aqui."),
          t("Me explica melhor?"),
        ]
      : r.group === "done"
        ? [t("Pode fechar."), t("Falta algo?")]
        : [remindText(r), t("Ainda precisa disso?")].filter(Boolean);
  const stamp = (did: Receipt["did"]) =>
    did === "done"
      ? { icon: "check" as const, text: t("concluída") }
      : did === "snoozed"
        ? { icon: "clock" as const, text: t("adiada") }
        : did === "kept"
          ? { icon: "x" as const, text: t("mantida aberta") }
          : { icon: "corner-down-right" as const, text: t("respondida") };

  // ---- snooze: Amanhã 9h, Segunda 9h, Escolher… (a day, at 9h) ----
  let snoozeOpen = $state(false),
    picking = $state(false);
  function snooze(choice: 0 | 1) {
    snoozeOpen = false;
    actions.settle("snoozed", choice === 0 ? tomorrowAt9() : nextMondayAt9());
  }
  function snoozeOn(day: DateValue | undefined) {
    if (!day) return;
    const d = day.toDate(getLocalTimeZone());
    d.setHours(9, 0, 0, 0);
    snoozeOpen = false;
    picking = false;
    actions.settle("snoozed", d.getTime());
  }
  $effect(() => {
    if (!snoozeOpen) picking = false;
  });

  // ---- reply: R opens it, the chips fill it, Enter sends and goes on, Esc cancels ----
  let replying = $state(false),
    text = $state(""),
    sending = $state(false),
    field = $state<HTMLTextAreaElement | null>(null);
  async function startReply() {
    replying = true;
    await tick();
    field?.focus();
  }
  function stopReply() {
    replying = false;
    text = "";
    field?.blur();
    root?.focus();
  }
  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    sending = true;
    const ok = await actions.reply(body).catch(() => false);
    sending = false;
    if (ok) {
      replying = false;
      text = "";
      root?.focus();
    }
  }
  function onField(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void send();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      stopReply();
    }
  }
  // A new item starts clean.
  let shown = $state<string | null>(null);
  $effect(() => {
    const key = item?.key ?? null;
    if (key === shown) return;
    shown = key;
    replying = false;
    text = "";
    snoozeOpen = false;
  });

  const go = (index: number) => {
    if (index >= 0 && index < items.length && index !== at) actions.go(index);
  };
  function act(key: "e" | "s" | "r" | "m") {
    if (!row || item?.did) return;
    if (key === "e") actions.settle("done");
    else if (key === "m") {
      if (row.group === "done") actions.settle("kept");
    } else if (key === "s") snoozeOpen = !snoozeOpen;
    else void startReply();
  }
  // Capture: while the triage is open its keys are its own, before the chat and the sidebar's lists see them.
  function onkey(event: KeyboardEvent) {
    if (event.defaultPrevented) return;
    if (snoozeOpen && !picking && ["1", "2", "3"].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "3") picking = true;
      else snooze(event.key === "1" ? 0 : 1);
      return;
    }
    if (event.key === "Escape") {
      // The reply field and the snooze menu close first.
      if (snoozeOpen || replying) return;
      event.preventDefault();
      event.stopPropagation();
      actions.exit();
      return;
    }
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      if (
        briefKey({
          key: "j",
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          target: event.target,
        }) === null
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      go(at + (event.key === "ArrowRight" ? 1 : -1));
      return;
    }
    const key = briefKey(event);
    if (!key || key === "t" || key === "enter") return;
    event.preventDefault();
    event.stopPropagation();
    if (key === "j" || key === "k") go(at + (key === "j" ? 1 : -1));
    else if (key !== "esc") act(key);
  }

  // ---- phone: swipe the item sideways to move ----
  let dx = $state(0),
    x0: number | null = null,
    y0 = 0,
    lock: "x" | "y" | null = null;
  function down(event: PointerEvent) {
    x0 = event.clientX;
    y0 = event.clientY;
    dx = 0;
    lock = null;
  }
  function move(event: PointerEvent) {
    if (x0 === null) return;
    const ddx = event.clientX - x0,
      ddy = event.clientY - y0;
    if (lock === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8))
      lock = Math.abs(ddx) > Math.abs(ddy) ? "x" : "y";
    if (lock === "x") dx = ddx;
  }
  function up() {
    if (x0 === null) return;
    if (lock === "x" && Math.abs(dx) > 70) go(at + (dx < 0 ? 1 : -1));
    x0 = null;
    dx = 0;
  }

  const LABEL =
    "text-[11px] leading-4 font-medium tracking-[0.02em] text-muted-foreground uppercase";
</script>

<svelte:window onkeydowncapture={onkey} />

{#snippet progress()}<div
    data-triage-progress
    class="flex items-center justify-center gap-2.5 text-[13px] text-muted-foreground tabular-nums"
  >
    <IconButton
      label={t("Anterior (K)")}
      size="icon-sm"
      class="rounded-full text-muted-foreground"
      disabled={at === 0}
      data-triage-prev
      onclick={() => go(at - 1)}
      ><Icon icon="chevron-left" size={16} /></IconButton
    >
    <span class="flex items-center gap-1" aria-hidden="true"
      >{#each items as it, i (it.key)}<button
          type="button"
          tabindex="-1"
          data-triage-dot={i}
          aria-label={t("{i} de {n}", { i: i + 1, n: items.length })}
          class="group/dot grid h-3 w-5 cursor-pointer place-items-center"
          onclick={() => go(i)}
          ><i
            class={cn(
              "block h-1 w-5 rounded-full transition-colors",
              i === at
                ? "bg-foreground"
                : it.did
                  ? "bg-muted-foreground"
                  : "bg-accent group-hover/dot:bg-subtle-foreground",
            )}
          ></i></button
        >{/each}</span
    >
    <span data-triage-position
      >{t("{i} de {n}", { i: at + 1, n: items.length })}</span
    >
    <IconButton
      label={t("Próxima (J)")}
      size="icon-sm"
      class="rounded-full text-muted-foreground"
      disabled={at >= items.length - 1}
      data-triage-next
      onclick={() => go(at + 1)}
      ><Icon icon="chevron-right" size={16} /></IconButton
    >
  </div>{/snippet}

{#snippet head(r: BriefRow, did: Receipt["did"] | null)}<div
    class="flex items-center gap-2 text-xs text-muted-foreground"
  >
    <RoomAvatar
      title={r.room}
      icon={icon(r.book)}
      {lang}
      size="2xs"
      surface="background"
    /><span class="min-w-0 truncate">{r.room} · {place(r)}</span>
    {#if did}{@const s = stamp(did)}<Badge
        variant="secondary"
        size="sm"
        data-triage-stamp={did}><Icon icon={s.icon} size={12} />{s.text}</Badge
      >{/if}
  </div>
  <h2 class="m-0 text-xl leading-7 font-semibold tracking-[-0.01em]">
    <button
      type="button"
      data-triage-title
      title={t("Abrir a thread")}
      class="cursor-pointer text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      onclick={() => actions.open()}>{r.title}</button
    >
  </h2>
  <div class="flex flex-col gap-2">
    <span class={LABEL}>{t("Resumo da thread")}</span>
    <p data-triage-summary class="m-0 text-[15px] leading-[23px]">
      {summary(r)}
    </p>
  </div>{/snippet}

{#snippet thread(r: BriefRow)}{@const line = last(r)}
  {#if line}<div data-triage-thread class="flex items-start gap-2.5">
      <AvatarTile shape="circle" size="sm" fallback={line.who} class="size-7" />
      <div class="min-w-0 flex-1">
        <div class="flex gap-2 text-xs leading-5 text-muted-foreground">
          <b class="font-medium text-foreground">{line.who}</b>{age(r.since)}
        </div>
        <p class="m-0 break-words">{line.text}</p>
      </div>
    </div>{:else}<p class="m-0 text-xs text-muted-foreground">
      {t("Abra a thread para ver as mensagens.")}
    </p>{/if}{/snippet}

{#snippet snoozeMenu()}<Popover bind:open={snoozeOpen}
    ><PopoverTrigger
      >{#snippet child({ props })}<Button
          {...props}
          variant="ghost"
          size={wide ? "sm" : "default"}
          data-triage-key="S"
          disabled={!!item?.did}
          class={wide
            ? "font-normal"
            : "h-13 w-20 flex-col gap-0.5 text-xs font-medium"}
          >{#if wide}<kbd class={KBD_CLASS}>S</kbd>{:else}<Icon
              icon="clock"
              size={20}
            />{/if}{t("Adiar")}</Button
        >{/snippet}</PopoverTrigger
    ><PopoverContent
      align="start"
      side="top"
      class={cn("flex flex-col p-1", picking ? "w-auto" : "w-56")}
      data-triage-snooze
      >{#if picking}<Calendar
          mode="single"
          locale={lang === "en" ? "en-US" : "pt-BR"}
          initialFocus
          onSelect={(day) => snoozeOn(day)}
        />{:else}{#each [t("Amanhã 9h"), t("Segunda 9h"), t("Escolher…")] as label, i (label)}<Button
            variant="menu"
            size="sm"
            data-triage-snooze-option={i + 1}
            onclick={() => (i === 2 ? (picking = true) : snooze(i as 0 | 1))}
            ><Icon icon={i === 2 ? "calendar" : "clock"} size={16} /><span
              class="flex-1 text-left">{label}</span
            >{#if wide}<kbd class={KBD_CLASS}>{i + 1}</kbd>{/if}</Button
          >{/each}{/if}</PopoverContent
    ></Popover
  >{/snippet}

{#snippet reply(r: BriefRow)}<div
    data-triage-reply={replying ? "on" : "off"}
    class="flex flex-col gap-2"
  >
    {#if replying}<div class="flex gap-1.5 overflow-x-auto md:flex-wrap">
        {#each suggestions(r) as s (s)}<Button
            variant="outline"
            size="xs"
            class="shrink-0 rounded-full"
            data-triage-suggestion
            onclick={() => {
              text = s;
              field?.focus();
            }}>{s}</Button
          >{/each}
      </div>{/if}
    <div
      class={cn(
        "flex min-h-12 items-end gap-2.5 rounded-xl bg-muted py-2 pr-2 pl-3.5",
        replying && "outline-1 outline-ring",
      )}
    >
      <textarea
        bind:this={field}
        bind:value={text}
        rows="1"
        data-triage-reply-field
        aria-label={t("Responder na thread…")}
        placeholder={t("Responder na thread…")}
        disabled={!!item?.did || sending}
        class="field-sizing-content max-h-30 min-h-7 flex-1 resize-none bg-transparent py-1 text-sm leading-5 text-foreground outline-none placeholder:text-subtle-foreground pointer-coarse:text-[16px]"
        onfocus={() => (replying = true)}
        onkeydown={onField}></textarea>
      <IconButton
        label={t("Enviar")}
        size="icon"
        class="rounded-full"
        variant="default"
        data-triage-send
        disabled={!text.trim() || sending}
        onclick={() => void send()}
        ><Icon icon="arrow-up" size={16} /></IconButton
      >
    </div>
    {#if replying && wide}<div
        class="flex justify-between text-xs text-muted-foreground"
      >
        <span
          ><kbd class={KBD_CLASS}>↵</kbd> {t("enviar e ir pra próxima")}</span
        ><span><kbd class={KBD_CLASS}>esc</kbd> {t("cancelar")}</span>
      </div>{/if}
  </div>{/snippet}

<Portal>
  {#if wide}
    <!-- Computer: over the sidebar and the room, the rail (68 px) still beside it. -->
    <div
      bind:this={root}
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-label={t("Triagem")}
      data-triage-focus="wide"
      class="fixed inset-y-2 right-2 left-[68px] z-50 flex min-w-0 animate-in flex-col overflow-hidden rounded-surface bg-background font-sans text-sm text-foreground shadow-edge outline-none fade-in-0 slide-in-from-bottom-1"
    >
      <header
        class="grid h-13 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-border pr-3 pl-4"
      >
        <span class="flex items-center gap-2 text-[13px] text-muted-foreground"
          ><Icon icon="inbox-01" size={16} />{t("Triagem")}</span
        >
        {@render progress()}
        <span class="flex justify-end"
          ><Button
            variant="ghost"
            size="xs"
            class="font-normal text-muted-foreground"
            data-triage-exit
            onclick={() => actions.exit()}
            ><kbd class={KBD_CLASS}>esc</kbd>{t("Sair")}</Button
          ></span
        >
      </header>
      <div class="flex min-h-0 flex-1">
        <div class="flex min-w-0 flex-1 flex-col">
          <div class="min-h-0 flex-1 overflow-y-auto">
            {#if row}{#key item?.key}<div
                  data-triage-item={item?.key}
                  class="mx-auto flex max-w-[42.5rem] animate-in flex-col gap-4.5 px-10 pt-8 pb-6 duration-150 fade-in-0 slide-in-from-right-4"
                >
                  {@render head(row, item?.did ?? null)}
                </div>{/key}{/if}
          </div>
          <footer
            class="flex shrink-0 items-center gap-1 border-t border-border px-3 py-2"
          >
            <Button
              variant="ghost"
              size="sm"
              data-triage-key="E"
              disabled={!!item?.did}
              onclick={() => act("e")}
              ><kbd class={KBD_CLASS}>E</kbd>{t("Concluir")}</Button
            >
            {@render snoozeMenu()}
            <Button
              variant="ghost"
              size="sm"
              data-triage-key="R"
              disabled={!!item?.did}
              onclick={() => act("r")}
              ><kbd class={KBD_CLASS}>R</kbd>{t("Responder")}</Button
            >
            {#if row?.group === "done"}<Button
                variant="ghost"
                size="sm"
                data-triage-key="M"
                disabled={!!item?.did}
                class="font-normal text-muted-foreground"
                onclick={() => act("m")}
                ><kbd class={KBD_CLASS}>M</kbd>{t("Manter aberta")}</Button
              >{/if}
            <span class="flex-1"></span>
            {#if error}<span role="alert" class="text-xs text-destructive-text"
                >{error}</span
              >{/if}
            <span
              class="flex items-center gap-1.5 text-xs text-muted-foreground"
              ><kbd class={KBD_CLASS}>K</kbd><kbd class={KBD_CLASS}>J</kbd>{t(
                "navegar",
              )}</span
            >
          </footer>
        </div>
        <aside
          aria-label={t("Thread")}
          class="flex min-h-0 w-[28.75rem] shrink-0 flex-col border-l border-border"
        >
          <div class="flex items-center justify-between px-4 pt-3">
            <span class={LABEL}>{t("Thread")}</span><Button
              variant="ghost"
              size="xs"
              class="-mr-2.5 font-normal text-muted-foreground"
              data-triage-open
              onclick={() => actions.open()}
              >{t("Abrir a thread")}<Icon
                icon="link-external-01"
                size={12}
              /></Button
            >
          </div>
          <div
            class="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto px-4 pt-12 pb-3"
          >
            {#if row}{@render thread(row)}{/if}
          </div>
          <div class="shrink-0 px-3 pt-2 pb-3">
            {#if row}{@render reply(row)}{/if}
          </div>
        </aside>
      </div>
    </div>
  {:else}
    <!-- Phone: a full-screen sheet; swipe the item sideways to move. -->
    <div
      class="fixed inset-0 z-50 animate-in bg-scrim fade-in-0"
      data-triage-scrim
    >
      <div
        bind:this={root}
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        aria-label={t("Triagem")}
        data-triage-focus="sheet"
        class="absolute inset-x-0 top-10 bottom-0 flex animate-in flex-col overflow-hidden rounded-t-[20px] bg-card font-sans text-sm text-foreground shadow-edge outline-none slide-in-from-bottom-full"
      >
        <div
          class="mx-auto mt-2 mb-1 h-1.5 w-9 shrink-0 rounded-full bg-subtle-foreground/60"
        ></div>
        <header class="flex shrink-0 items-center gap-2 px-3 pt-0.5 pb-1.5">
          <IconButton
            label={t("Sair")}
            class="rounded-full text-muted-foreground"
            data-triage-exit
            onclick={() => actions.exit()}
            ><Icon icon="x" size={20} /></IconButton
          >
          <span class="flex-1">{@render progress()}</span>
          <IconButton
            label={t("Abrir a thread")}
            class="rounded-full text-muted-foreground"
            data-triage-open
            onclick={() => actions.open()}
            ><Icon icon="link-external-01" size={18} /></IconButton
          >
        </header>
        <div
          class="min-h-0 flex-1 touch-pan-y overflow-y-auto"
          onpointerdown={down}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={up}
          role="presentation"
        >
          {#if row}{#key item?.key}<div
                data-triage-item={item?.key}
                class="flex animate-in flex-col gap-3 px-4 pt-1.5 pb-2 select-none fade-in-0"
                style:translate={dx ? `${dx}px 0` : undefined}
                style:rotate={dx ? `${dx / 60}deg` : undefined}
              >
                {@render head(row, item?.did ?? null)}
                <div class="flex flex-col gap-2">
                  <span class={LABEL}>{t("Thread")}</span>
                  {@render thread(row)}
                </div>
              </div>{/key}{/if}
          <p class="m-0 pb-1.5 text-center text-xs text-muted-foreground">
            {t("deslize para o lado para passar de item")}
          </p>
        </div>
        {#if error}<p
            role="alert"
            class="m-0 px-4 pb-1 text-xs text-destructive-text"
          >
            {error}
          </p>{/if}
        {#if replying && row}<div
            class="shrink-0 border-t border-border px-3 pt-2 pb-5.5"
          >
            {@render reply(row)}
          </div>{:else}<div
            class="flex shrink-0 justify-around border-t border-border px-2 pt-1.5 pb-5.5"
          >
            <Button
              variant="ghost"
              class="h-13 w-20 flex-col gap-0.5 text-xs"
              data-triage-key="E"
              disabled={!!item?.did}
              onclick={() => act("e")}
              ><Icon icon="check" size={20} />{t("Concluir")}</Button
            >
            {@render snoozeMenu()}
            <Button
              variant="ghost"
              class="h-13 w-20 flex-col gap-0.5 text-xs"
              data-triage-key="R"
              disabled={!!item?.did}
              onclick={() => act("r")}
              ><Icon icon="corner-down-right" size={20} />{t(
                "Responder",
              )}</Button
            >
            <Button
              variant="ghost"
              class="h-13 w-20 flex-col gap-0.5 text-xs"
              data-triage-next-button
              disabled={at >= items.length - 1}
              onclick={() => go(at + 1)}
              ><Icon icon="chevron-right" size={20} />{t("Próxima")}</Button
            >
          </div>{/if}
      </div>
    </div>
  {/if}
</Portal>
