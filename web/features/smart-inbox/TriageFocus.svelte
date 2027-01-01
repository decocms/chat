<script lang="ts" module>
  import type { BriefRow, Receipt, SettleKind } from "./brief";
  /** One item of the triage: its row in the summary and what you did with it here (null: still open). */
  export type FocusItem = {
    key: string;
    row: BriefRow;
    did: Receipt["did"] | null;
    /** It came back with a new answer after you acted on it (brief.ts cameBack): "voltou: nova resposta". */
    answered?: boolean;
  };
  /** What the triage asks of the summary (SmartBrief owns the state and the server). */
  export type FocusActions = {
    /** E, M, S and D: SmartBrief sends it to the server at once; once the server took it, the item gets its stamp and
     *  the triage goes on. On an item already settled, it changes what you did (canSettle: any other action; a
     *  concluded thread opens again first; a dismissed one can only still be concluded). */
    settle(kind: SettleKind, until?: number): void;
    /** R: your reply left the room's composer (triageReply.ts) for the item `key`: its other actions wait. */
    replying(key: string): void;
    /** The room's answer to it. ok: the item gets its stamp, and the triage goes on once the thread's copy shows. */
    replied(key: string, ok: boolean): void;
    go(index: number): void;
    exit(): void;
    open(): void;
  };
</script>

<script lang="ts">
  import { getLocalTimeZone, type DateValue } from "@internationalized/date";
  import { Portal } from "bits-ui";
  import { railNames } from "../app-navigation/railNames";
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Calendar from "../../lib/studio/Calendar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import { cn } from "../../lib/studio/cn";
  import { KBD_CLASS } from "../app-navigation/shortcut";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { briefKey, canSettle, nextMondayAt9, tomorrowAt9 } from "./brief";
  import type {
    TriagePeekItem,
    TriageThreadResult,
  } from "../../../shared/schemas";
  import type { Room } from "../../../shared/room";
  import type { BriefBack } from "../../../shared/inboxBrief";
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../app/chatTypes";
  import Message from "../chat/Message.svelte";
  import { dayLabel, foldMessages, newDay } from "../chat/model";
  import { swipeStyle } from "./swipeStyle";
  import ComposerForm from "../composer/ComposerForm.svelte";
  import type { ComposerEntry } from "../composer/drafts";
  import { rowKey, withOutbox, type OutboxItem } from "../composer/outbox";
  import {
    hasReplyLine,
    retryReply,
    sentReplies,
    triageDrafts,
    triageRequest,
    type TriageRoom,
  } from "./triageReply";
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
    items,
    at,
    done = 0,
    waiting = 0,
    actions,
    t,
    lang,
    icon,
    age,
    verb,
    proof,
    back,
    remindText,
    peeks = {},
    threads = {},
    rooms = {},
    vb,
    error = null,
    saving = false,
  }: {
    items: FocusItem[];
    at: number;
    /** "Feito hoje: N": what you did with today's summary. */
    done?: number;
    /** "N esperando": what is still open in the queue, the item on screen included. */
    waiting?: number;
    actions: FocusActions;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    lang: "pt" | "en";
    icon: (book: string) => string | null;
    age: (ts: number) => string;
    verb: (v: string) => string;
    proof: (d: { proof: string; quote?: string }) => string;
    /** Why a dismissed thread came back ("seu Claude pede ok"). */
    back: (b: BriefBack) => string;
    remindText: (row: BriefRow) => string;
    /** What the server sent of each row (POST /api/smart-inbox/triage), by key. */
    peeks?: Record<string, TriagePeekItem>;
    /** The thread of each row (POST /api/smart-inbox/triage/thread), by key; null: it did not come. */
    threads?: Record<string, TriageThreadResult | null>;
    /** The room of each row, by its id, for the reply's composer; null: it could not be read. */
    rooms?: Record<string, TriageRoom | null>;
    /** The Inbox chat's formatting (names, times, copy): the thread's messages use it, with their room's names. */
    vb: ChatBridge;
    error?: string | null;
    /** The item on screen waits for the server (its E, S or M on its way): its actions are off until the answer. */
    saving?: boolean;
  } = $props();

  const item = $derived(items[at] ?? null);
  const row = $derived(item?.row ?? null);
  // Computer or phone: the app's one breakpoint (MOBILE_QUERY, Tailwind's md).
  const query =
    typeof matchMedia === "function" ? matchMedia(MOBILE_QUERY) : null;
  let wide = $state(!(query?.matches ?? false));
  const onMedia = (event: MediaQueryListEvent) => (wide = !event.matches);
  onMount(() => query?.addEventListener("change", onMedia));
  onDestroy(() => query?.removeEventListener("change", onMedia));

  let root = $state<HTMLElement | null>(null);
  onMount(() => void tick().then(() => root?.focus()));

  const peekOf = (r: BriefRow) => peeks[r.key] ?? null;
  /** "Resumo da thread": the thread doc's **Agora:** paragraph from the server; without one, the brief's own line. */
  const summary = (r: BriefRow) =>
    peekOf(r)?.summary ||
    (r.group === "needs"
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
            .join(" · ") || r.title);
  const fileSrc = (book: string, id: string) =>
    `/api/books/${encodeURIComponent(book)}/files/${encodeURIComponent(id)}`;
  const isImage = (type: string) => type.startsWith("image/");
  // ---- the thread: the room's own message rows, read-only ----
  /** The rows as the room's chat folds them (chat/model.ts foldMessages: a run of system lines is one line). */
  const rowsOf = (got: TriageThreadResult): ChatMessage[] =>
    foldMessages(got.messages);
  /** The bridge of the thread's room: its people's names; nothing waits, no roster of the Inbox's agents. */
  const bridgeOf = (names: Record<string, string>): ChatBridge => ({
    ...vb,
    name: (email) => names[email] ?? vb.name(email),
    knownNames: { ...vb.knownNames, ...names },
    agentsById: undefined,
    agentsByFull: undefined,
    waiting: () => false,
    typingNote: undefined,
    unreadIn: undefined,
  });
  /** The thread's room as the message rows read it: its id (files, avatars), you, and these messages (quotes). */
  const roomOf = (r: BriefRow, me: string, messages: ChatMessage[]) =>
    ({
      id: r.book,
      me,
      book: { title: r.room, owner: "" },
      members: [],
      online: [],
      messages,
      typing: {},
      acks: [],
      suggestions: [],
      epics: [],
    }) as unknown as Room;
  /** Read-only: what a message would do in the room opens the thread instead. */
  const stillActions: ChatActions = {
    request: async () => ({ ok: false, error: t("Abra a thread para agir.") }),
    draftReply: () => actions.open(),
    reply: () => actions.open(),
    navigate: () => actions.open(),
    openFile: () => actions.open(),
    openThread: () => actions.open(),
  };
  // Opens at the newest message, like the room, and stays there while images load, until you scroll up.
  let scroller = $state<HTMLElement | null>(null),
    stick = true;
  function onscroll() {
    if (!scroller) return;
    stick =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 8;
  }
  function follow(node: HTMLElement) {
    const toEnd = () => {
      if (stick && scroller) scroller.scrollTop = scroller.scrollHeight;
    };
    const observer = new ResizeObserver(toEnd);
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }
  $effect(() => {
    void item?.key;
    stick = true;
  });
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
          : did === "dismissed"
            ? {
                icon: "bell-off-01" as const,
                text: t("dispensada até precisar de você"),
              }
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

  // ---- reply: R opens it, the chips fill it, Enter sends and goes on, Esc cancels. The field is the room's composer
  // (ComposerForm) bound to the item's room and thread (triageReply.ts): its @ list, its mention links and its optimistic
  // send (composer/outbox.ts) are the room's ----
  let replying = $state(false),
    composerHost = $state<HTMLElement | null>(null);
  /** The item's room: undefined while it is read, null when it could not be. */
  const bound = $derived(row ? rooms[row.book] : undefined);
  /** The composer's draft of this thread, and your messages it has not seen the thread's copy of yet. */
  let entry: ComposerEntry | null = null,
    outbox = $state<readonly OutboxItem[]>([]),
    sent = $state<readonly string[]>([]);
  $effect(() => {
    const r = row,
      b = bound;
    if (!r || !b) {
      entry = null;
      outbox = [];
      return;
    }
    const next = triageDrafts.entry({
      account: b.room.me,
      roomId: r.book,
      thread: r.thread,
    });
    entry = next;
    return next.outbox.subscribe((items) => {
      outbox = items;
      sent = sentReplies(
        untrack(() => sent),
        items,
      );
    });
  });
  // The thread read again after a reply has its copy (same client_id): the sending row goes, the copy takes its place.
  $effect(() => {
    const got = row ? threads[row.key] : undefined,
      b = bound,
      pending = outbox.length;
    if (!got || !b || !pending || !entry) return;
    entry.observeEcho({
      ...b.room,
      messages: [...b.room.messages, ...got.messages],
    });
  });
  /** The composer's commands: a message to this thread tells the triage (its stamp, then on). */
  const request = $derived.by(() => {
    const r = row,
      b = bound;
    if (!r || !b) return null;
    const key = r.key;
    return triageRequest(b.run, r.thread, {
      start() {
        // Sent: the reply is in the thread now, in sight; the keys are the triage's again.
        replying = false;
        root?.focus();
        actions.replying(key);
        void showReply();
      },
      sent: (ok) => actions.replied(key, ok),
    });
  });
  function retry(clientId: string) {
    if (entry && bound && request) retryReply(entry, bound, request, clientId);
  }
  /** Your newest unsent row, in sight (a phone's sheet starts at the item's top). */
  async function showReply() {
    await tick();
    [...(root?.querySelectorAll("[data-triage-thread] [data-outgoing]") ?? [])]
      .at(-1)
      ?.scrollIntoView({ block: "nearest" });
  }
  // A reply that did not go grows its row with "Não enviada": it stays in sight, with "Tentar de novo".
  $effect(() => {
    if (outbox.at(-1)?.status === "failed") untrack(() => void showReply());
  });
  /** The composer's bridge: the Inbox's, with the room's names for its @ list. */
  const composerVb = $derived(bound ? bridgeOf(bound.room.names ?? {}) : null);
  function focusField() {
    const box = composerHost?.querySelector<HTMLTextAreaElement>(
      "[data-composer] textarea",
    );
    if (!box) return;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }
  async function startReply() {
    replying = true;
    await tick();
    focusField();
  }
  function stopReply() {
    replying = false;
    entry?.edit("");
    (document.activeElement as HTMLElement | null)?.blur();
    root?.focus();
  }
  /** Esc in the composer (its @ list closes first, there): the reply closes. */
  function onComposerKey(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    stopReply();
  }
  // A new item starts clean.
  let shown = $state<string | null>(null);
  $effect(() => {
    const key = item?.key ?? null;
    if (key === shown) return;
    shown = key;
    replying = false;
    snoozeOpen = false;
  });

  const go = (index: number) => {
    if (index >= 0 && index < items.length && index !== at) actions.go(index);
  };
  /** What this item lets you do: on one settled here, any other action (canSettle). Nothing while its last action is on
   *  its way. R only while it is open. */
  const did = $derived(item?.did ?? null);
  const can = (kind: SettleKind) => !saving && canSettle(did, kind);
  function act(key: "e" | "s" | "r" | "d" | "m") {
    if (!row) return;
    if (key === "e") {
      if (can("done")) actions.settle("done");
    } else if (key === "d") {
      if (can("dismissed")) actions.settle("dismissed");
    } else if (key === "m") {
      if (row.group === "done" && can("kept")) actions.settle("kept");
    } else if (key === "s") {
      if (can("snoozed")) snoozeOpen = !snoozeOpen;
    } else if (!did && !saving) void startReply();
  }
  /** M is for what looks done: elsewhere it shows, off, with why. */
  const keepHint = $derived(
    row?.group === "done"
      ? t("Manter aberta (M)")
      : t("M só vale para o que parece concluída"),
  );
  // Phone bar: five actions side by side.
  const BAR = "h-13 min-w-0 flex-1 flex-col gap-0.5 px-1 text-xs";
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
    x0 = $state<number | null>(null),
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
      class="rounded-full text-muted-foreground max-md:hidden"
      disabled={at === 0}
      data-triage-prev
      onclick={() => go(at - 1)}
      ><Icon icon="chevron-left" size={16} /></IconButton
    >
    <span
      data-triage-position
      class="flex items-center gap-1.5 whitespace-nowrap"
      aria-live="polite"
      ><span class="text-foreground">{t("Feito hoje: {n}", { n: done })}</span
      ><span aria-hidden="true">·</span><span
        >{t("{n} esperando", { n: waiting })}</span
      ></span
    >
    <IconButton
      label={t("Próxima (J)")}
      size="icon-sm"
      class="rounded-full text-muted-foreground max-md:hidden"
      disabled={at >= items.length - 1}
      data-triage-next
      onclick={() => go(at + 1)}
      ><Icon icon="chevron-right" size={16} /></IconButton
    >
  </div>{/snippet}

{#snippet head(r: BriefRow, did: Receipt["did"] | null, answered = false)}<div
    class="flex items-center gap-2 text-xs text-muted-foreground"
  >
    <RoomAvatar
      title={r.room}
      icon={icon(r.book)}
      {lang}
      size="2xs"
      surface="background"
    /><span class="min-w-0 truncate">{r.room} · {place(r)}</span>
    {#if !did && (answered || (r.group === "needs" && r.back))}<span
        data-triage-back={answered
          ? "answer"
          : r.group === "needs"
            ? r.back
            : undefined}
        class="inline-flex min-w-0 items-center gap-1 truncate rounded-full bg-link/15 px-1.5 text-[11px] leading-4 text-link"
        ><Icon icon="reverse-left" size={11} />{t("voltou")}: {answered
          ? t("nova resposta")
          : r.group === "needs" && r.back
            ? back(r.back)
            : ""}</span
      >{/if}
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
  </div>
  {#if peekOf(r)?.prs.length || peekOf(r)?.files.length}{@const p = peekOf(r)!}
    <div class="flex flex-col gap-2">
      <span class={LABEL}>{t("Arquivos")}</span>
      <div
        data-triage-files
        class="flex gap-2.5 overflow-x-auto max-md:-mx-4 max-md:px-4 md:grid md:grid-cols-2"
      >
        {#each p.files.filter((f) => isImage(f.type)) as f (f.id)}<a
            href={fileSrc(r.book, f.id)}
            target="_blank"
            rel="noreferrer"
            data-triage-image
            class="flex w-60 shrink-0 flex-col overflow-hidden rounded-xl bg-card shadow-edge md:w-auto"
            ><img
              src={fileSrc(r.book, f.id)}
              alt={f.name}
              loading="lazy"
              class="h-32 w-full border-b border-border bg-muted object-cover object-top md:h-40"
            /><span class="truncate px-3.5 py-2.5 font-medium">{f.name}</span
            ></a
          >{/each}
        {#each p.prs as pr (pr.url)}<a
            href={pr.url}
            target="_blank"
            rel="noreferrer"
            data-triage-pr
            class="flex w-60 shrink-0 flex-col gap-1 rounded-xl bg-card px-3.5 py-3 shadow-edge hover:bg-accent md:w-auto"
            ><span
              class="flex items-center gap-1.5 text-xs text-muted-foreground"
              ><Icon icon="git-branch-01" size={12} />{pr.repo}#{pr.n}</span
            ><span class="truncate font-medium">{t("Pull request")}</span></a
          >{/each}
        {#each p.files.filter((f) => !isImage(f.type)) as f (f.id)}<a
            href={fileSrc(r.book, f.id)}
            target="_blank"
            rel="noreferrer"
            data-triage-file
            class="flex w-60 shrink-0 items-center gap-2 rounded-xl bg-card px-3.5 py-3 shadow-edge hover:bg-accent md:w-auto"
            ><Icon
              icon="file-06"
              size={16}
              class="shrink-0 text-muted-foreground"
            /><span class="truncate">{f.name}</span></a
          >{/each}
      </div>
    </div>{/if}{/snippet}

{#snippet thread(r: BriefRow)}{@const got = threads[r.key]}{@const line =
    last(r)}{@const me = got?.me ?? bound?.room.me ?? ""}
  {#if got?.messages.length || outbox.length}{@const rows = withOutbox(
      got ? rowsOf(got) : [],
      outbox,
      me,
    )}{@const room = roomOf(r, me, rows)}{@const bridge = bridgeOf({
      ...bound?.room.names,
      ...got?.names,
    })}
    <div data-triage-thread class="flex flex-col pb-2">
      {#if got?.more}<p
          data-triage-older
          class="m-0 flex items-center justify-center gap-1.5 px-3 pt-2 pb-1 text-xs text-muted-foreground"
        >
          <Icon icon="info-circle" size={12} />{t(
            "Mensagens anteriores estão na thread",
          )}
        </p>{/if}
      {#each rows as m, i (rowKey(m, me))}{@const before = rows[i - 1]}
        {#if newDay(before, m)}<div
            data-day-divider
            role="separator"
            class="my-3 flex items-center gap-3 px-3 text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
          >
            {dayLabel(m.ts, Date.now(), bridge.locale, (text) => t(text))}
          </div>{/if}
        <Message
          message={m}
          previous={newDay(before, m) || before?.system ? undefined : before}
          vb={bridge}
          {room}
          actions={stillActions}
          onretry={retry}
          ondiscard={(id) => entry?.discard(id)}
          line={hasReplyLine(m, sent)}
          quiet={!!m.outgoing && rows[i + 1]?.outgoing?.status === "sending"}
          still
        />{/each}
    </div>{:else if line && got !== undefined}<div
      data-triage-thread
      class="flex items-start gap-2.5"
    >
      <Avatar
        subject={{ kind: "person", name: line.who }}
        size="sm"
        class="size-7"
      />
      <div class="min-w-0 flex-1">
        <div class="flex gap-2 text-xs leading-5 text-muted-foreground">
          <b class="font-medium text-foreground">{line.who}</b>{age(r.since)}
        </div>
        <p class="m-0 break-words">{line.text}</p>
      </div>
    </div>{:else if got !== undefined}<p
      class="m-0 text-xs text-muted-foreground"
    >
      {t("Abra a thread para ver as mensagens.")}
    </p>{/if}{/snippet}

{#snippet snoozeMenu()}<Popover bind:open={snoozeOpen}
    ><PopoverTrigger
      >{#snippet child({ props })}<Button
          {...props}
          variant="ghost"
          size={wide ? "sm" : "default"}
          data-triage-key="S"
          disabled={!can("snoozed")}
          class={wide ? "font-normal" : cn(BAR, "font-medium")}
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
    {#if replying && !did}<div
        class="flex gap-1.5 overflow-x-auto md:flex-wrap"
      >
        {#each suggestions(r) as s (s)}<Button
            variant="outline"
            size="xs"
            class="shrink-0 rounded-full"
            data-triage-suggestion
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => {
              entry?.edit(s);
              focusField();
            }}>{s}</Button
          >{/each}
      </div>{/if}
    {#if bound && request && composerVb && !did}<!-- The room's composer, bound to this thread: a new item mounts it
         again (its draft is that thread's). -->
      <div
        bind:this={composerHost}
        role="presentation"
        data-triage-composer={r.book}
        onfocusin={() => (replying = true)}
        onkeydown={onComposerKey}
      >
        {#key r.key}<ComposerForm
            room={bound.room}
            thread={r.thread}
            vb={composerVb}
            drafts={triageDrafts}
            {request}
            upload={bound.upload}
            navigate={() => actions.open()}
            agents={bound.agents}
            agentsByFull={bound.agentsByFull}
            rooms={bound.rooms}
            colleagues={bound.colleagues}
            placeholder={t("Responder na thread…")}
          />{/key}
      </div>{:else}<div
        class="flex min-h-12 items-center rounded-xl bg-muted px-3.5 text-sm text-subtle-foreground"
        data-triage-reply-off
      >
        {bound === null && !did
          ? t("Não deu para abrir a sala.")
          : t("Responder na thread…")}
      </div>{/if}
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
    <!-- Computer: over the sidebar and the room, the rail (68 px, 232 px with names) still beside it. -->
    <div
      bind:this={root}
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-label={t("Triagem")}
      data-triage-focus="wide"
      class="fixed inset-y-2 right-2 {$railNames
        ? 'left-[232px]'
        : 'left-[68px]'} z-50 flex min-w-0 animate-in flex-col overflow-hidden rounded-surface bg-background font-sans text-sm text-foreground shadow-edge outline-none fade-in-0 slide-in-from-bottom-1"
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
                  aria-busy={saving}
                  data-triage-saving={saving ? "" : undefined}
                  class="mx-auto flex max-w-[42.5rem] animate-in flex-col gap-4.5 px-10 pt-8 pb-6 duration-150 fade-in-0 slide-in-from-right-4"
                >
                  {@render head(
                    row,
                    item?.did ?? null,
                    item?.answered ?? false,
                  )}
                </div>{/key}{/if}
          </div>
          <footer
            class="flex shrink-0 items-center gap-1 border-t border-border px-3 py-2"
          >
            <Button
              variant="ghost"
              size="sm"
              data-triage-key="E"
              disabled={!can("done")}
              onclick={() => act("e")}
              ><kbd class={KBD_CLASS}>E</kbd>{t("Concluir")}</Button
            >
            {@render snoozeMenu()}
            <Button
              variant="ghost"
              size="sm"
              data-triage-key="R"
              disabled={!!did || saving}
              onclick={() => act("r")}
              ><kbd class={KBD_CLASS}>R</kbd>{t("Responder")}</Button
            >
            <Button
              variant="ghost"
              size="sm"
              data-triage-key="D"
              disabled={!can("dismissed")}
              title={t(
                "Sai do seu Inbox e volta quando alguém precisar de você",
              )}
              onclick={() => act("d")}
              ><kbd class={KBD_CLASS}>D</kbd>{t("Dispensar")}</Button
            >
            <span title={keepHint} class="inline-flex"
              ><Button
                variant="ghost"
                size="sm"
                data-triage-key="M"
                aria-label={keepHint}
                disabled={row?.group !== "done" || !can("kept")}
                class="font-normal text-muted-foreground"
                onclick={() => act("m")}
                ><kbd class={KBD_CLASS}>M</kbd>{t("Manter aberta")}</Button
              ></span
            >
            <span class="flex-1"></span>
            {#if error}<span role="alert" class="text-xs text-destructive-text"
                >{error}</span
              >{:else}<span
                data-triage-hint
                class="min-w-0 truncate text-xs text-muted-foreground"
                >{t(
                  "Dá para voltar a um item com K ou ← e escolher outra ação.",
                )}</span
              >{/if}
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
          <!-- The newest message at the bottom: mt-auto on the column, not justify-end on the scroller, which makes the
               start of a long thread unreachable (the same as the room's chat). -->
          <div
            bind:this={scroller}
            {onscroll}
            data-triage-scroller
            class="flex min-h-0 flex-1 flex-col overflow-y-auto px-1"
          >
            <div class="mt-auto" use:follow>
              {#if row}{#key item?.key}{@render thread(row)}{/key}{/if}
            </div>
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
                aria-busy={saving}
                data-triage-saving={saving ? "" : undefined}
                use:swipeStyle={dx}
                class={cn(
                  "flex animate-in flex-col gap-3 px-4 pt-1.5 pb-2 opacity-(--swipe-o) select-none fade-in-0 [transform:translateX(var(--swipe-x))_rotate(var(--swipe-r))]",
                  x0 === null &&
                    "transition-[transform,opacity] duration-200 ease-out",
                )}
              >
                {@render head(row, item?.did ?? null, item?.answered ?? false)}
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
            class="flex shrink-0 justify-around gap-0.5 border-t border-border px-1.5 pt-1.5 pb-5.5"
          >
            <Button
              variant="ghost"
              class={BAR}
              data-triage-key="E"
              disabled={!can("done")}
              onclick={() => act("e")}
              ><Icon icon="check" size={20} />{t("Concluir")}</Button
            >
            {@render snoozeMenu()}
            <Button
              variant="ghost"
              class={BAR}
              data-triage-key="R"
              disabled={!!did || saving}
              onclick={() => act("r")}
              ><Icon icon="corner-down-right" size={20} />{t(
                "Responder",
              )}</Button
            >
            <Button
              variant="ghost"
              class={BAR}
              data-triage-key="D"
              disabled={!can("dismissed")}
              onclick={() => act("d")}
              ><Icon icon="bell-off-01" size={20} />{t("Dispensar")}</Button
            >
            <Button
              variant="ghost"
              class={BAR}
              data-triage-key="M"
              aria-label={keepHint}
              disabled={row?.group !== "done" || !can("kept")}
              onclick={() => act("m")}
              ><Icon icon="x" size={20} />{t("Manter")}</Button
            >
          </div>{/if}
      </div>
    </div>
  {/if}
</Portal>
