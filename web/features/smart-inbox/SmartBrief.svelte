<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import type { Message } from "../../../shared/room";
  import type {
    BriefBack,
    BriefSweepWhy,
    InboxBrief,
  } from "../../../shared/inboxBrief";
  import type { ChatBridge } from "../../app/chatTypes";
  import type {
    TriagePeekItem,
    TriageThreadResult,
  } from "../../../shared/schemas";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import Button from "../../lib/studio/Button.svelte";
  import Checkbox from "../../lib/studio/Checkbox.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import { cn } from "../../lib/studio/utils";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import TriageFocus, {
    type FocusActions,
    type FocusItem,
  } from "./TriageFocus.svelte";
  import {
    BOX_ROWS,
    briefGroups,
    briefKey,
    briefLocal,
    briefRow,
    canSettle,
    claimKeys,
    ownsKeys,
    receiptCounts,
    remindTag,
    saveBriefLocal,
    nextOpen,
    settleLocal,
    settleSteps,
    sendSettle,
    focusHere,
    unsettleLocal,
    stepRow,
    sweepRows,
    tomorrowAt9,
    triageMinutes,
    triageRows,
    type BriefLocal,
    type BriefRow,
    type InboxBriefPort,
    type Receipt,
    type ReceiptCounts,
  } from "./brief";
  import {
    REPLY_BEAT_MS,
    type TriageRoom,
    type TriageRoomPort,
  } from "./triageReply";
  /**
   * chat's summary of the day in the smart Inbox (shared/inboxBrief.ts; approved mock v5, Pamela m7690, deco.chat
   * thread 2ab5c1c0): the greeting with the counts, "Triar agora" on top (optional), then every box at once, each one
   * short ("Precisa de você" 3 rows, "Parecem concluídas" and "Paradas" 2, each with its own "+N mais"). Each row is one
   * title and "what · since"; a click opens its thread. On a computer, hover or focus shows its actions: Concluir (E),
   * Adiar (S) and Dispensar (D) on what needs you, ✓ and "Não fechar" (M) on what looks done, "Lembrar" on what is
   * stuck. On a phone a long press opens them in a sheet. "Dispensar N paradas…" (deco.chat thread 732daf8a, C) opens a
   * list to review. Every action goes to the server at once, with no undo; a refused one comes back with its error.
   * "Triar agora" (T) is a focus mode (TriageFocus). Its end is "Tudo em dia" (Dex, the counts, what comes next; one
   * line once seen) or, when you stop midway, "X de Y · faltam N" with the rest and "Continuar". No agent needed.
   */
  let {
    brief,
    message,
    roomId,
    port,
    vb,
  }: {
    brief: InboxBrief;
    message: Message;
    roomId: string;
    port: InboxBriefPort &
      TriageRoomPort & { icon?: (book: string) => string | null };
    vb: ChatBridge;
  } = $props();
  const t = (pt: string, vars?: Record<string, string | number>) =>
    vb.t(pt, vars);
  const lang = $derived(vb.locale?.startsWith("en") ? "en" : "pt");
  const id = $derived(`${roomId}:${message.id}`);
  // Its message is its key (InteractiveBody's {#key}): the state it starts from is read once.
  let local = $state<BriefLocal>(
    structuredClone(briefLocal(untrack(() => `${roomId}:${message.id}`))),
  );
  $effect(() => saveBriefLocal(id, $state.snapshot(local)));
  /** Items waiting for the server, including when you leave the triage and return to the summary. */
  let saving = $state<string[]>([]);
  const canAct = (key: string) =>
    !saving.includes(key) && !local.gone.includes(key);
  const groups = $derived(briefGroups(brief, local.gone));
  const doneForBatch = $derived(groups.done.filter((r) => canAct(r.key)));
  const queue = $derived(triageRows(brief, local.gone));
  const sweep = $derived(sweepRows(brief, [...local.gone, ...saving]));
  let more = $state({ needs: false, done: false, stuck: false }),
    asking = $state<string | null>(null),
    sending = $state(false),
    error = $state<string | null>(null);

  // Computer or phone: the app's one breakpoint (MOBILE_QUERY, Tailwind's md).
  const query =
    typeof matchMedia === "function" ? matchMedia(MOBILE_QUERY) : null;
  let wide = $state(!(query?.matches ?? false));
  const onMedia = (event: MediaQueryListEvent) => (wide = !event.matches);
  onMount(() => query?.addEventListener("change", onMedia));
  onDestroy(() => query?.removeEventListener("change", onMedia));

  const age = (ts: number) => vb.ago(ts);
  const hello = $derived.by(() => {
    const h = new Date(message.ts).getHours();
    return h < 12 ? t("Bom dia") : h < 18 ? t("Boa tarde") : t("Boa noite");
  });
  const parts = $derived(
    [
      groups.total.needs
        ? {
            strong: true,
            text:
              groups.total.needs === 1
                ? t("{n} precisa de você", { n: 1 })
                : t("{n} precisam de você", { n: groups.total.needs }),
          }
        : null,
      groups.total.done
        ? {
            strong: false,
            text:
              groups.total.done === 1
                ? t("{n} parece concluída", { n: 1 })
                : t("{n} parecem concluídas", { n: groups.total.done }),
          }
        : null,
      groups.total.stuck
        ? {
            strong: false,
            text:
              groups.total.stuck === 1
                ? t("{n} está parada", { n: 1 })
                : t("{n} estão paradas", { n: groups.total.stuck }),
          }
        : null,
    ].filter((p) => p !== null),
  );
  const verb = (v: string) =>
    v === "decide"
      ? t("decidir")
      : v === "approve"
        ? t("aprovar")
        : v === "review"
          ? t("revisar")
          : v === "do"
            ? t("fazer")
            : v === "confirm"
              ? t("confirmar")
              : t("responder");
  /** Why a row looks done, in a few words. */
  const proofText = (d: { proof: string; quote?: string }) =>
    d.proof === "said"
      ? `“${d.quote ?? ""}”`
      : d.proof === "tasks"
        ? t("tarefas feitas")
        : t("entregue pelo agent");
  /** Why a dismissed thread came back ("voltou: seu Claude pede ok"). */
  const backText = (b: BriefBack) =>
    b === "agent"
      ? t("seu agent pede ok")
      : b === "mention"
        ? t("mencionaram você")
        : b === "review"
          ? t("tarefa sua em revisão")
          : b === "task"
            ? t("tarefa atribuída a você")
            : b === "reminder"
              ? t("lembrete para você")
              : t("comunicado para você");
  /** Why "Dispensar N paradas…" offers a row. */
  const whyText = (w: BriefSweepWhy) =>
    w === "resolved"
      ? t("quem pediu já resolveu")
      : w === "moved"
        ? t("a conversa seguiu sem você")
        : t("você leu e seguiu em frente");

  // ---- actions on the rows: at once to the server, no undo (mock v5). The row leaves now; a refusal brings it back ----
  async function act(
    keys: string[],
    receipts: Receipt[],
    run: () => Promise<boolean>,
    failed: string,
  ) {
    if (keys.some((key) => !canAct(key))) return;
    saving = [...saving, ...keys];
    error = null;
    local.gone = [...local.gone, ...keys];
    local.receipts = [...local.receipts, ...receipts];
    try {
      if (await run()) return;
    } catch {
      // A request that throws also restores its rows.
    } finally {
      saving = saving.filter((k) => !keys.includes(k));
    }
    const left = new Set(receipts.map((r) => r.key));
    local.gone = local.gone.filter((k) => !keys.includes(k));
    local.receipts = local.receipts.filter((r) => !left.has(r.key));
    error = failed;
  }
  const one = (row: BriefRow, did: Receipt["did"], until?: number) => [
    { key: row.key, title: row.title, did, ...(until ? { until } : {}) },
  ];
  const refsOf = (row: BriefRow) => (row.group === "needs" ? row.refs : []);
  function conclude(row: BriefRow) {
    void act(
      [row.key],
      one(row, "done"),
      () =>
        port.done([{ book: row.book, thread: row.thread, refs: refsOf(row) }]),
      t("Não deu para concluir."),
    );
  }
  function snooze(row: BriefRow) {
    const until = tomorrowAt9();
    void act(
      [row.key],
      one(row, "snoozed", until),
      () => port.snooze(row, until),
      t("Não deu para adiar."),
    );
  }
  function dismiss(row: BriefRow) {
    void act(
      [row.key],
      one(row, "dismissed"),
      () =>
        port.dismiss(
          [{ book: row.book, thread: row.thread, refs: refsOf(row) }],
          "row",
        ),
      t("Não deu para dispensar."),
    );
  }
  /** "Não fechar": this thread is not offered as done again until a newer line. */
  function keep(row: BriefRow) {
    void act(
      [row.key],
      one(row, "kept"),
      () => port.keep(row),
      t("Não deu para manter aberta."),
    );
  }
  function concludeAll() {
    const rows = doneForBatch;
    if (!rows.length) return;
    void act(
      rows.map((r) => r.key),
      [
        {
          key: `batch:${rows.length}:${Date.now()}`,
          title: t("{n} concluídas", { n: rows.length }),
          did: "done",
          n: rows.length,
        },
      ],
      () => port.done(rows.map((r) => ({ book: r.book, thread: r.thread }))),
      t("Não deu para concluir."),
    );
  }

  // ---- "Dispensar N paradas…" (C): a list to review, every row checked; uncheck what stays ----
  let sweeping = $state(false),
    picked = $state<string[]>([]);
  const pickedSweep = $derived(sweep.filter((s) => picked.includes(s.key)));
  function openSweep() {
    picked = sweep.map((s) => s.key);
    sweeping = true;
  }
  async function confirmSweep() {
    const rows = pickedSweep;
    sweeping = false;
    if (!rows.length) return;
    await act(
      rows.map((r) => r.key),
      [
        {
          key: `sweep:${rows.length}:${Date.now()}`,
          title: t("{n} dispensadas", { n: rows.length }),
          did: "dismissed",
          n: rows.length,
        },
      ],
      () =>
        port.dismiss(
          rows.map((r) => ({ book: r.book, thread: r.thread, refs: r.refs })),
          "sweep",
        ),
      t("Não deu para dispensar."),
    );
  }

  // ---- the keys of a focused row: E, S and D on what needs you; E and M on what looks done; J and K move ----
  let boxes = $state<HTMLElement | null>(null);
  function onRowKey(event: KeyboardEvent) {
    if (event.defaultPrevented) return;
    const key = briefKey(event);
    if (!key || !["j", "k", "e", "s", "d", "m"].includes(key)) return;
    const el = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      "[data-brief-row]",
    );
    if (!el || !boxes) return;
    const rows = [
      ...(el.closest("ul")?.querySelectorAll<HTMLElement>("[data-brief-row]") ??
        []),
    ];
    const at = rows.indexOf(el);
    if (key === "j" || key === "k") {
      event.preventDefault();
      event.stopPropagation();
      rows[stepRow(at, rows.length, key)]?.focus();
      return;
    }
    const row = briefRow(brief, el.dataset.briefRow ?? "");
    if (!row || row.group === "stuck") return;
    const run =
      key === "e"
        ? conclude
        : row.group === "needs" && key === "s"
          ? snooze
          : row.group === "needs" && key === "d"
            ? dismiss
            : row.group === "done" && key === "m"
              ? keep
              : null;
    if (!run) return;
    event.preventDefault();
    event.stopPropagation();
    run(row);
    // The focus stays on the list: the row that took this one's place.
    queueMicrotask(() =>
      rows
        .filter((r) => r !== el && r.isConnected)
        [Math.min(at, rows.length - 2)]?.focus(),
    );
  }

  // ---- phone: a long press on a row opens its actions in a sheet ----
  const LONG_PRESS_MS = 450;
  let held = $state<BriefRow | null>(null),
    sheetOpen = $state(false),
    press: {
      timer: ReturnType<typeof setTimeout>;
      x: number;
      y: number;
    } | null = null,
    swallow = false;
  function cancelPress() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
  onDestroy(cancelPress);
  function hold(row: BriefRow) {
    held = row;
    sheetOpen = true;
  }
  const pressable = (row: BriefRow) => ({
    onpointerdown(event: PointerEvent) {
      swallow = false;
      cancelPress();
      if (wide || event.pointerType === "mouse") return;
      const { clientX: x, clientY: y } = event;
      press = {
        x,
        y,
        timer: setTimeout(() => {
          press = null;
          swallow = true;
          hold(row);
        }, LONG_PRESS_MS),
      };
    },
    onpointermove(event: PointerEvent) {
      if (
        press &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8
      )
        cancelPress();
    },
    onpointerup: cancelPress,
    onpointercancel: cancelPress,
    oncontextmenu(event: MouseEvent) {
      if (wide) return;
      event.preventDefault();
      if (press) swallow = true;
      cancelPress();
      hold(row);
    },
    onclick(event: MouseEvent) {
      // A long press that opened the sheet is not also a tap on the row.
      if (swallow) {
        swallow = false;
        event.preventDefault();
        return;
      }
      open(row);
    },
  });
  function fromSheet(run: (row: BriefRow) => void) {
    const row = held;
    sheetOpen = false;
    if (row) run(row);
  }

  // As every open: at what you last read, else the end (chat-viewport), never at the message (msg 3748). A task of
  // yours in review is the exception: it opens at the agent's message that asks for the ok (Pamela, thread 3bf05c29).
  function open(row: BriefRow) {
    const msg =
      row.group === "needs" && row.verb === "review" ? row.msg : undefined;
    port.open({ book: row.book, thread: row.thread, ...(msg ? { msg } : {}) });
  }
  const remindText = (row: BriefRow) =>
    row.group === "stuck" && row.who
      ? t("{tag} consegue dar uma olhada aqui?", { tag: remindTag(row.who) })
      : "";
  async function remind(row: BriefRow) {
    if (row.group !== "stuck" || !row.who || sending || !canAct(row.key))
      return;
    const { key, title, who } = row;
    saving = [...saving, key];
    sending = true;
    error = null;
    try {
      if (await port.remind(row, remindText(row))) {
        Object.assign(
          local,
          settleLocal(local, { key, title, did: "reminded", who: who.name }),
        );
        return;
      }
    } catch {
      // A request that throws uses the same error as a refused reminder.
    } finally {
      saving = saving.filter((k) => k !== key);
      sending = false;
      asking = null;
    }
    error = t("Não deu para enviar.");
  }

  // ---- the triage: a focus mode over the frame (TriageFocus); each action goes to the server at once, as a reply does.
  // The item gets its stamp and the triage goes on once the server took it; a refused one stays as it was, with its
  // error. To change one, go back to it and pick another (canSettle, settleSteps: a concluded thread opens again) ----
  /** What the server refused, by item: shown on that item in the focus mode until you act on it again. */
  let focusErrors = $state<Record<string, string>>({});
  const setFocusError = (key: string, text: string | null) => {
    const { [key]: _, ...rest } = focusErrors;
    focusErrors = text ? { ...rest, [key]: text } : rest;
  };
  const rowOf = (key: string) => briefRow(brief, key);
  const focusItems = $derived.by((): FocusItem[] => {
    const tr = local.triage;
    if (!tr) return [];
    return tr.keys.flatMap((key) => {
      const row = rowOf(key);
      if (!row) return [];
      const r = local.gone.includes(key)
        ? [...local.receipts].reverse().find((x) => x.key === key)
        : undefined;
      return [{ key, row, did: r?.did ?? null }];
    });
  });
  const focusAt = $derived(
    Math.max(0, Math.min(local.triage?.at ?? 0, focusItems.length - 1)),
  );
  /** "Triar agora", or "Continuar (N)" after a stop: the rows still here, in order. A continue keeps its first start. */
  function startTriage(resume = false) {
    if (!queue.length) return;
    error = null;
    focusErrors = {};
    sweeping = false;
    local.end = false;
    const keys = queue.map((r) => r.key);
    local.last =
      resume && local.last
        ? { ...local.last, took: undefined }
        : { keys, started: Date.now() };
    local.triage = { keys, at: 0 };
    void loadPeeks(queue);
  }
  // What the focus mode shows of each row beyond the brief (summary, PRs, files): one request per triage.
  let peeks = $state<Record<string, TriagePeekItem>>({});
  async function loadPeeks(rows: readonly BriefRow[]) {
    if (!port.peek) return;
    const want = rows.filter((r) => !peeks[r.key]);
    if (!want.length) return;
    const got = await port.peek(want).catch(() => null);
    if (!got) return;
    const next = { ...peeks };
    for (const p of got) next[`${p.book_id}/${p.thread}`] = p;
    peeks = next;
  }
  // The thread of the item on screen, and of the next one, drawn as the room draws it: one request per thread, kept for
  // the triage. null: it did not come (the brief's own line shows).
  let threads = $state<Record<string, TriageThreadResult | null>>({});
  const asked = new Set<string>();
  async function loadThread(row: BriefRow | undefined) {
    if (!row || !port.thread || asked.has(row.key)) return;
    asked.add(row.key);
    const got = await port.thread(row).catch(() => null);
    threads = { ...threads, [row.key]: got };
  }
  // The room of each item, for the reply's composer (triageReply.ts): one read per room, kept for the triage. null:
  // it could not be read.
  let rooms = $state<Record<string, TriageRoom | null>>({});
  const roomsAsked = new Set<string>();
  async function loadRoom(row: BriefRow | undefined) {
    if (!row || !port.room || roomsAsked.has(row.book)) return;
    roomsAsked.add(row.book);
    const got = await port.room(row).catch(() => null);
    rooms = { ...rooms, [row.book]: got };
  }
  $effect(() => {
    if (!local.triage) return;
    void loadThread(focusItems[focusAt]?.row);
    void loadThread(focusItems[focusAt + 1]?.row);
    void loadRoom(focusItems[focusAt]?.row);
    void loadRoom(focusItems[focusAt + 1]?.row);
  });
  /** On from the current item to the next one still open; none left: the triage ends by itself. */
  function advance() {
    const tr = local.triage;
    if (!tr) return;
    const keys = focusItems.map((i) => i.key);
    const j = nextOpen(keys, focusAt, (k) => !local.gone.includes(k));
    if (j < 0) {
      setTimeout(() => {
        if (local.triage === tr || local.triage?.keys === tr.keys) exitTriage();
      }, 450);
      return;
    }
    local.triage = { ...tr, at: j };
  }
  function go(index: number) {
    const tr = local.triage;
    if (tr) local.triage = { ...tr, at: index };
  }
  const focusActions: FocusActions = {
    settle(kind, until) {
      const item = focusItems[focusAt];
      if (!item || saving.includes(item.key) || !canSettle(item.did, kind))
        return;
      if (kind === "kept" && item.row.group !== "done") return;
      const row = item.row,
        tr = local.triage;
      const receipt: Receipt = {
        key: row.key,
        title: row.title,
        did: kind,
        ...(kind === "snoozed" && until ? { until } : {}),
      };
      const steps = settleSteps(
        item.did,
        kind,
        row.thread,
        until ?? tomorrowAt9(),
      );
      setFocusError(row.key, null);
      saving = [...saving, row.key];
      void sendSettle(port, row, steps)
        .catch(() => ({ ok: false, back: false }))
        .then(({ ok, back }) => {
          saving = saving.filter((k) => k !== row.key);
          const here = focusHere(
            local.triage,
            tr,
            focusItems[focusAt]?.key,
            row.key,
          );
          if (ok) {
            Object.assign(local, settleLocal(local, receipt));
            // An answer after you left: the summary shows its receipt and the end.
            if (!local.triage) local.end = true;
            if (here) advance();
            return;
          }
          // What it had was taken back, the rest did not go: it is open again.
          if (back) Object.assign(local, unsettleLocal(local, row.key, null));
          if (local.triage) setFocusError(row.key, t("Não deu para salvar."));
          else error = t("Não deu para salvar.");
        });
    },
    // R: the room's composer sends (triageReply.ts); your reply is in the thread's preview at once, as in the room.
    replying(key) {
      setFocusError(key, null);
      if (!saving.includes(key)) saving = [...saving, key];
    },
    replied(key, ok) {
      saving = saving.filter((k) => k !== key);
      const row = rowOf(key),
        tr = local.triage;
      // Not sent: the row in the preview says "Não enviada", with "Tentar de novo", as in the room.
      if (!ok || !row) return;
      Object.assign(
        local,
        settleLocal(local, { key, title: row.title, did: "replied" }),
      );
      if (!local.triage) {
        local.end = true;
        return;
      }
      // The thread again: its copy of your reply takes the sending row's place. Then, once you saw it land, on.
      void (port.thread?.(row).catch(() => null) ?? Promise.resolve(null))
        .then((got) => {
          if (got) threads = { ...threads, [key]: got };
          return new Promise((done) => setTimeout(done, REPLY_BEAT_MS));
        })
        .then(() => {
          if (focusHere(local.triage, tr, focusItems[focusAt]?.key, key))
            advance();
        });
    },
    go,
    exit: () => exitTriage(),
    open() {
      const item = focusItems[focusAt];
      exitTriage();
      if (item) open(item.row);
    },
  };
  /** Back to the chat: the summary, in place, shows the end. Everything already went to the server, so there is nothing
   *  to undo here. */
  function exitTriage() {
    const tr = local.triage;
    if (!tr) return;
    local.triage = null;
    if (local.last)
      local.last = {
        ...local.last,
        took: Math.max(1, Math.round((Date.now() - local.last.started) / 6e4)),
      };
    if (
      local.receipts.some((r) => tr.keys.includes(r.key)) ||
      saving.some((k) => tr.keys.includes(k))
    )
      local.end = true;
  }
  function backToSummary() {
    local.end = false;
    local.endSeen = true;
  }
  const counts = $derived(receiptCounts(local.receipts));
  /** "4 concluídas · 3 adiadas · 1 respondida · 3 dispensadas · 1 mantida aberta". */
  const countLine = (c: ReceiptCounts) =>
    [
      c.done === 1
        ? t("1 concluída")
        : c.done
          ? t("{n} concluídas", { n: c.done })
          : "",
      c.snoozed === 1
        ? t("1 adiada")
        : c.snoozed
          ? t("{n} adiadas", { n: c.snoozed })
          : "",
      c.replied === 1
        ? t("1 respondida")
        : c.replied
          ? t("{n} respondidas", { n: c.replied })
          : "",
      c.dismissed === 1
        ? t("1 dispensada")
        : c.dismissed
          ? t("{n} dispensadas", { n: c.dismissed })
          : "",
      c.kept === 1
        ? t("1 mantida aberta")
        : c.kept
          ? t("{n} mantidas abertas", { n: c.kept })
          : "",
    ]
      .filter(Boolean)
      .join(" · ");
  /** "O que vem agora": when what you snoozed and what you dismissed come back. */
  const nextLine = $derived(
    [
      counts.snoozed === 1
        ? t("A adiada volta amanhã às 9h, no próximo resumo.")
        : counts.snoozed
          ? t("As adiadas voltam amanhã às 9h, no próximo resumo.")
          : "",
      counts.dismissed === 1
        ? t("A dispensada volta quando alguém precisar de você.")
        : counts.dismissed
          ? t("As dispensadas voltam quando alguém precisar de você.")
          : "",
    ]
      .filter(Boolean)
      .join(" ") || t("O próximo resumo chega amanhã às 9h."),
  );
  /** The last triage: its rows, how many were settled, and the ones still here. */
  const last = $derived.by(() => {
    const keys = local.last?.keys ?? [];
    const rest = keys
      .map((k) => (local.gone.includes(k) ? null : rowOf(k)))
      .filter((r): r is BriefRow => r !== null);
    return { total: keys.length, done: keys.length - rest.length, rest };
  });
  /** "Tudo em dia" was on screen: from the next time on it is one line (mock v5, note 6). */
  let endShown = false;
  $effect(() => {
    if (local.end && !last.rest.length && !local.endSeen) endShown = true;
  });
  onDestroy(() => {
    if (endShown)
      saveBriefLocal(id, { ...$state.snapshot(local), endSeen: true });
  });

  onMount(() => claimKeys(message.id));
  /** T (or "Triar agora") opens the triage; inside it, TriageFocus has the keys. */
  function onkey(event: KeyboardEvent) {
    if (!ownsKeys(message.id) || event.defaultPrevented || local.triage) return;
    if (briefKey(event) !== "t" || !queue.length) return;
    event.preventDefault();
    startTriage(local.end && last.rest.length > 0);
  }
  const ROW =
    "flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2.5 py-2 pl-3 text-left text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";
  const BOX =
    "overflow-hidden rounded-surface border border-border bg-card text-sm";
  const HEAD =
    "m-0 flex min-h-9 items-center gap-1.5 border-b border-border px-3 py-1.5 text-xs font-normal text-muted-foreground";
  const MORE =
    "flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-[13px] text-muted-foreground hover:bg-accent/40 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";
  const ACTIONS =
    "flex shrink-0 items-center gap-0.5 pr-2 pl-1 max-md:hidden md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100";
</script>

<!-- T opens the triage; while it is open, TriageFocus takes the keys (capture, before the sidebar's lists see them). -->
<svelte:window onkeydowncapture={onkey} />

{#snippet avatar(book: string, room: string)}<RoomAvatar
    title={room}
    icon={port.icon?.(book) ?? null}
    {lang}
    size="2xs"
    surface="background"
  />{/snippet}

{#snippet moreRow(key: "needs" | "done" | "stuck", n: number)}<li>
    <button
      type="button"
      data-brief-more={key}
      class={MORE}
      onclick={() => (more[key] = !more[key])}
      >{#if more[key]}<Icon icon="chevron-up" size={14} />{t(
          "Mostrar menos",
        )}{:else}{t("+{n} mais", { n })}{/if}</button
    >
  </li>{/snippet}

<div
  data-smart-brief={brief.day}
  data-triage={local.triage ? "on" : local.end ? "end" : undefined}
  class="flex max-w-[40rem] flex-col gap-2.5 font-sans text-sm"
>
  <p
    data-brief-headline
    class={cn(
      "m-0 leading-6",
      local.end ? "text-muted-foreground" : "text-foreground",
    )}
  >
    {hello}{brief.name ? `, ${brief.name}` : ""}.
    {#if parts.length}{#each parts as part, i (part.text)}{#if i > 0}{i ===
          parts.length - 1
            ? ` ${t("e")} `
            : ", "}{/if}{#if part.strong && !local.end}<b class="font-semibold"
            >{part.text}</b
          >{:else}{part.text}{/if}{/each}.{:else}{t(
        "Nada esperando você agora.",
      )}{/if}
  </p>

  {#if local.end && !last.rest.length && local.endSeen}
    <!-- "Tudo em dia", once seen: one line. -->
    <p
      data-brief-end="line"
      class="m-0 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground"
    >
      <Icon icon="check" size={14} class="shrink-0 text-success" /><span
        class="font-medium text-foreground">{t("Tudo em dia")}</span
      >{#if countLine(counts)}<span>· {countLine(counts)}</span>{/if}<button
        type="button"
        class="cursor-pointer underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        onclick={backToSummary}>{t("voltar ao resumo")}</button
      >
    </p>
  {:else if local.end && !last.rest.length}
    <!-- "Tudo em dia" (mock v5, note 6): Dex with no background, the counts and what comes next. No confetti. -->
    <section
      data-brief-end="card"
      aria-label={t("Tudo em dia")}
      class="overflow-hidden rounded-surface border border-border bg-card"
    >
      <div
        class="flex items-center gap-3.5 px-4 py-3.5 max-md:flex-col max-md:items-start"
      >
        <img
          src="/inbox/dex-relax.webp"
          alt=""
          width="132"
          height="97"
          class="-my-1.5 h-auto w-33 shrink-0 max-md:w-29"
        />
        <div class="min-w-0 flex-1">
          <b class="block text-base font-semibold tracking-[-0.01em]"
            >{t("Tudo em dia")}</b
          >
          <span class="block text-[13px] text-muted-foreground"
            >{last.total
              ? t("{x} de {y} triados em {m} min", {
                  x: last.done,
                  y: last.total,
                  m: local.last?.took ?? 1,
                })
              : ""}</span
          >
          {#if countLine(counts)}<span
              data-brief-counts
              class="block text-[13px] text-muted-foreground"
              >{countLine(counts)}</span
            >{/if}
        </div>
      </div>
      <div
        class="flex flex-col gap-2.5 border-t border-border px-4 pt-3 pb-3.5"
      >
        <p
          data-brief-next
          class="m-0 flex items-start gap-2.5 text-[13px] text-muted-foreground"
        >
          <Icon icon="sun" size={16} class="mt-0.5 shrink-0" /><span
            ><b class="font-medium text-foreground">{t("O que vem agora.")}</b>
            {nextLine}</span
          >
        </p>
        <div>
          <Button variant="outline" size="sm" onclick={backToSummary}
            >{t("Voltar ao resumo")}</Button
          >
        </div>
      </div>
    </section>
  {:else if local.end}
    <!-- Stopped midway (mock v5, note 8): the count, what is left (one line each), what was done, and "Continuar". -->
    <section
      data-brief-end="partial"
      aria-label={t("Triagem")}
      class="overflow-hidden rounded-surface border border-border bg-card"
    >
      <p class="m-0 px-3.5 pt-3 pb-2.5 text-muted-foreground">
        <b class="font-semibold text-foreground"
          >{t("{x} de {y}", { x: last.done, y: last.total })}</b
        >
        · {t("faltam {n}", { n: last.rest.length })}
      </p>
      <ul class="m-0 list-none border-t border-border p-0">
        {#each last.rest as r (r.key)}<li
            data-brief-rest={r.key}
            class="flex min-w-0 items-center gap-2 border-b border-border px-3.5 py-1.5 text-[13px]"
          >
            {@render avatar(r.book, r.room)}<span
              class="shrink-0 text-muted-foreground max-md:hidden"
              >{r.room}</span
            ><span class="min-w-0 flex-1 truncate">{r.title}</span><span
              class="shrink-0 text-xs text-muted-foreground"
              >{r.group === "needs"
                ? verb(r.verb)
                : r.group === "done"
                  ? t("parece concluída")
                  : r.who
                    ? t("espera {name}", { name: r.who.name })
                    : t("parada há {t}", { t: age(r.since) })}</span
            >
          </li>{/each}
      </ul>
      {#if countLine(counts)}<p
          data-brief-tally
          class="m-0 px-3.5 pt-2.5 text-[12.5px] text-muted-foreground"
        >
          {t("Feito: {list}", { list: countLine(counts) })}
        </p>{/if}
      <div
        class="flex items-center gap-3.5 px-3.5 py-3 max-md:flex-wrap max-md:[&>button:first-child]:w-full"
      >
        <Button data-brief-continue onclick={() => startTriage(true)}
          >{t("Continuar ({n})", { n: last.rest.length })}<kbd
            class="rounded border border-primary-foreground/30 px-1 text-[11px] leading-4 max-md:hidden"
            >T</kbd
          ></Button
        ><button
          type="button"
          class="cursor-pointer text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          onclick={backToSummary}>{t("voltar ao resumo")}</button
        >
      </div>
    </section>
  {:else}
    {#if queue.length}<div
        data-brief-cta
        class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-surface border border-border bg-card p-3"
      >
        <Button
          data-brief-triage
          size="lg"
          class="rounded-full"
          onclick={() => startTriage()}
          ><Icon icon="list" size={14} />{t("Triar agora")}<kbd
            class="rounded border border-primary-foreground/30 px-1 text-[11px] leading-4 max-md:hidden"
            >T</kbd
          ></Button
        ><span class="text-[13px] text-muted-foreground"
          >{queue.length === 1
            ? t("1 item · uns {m} min · opcional", { m: triageMinutes(1) })
            : t("{n} itens · uns {m} min · opcional", {
                n: queue.length,
                m: triageMinutes(queue.length),
              })}</span
        >
      </div>{/if}

    {#if local.receipts.length && countLine(counts)}<p
        data-brief-handled
        class="m-0 flex items-center gap-2 text-[13px] text-muted-foreground"
      >
        <Icon icon="check" size={14} class="shrink-0 text-success" />{t(
          "Feito aqui: {list}",
          { list: countLine(counts) },
        )}
      </p>{/if}

    <!-- svelte-ignore a11y_no_static_element_interactions: the keys of its rows' buttons, which are focusable. -->
    <div bind:this={boxes} class="contents" onkeydown={onRowKey}>
      {#if groups.needs.length}<section
          data-brief-needs
          aria-label={t("Precisa de você")}
          class={BOX}
        >
          <h3 class={HEAD}>
            <Icon icon="alert-circle" size={14} />{t("Precisa de você")} · {groups
              .total.needs}
          </h3>
          <ul class="m-0 flex list-none flex-col divide-y divide-border p-0">
            {#each more.needs ? groups.needs : groups.needs.slice(0, BOX_ROWS.needs) as n (n.key)}{@const late =
                n.verb === "decide" &&
                Date.now() - n.since > 864e5}{@const row = {
                group: "needs" as const,
                ...n,
              }}
              <li
                data-brief-need={n.key}
                class="group flex min-w-0 items-center hover:bg-accent/40 has-focus-visible:bg-accent/40"
              >
                <button
                  type="button"
                  data-brief-row={n.key}
                  class={ROW}
                  title={n.line
                    ? `${n.who ? `${n.who}: ` : ""}${n.line}`
                    : n.title}
                  {...pressable(row)}
                  >{@render avatar(n.book, n.room)}<span
                    class="flex min-w-0 flex-1 flex-col leading-[1.3]"
                    ><span class="truncate">{n.title}</span><span
                      class={cn(
                        "flex min-w-0 items-center gap-1 truncate text-xs",
                        late
                          ? "text-destructive-text"
                          : "text-muted-foreground",
                      )}
                      >{verb(n.verb)} · {t("há {t}", {
                        t: age(n.since),
                      })}{#if n.back}<span class="text-muted-foreground">·</span
                        ><span
                          data-brief-back={n.back}
                          class="inline-flex min-w-0 items-center gap-1 truncate rounded-full bg-link/15 px-1.5 text-[11px] leading-4 text-link"
                          ><Icon icon="reverse-left" size={11} />{wide
                            ? `${t("voltou")}: ${backText(n.back)}`
                            : t("voltou")}</span
                        >{/if}</span
                    ></span
                  ></button
                ><span class={ACTIONS}
                  ><IconButton
                    label={t("Concluir (E)")}
                    tooltipSide="top"
                    data-brief-need-conclude={n.key}
                    disabled={!canAct(n.key)}
                    class="text-success hover:text-success"
                    onclick={() => conclude(row)}
                    ><Icon icon="check" size={16} /></IconButton
                  ><IconButton
                    label={t("Adiar até amanhã 9h (S)")}
                    tooltipSide="top"
                    data-brief-need-snooze={n.key}
                    disabled={!canAct(n.key)}
                    class="text-muted-foreground"
                    onclick={() => snooze(row)}
                    ><Icon icon="clock" size={16} /></IconButton
                  ><IconButton
                    label={t("Dispensar até precisar de você (D)")}
                    tooltipSide="top"
                    data-brief-need-dismiss={n.key}
                    disabled={!canAct(n.key)}
                    class="text-muted-foreground"
                    onclick={() => dismiss(row)}
                    ><Icon icon="bell-off-01" size={16} /></IconButton
                  ></span
                >
              </li>{/each}
            {#if groups.needs.length > BOX_ROWS.needs}{@render moreRow(
                "needs",
                groups.needs.length - BOX_ROWS.needs,
              )}{/if}
            {#if sweep.length && !sweeping}<li>
                <button
                  type="button"
                  data-brief-sweep-open
                  class={MORE}
                  onclick={openSweep}
                  ><Icon icon="bell-off-01" size={14} />{sweep.length === 1
                    ? t("Dispensar 1 parada…")
                    : t("Dispensar {n} paradas…", { n: sweep.length })}</button
                >
              </li>{/if}
          </ul>
        </section>{/if}

      {#if sweeping && sweep.length}<section
          data-brief-sweep
          aria-label={t("Dispensar {n} paradas", { n: sweep.length })}
          class={BOX}
        >
          <div class="border-b border-border px-3 py-2.5">
            <b class="font-semibold"
              >{sweep.length === 1
                ? t("Dispensar 1 parada")
                : t("Dispensar {n} paradas", { n: sweep.length })}</b
            >
            <p class="m-0 text-[12.5px] text-muted-foreground">
              {t(
                "Saem do Inbox só para você e voltam quando alguém precisar de você. Desmarque o que quer manter.",
              )}
            </p>
          </div>
          <ul class="m-0 flex list-none flex-col divide-y divide-border p-0">
            {#each sweep as s (s.key)}<li>
                <label
                  data-brief-sweep-row={s.key}
                  class="flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-accent/40"
                  ><Checkbox
                    checked={picked.includes(s.key)}
                    onCheckedChange={(on) =>
                      (picked = on
                        ? [...picked, s.key]
                        : picked.filter((k) => k !== s.key))}
                  />{@render avatar(s.book, s.room)}<span
                    class="min-w-0 flex-1 truncate">{s.title}</span
                  ><span
                    class="shrink-0 text-xs text-muted-foreground max-md:hidden"
                    >{verb(s.verb)} · {whyText(s.why)}</span
                  ></label
                >
              </li>{/each}
          </ul>
          <div
            class="flex items-center justify-end gap-2 border-t border-border px-3 py-2.5"
          >
            <Button
              variant="outline"
              size="sm"
              data-brief-sweep-cancel
              onclick={() => (sweeping = false)}>{t("Cancelar")}</Button
            ><Button
              size="sm"
              data-brief-sweep-confirm
              disabled={!pickedSweep.length}
              onclick={confirmSweep}
              >{t("Dispensar {n}", { n: pickedSweep.length })}</Button
            >
          </div>
        </section>{/if}

      {#if groups.done.length}<section
          data-brief-done
          aria-label={t("Parecem concluídas")}
          class={BOX}
        >
          <div
            class="flex min-h-9 items-center gap-2 border-b border-border py-1.5 pr-2 pl-3 text-[13px]"
          >
            <Icon icon="check" size={14} class="text-muted-foreground" /><span
              class="min-w-0 flex-1 truncate"
              >{t("Parecem concluídas")} · {groups.total.done}</span
            ><Button
              variant="outline"
              size="xs"
              data-brief-conclude
              disabled={!doneForBatch.length}
              onclick={concludeAll}>{t("Concluir todas")}</Button
            >
          </div>
          <ul class="m-0 flex list-none flex-col divide-y divide-border p-0">
            {#each more.done ? groups.done : groups.done.slice(0, BOX_ROWS.done) as d (d.key)}{@const row =
                { group: "done" as const, ...d }}
              <li
                data-brief-done-row={d.key}
                class="group flex min-w-0 items-center hover:bg-accent/40 has-focus-visible:bg-accent/40"
              >
                <button
                  type="button"
                  data-brief-row={d.key}
                  class={ROW}
                  {...pressable(row)}
                  >{@render avatar(d.book, d.room)}<span
                    class="flex min-w-0 flex-1 flex-col leading-[1.3]"
                    ><span class="truncate">{d.title}</span><span
                      class="truncate text-xs text-muted-foreground"
                      >{proofText(d)}</span
                    ></span
                  ></button
                ><span class={ACTIONS}
                  ><IconButton
                    label={t("Concluir (E)")}
                    tooltipSide="top"
                    data-brief-done-conclude={d.key}
                    disabled={!canAct(d.key)}
                    class="text-success hover:text-success"
                    onclick={() => conclude(row)}
                    ><Icon icon="check" size={16} /></IconButton
                  ><IconButton
                    label={t("Não fechar (M)")}
                    tooltipSide="top"
                    data-brief-done-keep={d.key}
                    disabled={!canAct(d.key)}
                    class="text-muted-foreground"
                    onclick={() => keep(row)}
                    ><Icon icon="x" size={16} /></IconButton
                  ></span
                >
              </li>{/each}
            {#if groups.done.length > BOX_ROWS.done}{@render moreRow(
                "done",
                groups.done.length - BOX_ROWS.done,
              )}{/if}
          </ul>
        </section>{/if}

      {#if groups.stuck.length}<section
          data-brief-stuck-box
          aria-label={t("Paradas")}
          class={BOX}
        >
          <h3 class={HEAD}>
            <Icon icon="clock" size={14} />{t("Paradas")} · {groups.total.stuck}
          </h3>
          <ul class="m-0 flex list-none flex-col divide-y divide-border p-0">
            {#each more.stuck ? groups.stuck : groups.stuck.slice(0, BOX_ROWS.stuck) as s (s.key)}<li
                data-brief-stuck={s.key}
              >
                <div class="flex min-w-0 items-center hover:bg-accent/40">
                  <button
                    type="button"
                    class={ROW}
                    onclick={() => open({ group: "stuck", ...s })}
                    >{@render avatar(s.book, s.room)}<span
                      class="flex min-w-0 flex-1 flex-col leading-[1.3]"
                      ><span class="truncate">{s.title}</span><span
                        class="truncate text-xs text-muted-foreground"
                        >{s.who
                          ? `${t("espera {name}", { name: s.who.name })} · `
                          : ""}{t("há {t}", { t: age(s.since) })}</span
                      ></span
                    ></button
                  >{#if s.who && asking !== s.key}<span class="shrink-0 pr-3"
                      ><Button
                        variant="outline"
                        size="xs"
                        data-brief-remind={s.key}
                        disabled={!canAct(s.key)}
                        onclick={() => {
                          error = null;
                          asking = s.key;
                        }}>{t("Lembrar")}</Button
                      ></span
                    >{/if}
                </div>
                {#if asking === s.key}<div
                    data-brief-remind-confirm
                    class="flex flex-wrap items-center gap-2 border-t border-border bg-muted/40 px-3 py-2"
                  >
                    <span class="min-w-0 flex-1 text-muted-foreground"
                      >{t("Enviar na thread:")}
                      <span class="text-foreground"
                        >{remindText({ group: "stuck", ...s })}</span
                      ></span
                    ><Button
                      data-brief-remind-cancel
                      variant="ghost"
                      size="sm"
                      disabled={sending}
                      onclick={() => (asking = null)}>{t("Cancelar")}</Button
                    ><Button
                      size="sm"
                      disabled={sending || !canAct(s.key)}
                      data-brief-remind-send
                      onclick={() => void remind({ group: "stuck", ...s })}
                      >{t("Enviar")}</Button
                    >
                  </div>{/if}
              </li>{/each}
            {#if groups.stuck.length > BOX_ROWS.stuck}{@render moreRow(
                "stuck",
                groups.stuck.length - BOX_ROWS.stuck,
              )}{/if}
          </ul>
        </section>{/if}
    </div>
  {/if}

  {#if error}<p role="alert" class="m-0 text-sm text-destructive-text">
      {error}
    </p>{/if}
</div>

{#if !wide}<Drawer bind:open={sheetOpen}>
    <DrawerContent
      side="bottom"
      closeLabel={t("Cancelar")}
      onOpenAutoFocus={(event) => event.preventDefault()}
      data-brief-sheet
      class="gap-1 px-2 pb-2 font-sans"
    >
      {#if held}{@const row = held}
        <div
          class="flex items-center gap-2.5 border-b border-border px-2.5 pt-2 pb-2.5"
        >
          <RoomAvatar
            title={row.room}
            icon={port.icon?.(row.book) ?? null}
            {lang}
            size="xs"
            surface="background"
          /><span class="min-w-0 flex-1"
            ><SheetTitle class="m-0 truncate text-base font-semibold"
              >{row.title}</SheetTitle
            ><span class="block truncate text-[13px] text-muted-foreground"
              >{row.room} · {row.group === "needs"
                ? verb(row.verb)
                : t("parece concluída")}</span
            ></span
          >
        </div>
        <Button
          variant="menu"
          size="xl"
          data-brief-sheet-open
          onclick={() => fromSheet(open)}
          ><Icon icon="link-external-01" size={18} />{t(
            "Abrir a thread",
          )}</Button
        ><Button
          variant="menu"
          size="xl"
          data-brief-sheet-conclude
          onclick={() => fromSheet(conclude)}
          ><Icon icon="check" size={18} />{t("Concluir")}</Button
        >{#if row.group === "done"}<Button
            variant="menu"
            size="xl"
            data-brief-sheet-keep
            onclick={() => fromSheet(keep)}
            ><Icon icon="x" size={18} />{t("Não fechar")}</Button
          >{:else}<Button
            variant="menu"
            size="xl"
            data-brief-sheet-snooze
            onclick={() => fromSheet(snooze)}
            ><Icon icon="clock" size={18} />{t("Adiar até amanhã 9h")}</Button
          ><Button
            variant="menu"
            size="xl"
            data-brief-sheet-dismiss
            onclick={() => fromSheet(dismiss)}
            ><Icon icon="bell-off-01" size={18} />{t(
              "Dispensar até precisar de você",
            )}</Button
          >{/if}<Button
          variant="menu"
          size="xl"
          class="justify-center text-muted-foreground"
          onclick={() => (sheetOpen = false)}>{t("Cancelar")}</Button
        >{/if}
    </DrawerContent>
  </Drawer>{/if}

{#if local.triage && focusItems.length}<TriageFocus
    items={focusItems}
    at={focusAt}
    actions={focusActions}
    {t}
    {lang}
    icon={(book) => port.icon?.(book) ?? null}
    {age}
    {verb}
    proof={proofText}
    back={backText}
    {remindText}
    {peeks}
    {threads}
    {rooms}
    {vb}
    error={focusErrors[focusItems[focusAt]?.key ?? ""] ?? null}
    saving={saving.includes(focusItems[focusAt]?.key ?? "")}
  />{/if}
