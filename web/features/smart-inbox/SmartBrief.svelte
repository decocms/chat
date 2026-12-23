<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import type { Message } from "../../../shared/room";
  import type { BriefDone, InboxBrief } from "../../../shared/inboxBrief";
  import type { ChatBridge } from "../../app/chatTypes";
  import type {
    TriagePeekItem,
    TriageThreadResult,
  } from "../../../shared/schemas";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/utils";
  import { KBD_CLASS } from "../app-navigation/shortcut";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { snackbar } from "../snackbar/store";
  import TriageFocus, {
    type FocusActions,
    type FocusItem,
  } from "./TriageFocus.svelte";
  import {
    briefGroups,
    briefKey,
    briefLocal,
    briefRow,
    claimKeys,
    ownsKeys,
    receiptCounts,
    remindTag,
    saveBriefLocal,
    nextOpen,
    stepRow,
    tomorrowAt9,
    triageMinutes,
    triageRows,
    type BriefLocal,
    type BriefRow,
    type InboxBriefPort,
    type Receipt,
  } from "./brief";
  /**
   * chat's summary of the day in the smart Inbox (shared/inboxBrief.ts; approved mocks fluxo-1 to fluxo-3): the greeting
   * with the counts, "Precisa de você" (one row each, what to do and since when), "Parecem concluídas" (one row each,
   * handled one by one: a click opens the thread, ✓ concludes it, x keeps it open, and "Concluir todas (N)"; mock
   * chat-inbox-v3, item 2), the stuck threads (with "Lembrar <pessoa>"), and "Triar agora" (T): one row at a time in
   * this chat (E concluir, S adiar, R responder, J próxima, Esc sair; on a "parece concluída": E concluir, M manter
   * aberta, Enter abrir), each one done folding into a one-line receipt, then "Tudo em dia". What removes rows waits
   * 5 s with "Desfazer" before it goes to the server (docs/design.md, Feedback). No agent needed.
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
    port: InboxBriefPort & { icon?: (book: string) => string | null };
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
  const groups = $derived(briefGroups(brief, local.gone));
  const queue = $derived(triageRows(brief, local.gone));
  /** "Precisa de você" shows five rows; the others open with "+N". */
  const SHOWN = 5;
  let allNeeds = $state(false),
    asking = $state<string | null>(null),
    sending = $state(false),
    error = $state<string | null>(null);
  const UNDO_MS = 5000;
  type Pending = {
    label: string;
    keys: string[];
    receipts: Receipt[];
    run: () => Promise<boolean>;
    timer: ReturnType<typeof setTimeout>;
    /** A "parece concluída" row handled in its list: its receipt ("Concluída · Desfazer") takes the row's place. */
    inline?: boolean;
  };
  let pending = $state<Pending | null>(null);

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
  /** The "Parecem concluídas" list: its rows, and in place of the one just handled here, its receipt. */
  const doneList = $derived(
    brief.done.flatMap(
      (d): { row: BriefDone; did: "done" | "kept" | null }[] => {
        if (!local.gone.includes(d.key)) return [{ row: d, did: null }];
        if (pending?.inline && pending.keys[0] === d.key)
          return [
            {
              row: d,
              did:
                pending.receipts[0]?.did === "kept"
                  ? ("kept" as const)
                  : ("done" as const),
            },
          ];
        return [];
      },
    ),
  );

  /** The box's count keeps the row just handled here while its receipt shows (mock chat-inbox-v3: "3 parecem
   *  concluídas" over "Concluída · Desfazer"). */
  const doneCount = $derived(
    groups.total.done + doneList.filter((item) => item.did).length,
  );

  // ---- actions that remove rows: 5 s of "Desfazer", then the server ----
  function later(
    label: string,
    keys: string[],
    receipts: Receipt[],
    run: () => Promise<boolean>,
    inline = false,
  ) {
    flush();
    error = null;
    local.gone = [...local.gone, ...keys];
    local.receipts = [...local.receipts, ...receipts];
    const timer = setTimeout(() => void commit(), UNDO_MS);
    pending = { label, keys, receipts, run, timer, inline };
  }
  async function commit(p = pending) {
    if (!p) return;
    clearTimeout(p.timer);
    if (pending === p) pending = null;
    const ok = await p.run().catch(() => false);
    if (!ok) {
      putBack(p);
      const did = p.receipts[0]?.did;
      error =
        did === "kept"
          ? t("Não deu para manter aberta.")
          : did === "snoozed"
            ? t("Não deu para adiar.")
            : t("Não deu para concluir.");
    }
  }
  function putBack(p: Pending) {
    local.gone = local.gone.filter((k) => !p.keys.includes(k));
    local.receipts = local.receipts.filter((r) => !p.receipts.includes(r));
  }
  function undo() {
    const p = pending;
    if (!p) return;
    clearTimeout(p.timer);
    pending = null;
    putBack(p);
  }
  /** A newer action, or leaving the view, sends the waiting one now. */
  function flush() {
    if (pending) void commit(pending);
  }
  onDestroy(() => {
    if (pending) {
      const p = pending;
      clearTimeout(p.timer);
      void p.run().catch(() => false);
    }
  });

  const rowOf = (key: string) => briefRow(brief, key);
  function concludeAll() {
    flush();
    const rows = groups.done;
    if (!rows.length) return;
    later(
      t("{n} concluídas", { n: rows.length }),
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
    );
  }
  function conclude(row: BriefRow, inline = false) {
    later(
      t("Concluída"),
      [row.key],
      [{ key: row.key, title: row.title, did: "done" }],
      () =>
        port.done([
          {
            book: row.book,
            thread: row.thread,
            refs: row.group === "needs" ? row.refs : [],
          },
        ]),
      inline,
    );
  }
  /** "Não fechar" / "Manter aberta": this thread is not offered as done again until a newer line. */
  function keep(row: BriefRow, inline = false) {
    later(
      t("Mantida aberta"),
      [row.key],
      [{ key: row.key, title: row.title, did: "kept" }],
      () => port.keep(row),
      inline,
    );
  }
  // ---- the "Parecem concluídas" list: rows you can focus; E concludes, M keeps open, Enter opens, J and K move ----
  let doneListEl = $state<HTMLElement | null>(null);
  const doneRows = () => [
    ...(doneListEl?.querySelectorAll<HTMLElement>("[data-brief-done-open]") ??
      []),
  ];
  async function focusDone(at: number) {
    await tick();
    const rows = doneRows();
    rows[Math.min(at, rows.length - 1)]?.focus();
  }
  function onDoneKey(event: KeyboardEvent) {
    if (event.defaultPrevented) return;
    const key = briefKey(event);
    if (key !== "j" && key !== "k" && key !== "e" && key !== "m") return;
    const rows = doneRows();
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (key === "j" || key === "k") {
      event.preventDefault();
      event.stopPropagation();
      rows[stepRow(at, rows.length, key)]?.focus();
      return;
    }
    const k = rows[at]?.dataset.briefDoneOpen;
    const row = k ? groups.done.find((d) => d.key === k) : undefined;
    if (!row) return;
    event.preventDefault();
    event.stopPropagation();
    if (key === "e") conclude({ group: "done", ...row }, true);
    else keep({ group: "done", ...row }, true);
    void focusDone(at);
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
    if (row.group !== "stuck" || !row.who || sending) return;
    sending = true;
    error = null;
    const ok = await port.remind(row, remindText(row)).catch(() => false);
    sending = false;
    asking = null;
    if (!ok) {
      error = t("Não deu para enviar.");
      return;
    }
    local.gone = [...local.gone, row.key];
    local.receipts = [
      ...local.receipts,
      { key: row.key, title: row.title, did: "reminded", who: row.who.name },
    ];
  }

  // ---- the triage: a focus mode over the frame (TriageFocus); what you settle there goes to the server after the
  // exit's "Desfazer" ----
  type Held = {
    keys: string[];
    receipts: Receipt[];
    run: () => Promise<boolean>;
  };
  let held: Held[] = [];
  let focusError = $state<string | null>(null);
  const HOLD_MS = 8000;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  /** Sends what the triage settled (after the snackbar, or a new triage, or leaving the view). */
  function commitHeld() {
    clearTimeout(holdTimer);
    const all = held;
    held = [];
    for (const h of all)
      void h
        .run()
        .catch(() => false)
        .then((ok) => {
          if (ok) return;
          local.gone = local.gone.filter((k) => !h.keys.includes(k));
          local.receipts = local.receipts.filter(
            (r) => !h.receipts.includes(r),
          );
          error = t("Não deu para salvar a triagem.");
        });
  }
  onDestroy(commitHeld);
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
  function startTriage() {
    if (!queue.length) return;
    flush();
    commitHeld();
    snackbar.dismiss({ id: snackId });
    error = null;
    focusError = null;
    local.end = false;
    local.triage = { keys: queue.map((r) => r.key), at: 0 };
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
  $effect(() => {
    if (!local.triage) return;
    void loadThread(focusItems[focusAt]?.row);
    void loadThread(focusItems[focusAt + 1]?.row);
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
  const untilText = (until: number) => {
    const day = new Date(until),
      tomorrow = new Date(tomorrowAt9());
    return day.toDateString() === tomorrow.toDateString()
      ? t("amanhã")
      : day.toLocaleDateString(lang === "en" ? "en-US" : "pt-BR", {
          weekday: "short",
          day: "numeric",
        });
  };
  const focusActions: FocusActions = {
    settle(kind, until) {
      const item = focusItems[focusAt];
      if (!item || item.did) return;
      const row = item.row;
      const receipt: Receipt = {
        key: row.key,
        title: row.title,
        did: kind,
        ...(until ? { until } : {}),
      };
      local.gone = [...local.gone, row.key];
      local.receipts = [...local.receipts, receipt];
      held.push({
        keys: [row.key],
        receipts: [receipt],
        run:
          kind === "done"
            ? () =>
                port.done([
                  {
                    book: row.book,
                    thread: row.thread,
                    refs: row.group === "needs" ? row.refs : [],
                  },
                ])
            : kind === "kept"
              ? () => port.keep(row)
              : () => port.snooze(row, until ?? tomorrowAt9()),
      });
      focusError = null;
      advance();
    },
    async reply(text) {
      const item = focusItems[focusAt];
      if (!item || item.did) return false;
      const row = item.row;
      focusError = null;
      const ok = await port.remind(row, text).catch(() => false);
      if (!ok) {
        focusError = t("Não deu para enviar.");
        return false;
      }
      local.gone = [...local.gone, row.key];
      local.receipts = [
        ...local.receipts,
        { key: row.key, title: row.title, did: "replied" },
      ];
      advance();
      return true;
    },
    go(index) {
      const tr = local.triage;
      if (tr) local.triage = { ...tr, at: index };
    },
    exit: () => exitTriage(),
    open() {
      const item = focusItems[focusAt];
      exitTriage();
      if (item) open(item.row);
    },
  };
  let snackId: number | undefined;
  /** Back to the chat: the summary, in place, shows the receipts and the end line; the snackbar says what was done,
   *  with "Desfazer" for what is not sent yet (a reply is sent at once). */
  function exitTriage() {
    const tr = local.triage;
    if (!tr) return;
    local.triage = null;
    focusError = null;
    const mine = local.receipts.filter((r) => tr.keys.includes(r.key));
    if (!mine.length) return;
    local.end = true;
    const c = receiptCounts(mine);
    const parts = [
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
      c.kept === 1
        ? t("1 mantida aberta")
        : c.kept
          ? t("{n} mantidas abertas", { n: c.kept })
          : "",
    ].filter(Boolean);
    const text = t("Triagem: {did}", { did: parts.join(", ") });
    clearTimeout(holdTimer);
    if (held.length) {
      holdTimer = setTimeout(commitHeld, HOLD_MS);
      snackId = snackbar.notice(text, HOLD_MS, {
        label: "Desfazer",
        run: undoTriage,
      });
    } else snackId = snackbar.notice(text, HOLD_MS);
  }
  /** "Desfazer" on the snackbar: what the triage settled comes back (a reply already went). */
  function undoTriage() {
    clearTimeout(holdTimer);
    const all = held;
    held = [];
    const keys = all.flatMap((h) => h.keys),
      receipts = all.flatMap((h) => h.receipts);
    local.gone = local.gone.filter((k) => !keys.includes(k));
    local.receipts = local.receipts.filter((r) => !receipts.includes(r));
    if (!local.receipts.length) local.end = false;
    snackbar.dismiss({ id: snackId });
  }
  const counts = $derived(receiptCounts(local.receipts));
  /** The end's receipt: what was done, what is left, and when the next summary comes. */
  const endLine = $derived(
    [
      [
        counts.done === 1
          ? t("1 concluída")
          : counts.done
            ? t("{n} concluídas", { n: counts.done })
            : "",
        counts.snoozed === 1
          ? t("1 adiada")
          : counts.snoozed
            ? t("{n} adiadas", { n: counts.snoozed })
            : "",
        counts.replied === 1
          ? t("1 respondida")
          : counts.replied
            ? t("{n} respondidas", { n: counts.replied })
            : "",
        queue.length === 1
          ? t("1 para depois")
          : queue.length
            ? t("{n} para depois", { n: queue.length })
            : "",
      ]
        .filter(Boolean)
        .join(", "),
      t("próximo resumo amanhã"),
    ]
      .filter(Boolean)
      .join(" · "),
  );

  onMount(() => claimKeys(message.id));
  /** T (or "Triar agora") opens the triage; inside it, TriageFocus has the keys. */
  function onkey(event: KeyboardEvent) {
    if (!ownsKeys(message.id) || event.defaultPrevented || local.triage) return;
    if (briefKey(event) !== "t" || !queue.length) return;
    event.preventDefault();
    startTriage();
  }
  const did = (r: Receipt) =>
    r.did === "done"
      ? r.n
        ? t("em lote")
        : t("concluída")
      : r.did === "snoozed"
        ? r.until
          ? t("adiada até {d}", { d: untilText(r.until) })
          : t("adiada até amanhã")
        : r.did === "replied"
          ? t("respondendo")
          : r.did === "reminded"
            ? t("lembrei {name}", { name: r.who ?? "" })
            : r.did === "kept"
              ? t("mantida aberta")
              : "";
  const ROW =
    "flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-foreground hover:bg-accent/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";
  const BOX =
    "overflow-hidden rounded-surface border border-border bg-card text-sm";
</script>

<!-- T opens the triage; while it is open, TriageFocus takes the keys (capture, before the sidebar's lists see them). -->
<svelte:window onkeydowncapture={onkey} />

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

  {#if local.end}
    {#if local.receipts.length}<ul
        data-brief-receipts
        class="m-0 flex list-none flex-col gap-1 p-0 text-sm"
      >
        {#each local.receipts.filter((x) => x.did !== "replied") as r (r.key)}<li
            class="flex min-w-0 items-center gap-2"
          >
            <Icon
              icon={r.did === "snoozed"
                ? "clock"
                : r.did === "replied"
                  ? "corner-down-right"
                  : r.did === "kept"
                    ? "x"
                    : "check"}
              size={14}
              class={r.did === "done"
                ? "text-success"
                : "text-muted-foreground"}
            /><span class="truncate font-medium">{r.title}</span><span
              class="shrink-0 text-muted-foreground">{did(r)}</span
            >
          </li>{/each}
      </ul>{/if}
    <!-- The end: one quiet line in the chat's flow, as a receipt (Pamela: no big card). -->
    <p
      data-brief-end
      class="m-0 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground"
    >
      <Icon icon="check" size={14} class="shrink-0 text-success" /><span
        class="font-medium text-foreground"
        >{queue.length ? t("Fim da triagem") : t("Tudo em dia")}</span
      ><span>· {endLine}</span><button
        type="button"
        class="cursor-pointer underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        onclick={() => (local.end = false)}>{t("voltar ao resumo")}</button
      >
    </p>
  {:else}
    {#if groups.needs.length}<section
        data-brief-needs
        aria-label={t("Precisa de você")}
        class={BOX}
      >
        <h3
          class="m-0 flex items-center gap-1.5 border-b border-border px-3 py-2 text-xs font-normal text-muted-foreground"
        >
          <Icon icon="alert-circle" size={14} />{t("Precisa de você")}
        </h3>
        <ul class="m-0 flex list-none flex-col divide-y divide-border p-0">
          {#each allNeeds ? groups.needs : groups.needs.slice(0, SHOWN) as n (n.key)}{@const late =
              n.verb === "decide" && Date.now() - n.since > 864e5}
            <li data-brief-need={n.key}>
              <button
                type="button"
                class={ROW}
                title={n.line
                  ? `${n.who ? `${n.who}: ` : ""}${n.line}`
                  : n.title}
                onclick={() => open({ group: "needs", ...n })}
                ><RoomAvatar
                  title={n.room}
                  icon={port.icon?.(n.book) ?? null}
                  {lang}
                  size="2xs"
                  surface="background"
                /><span class="min-w-0 flex-1 truncate">{n.title}</span><span
                  class={cn(
                    "shrink-0 text-xs",
                    late ? "text-destructive-text" : "text-muted-foreground",
                  )}>{verb(n.verb)} · {t("há {t}", { t: age(n.since) })}</span
                ></button
              >
            </li>{/each}
          {#if groups.needs.length > SHOWN}<li>
              <button
                type="button"
                class={cn(ROW, "text-xs text-muted-foreground")}
                onclick={() => (allNeeds = !allNeeds)}
                ><Icon
                  icon={allNeeds ? "chevron-up" : "chevron-down"}
                  size={14}
                />{allNeeds
                  ? t("Mostrar menos")
                  : t("+{n} mais", { n: groups.needs.length - SHOWN })}</button
              >
            </li>{/if}
        </ul>
      </section>{/if}

    {#if doneList.length}<section
        data-brief-done
        aria-label={t("Parecem concluídas")}
        class={BOX}
      >
        <div
          class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-3 py-2.5"
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-control bg-success/10 text-success"
            ><Icon icon="check" size={16} /></span
          ><span class="min-w-0 flex-1 basis-48"
            ><span class="block font-medium"
              >{doneCount === 1
                ? t("{n} parece concluída", { n: 1 })
                : doneCount
                  ? t("{n} parecem concluídas", { n: doneCount })
                  : t("Parecem concluídas")}</span
            ><span class="block truncate text-xs text-muted-foreground"
              >{t("Clique numa para abrir a thread")}</span
            ></span
          >{#if groups.done.length}<Button
              variant="outline"
              size="sm"
              data-brief-conclude
              onclick={concludeAll}
              >{t("Concluir todas ({n})", { n: groups.done.length })}</Button
            >{/if}
        </div>
        <!-- Each row: a click (or Enter) opens the thread; ✓ concludes it and x keeps it open, on hover or focus on a
             computer, always on a phone. E, M and J/K work on the focused row. -->
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions: the keys of its rows' buttons, which are focusable. -->
        <ul
          bind:this={doneListEl}
          data-brief-done-list
          class="m-0 flex max-h-80 list-none flex-col divide-y divide-border overflow-y-auto p-0"
          onkeydown={onDoneKey}
        >
          {#each doneList as item (item.row.key)}{@const d = item.row}
            {#if item.did}<li
                data-brief-done-receipt={d.key}
                class="flex min-h-10 min-w-0 items-center gap-2 bg-success/5 px-3 py-1.5"
              >
                <Icon
                  icon={item.did === "kept" ? "x" : "check"}
                  size={14}
                  class={item.did === "kept"
                    ? "shrink-0 text-muted-foreground"
                    : "shrink-0 text-success"}
                /><span class="min-w-0 truncate font-medium">{d.title}</span
                ><span class="min-w-0 flex-1 truncate text-muted-foreground"
                  >{item.did === "kept"
                    ? t("Mantida aberta")
                    : t("Concluída")}</span
                ><Button
                  variant="ghost"
                  size="xs"
                  data-brief-undo-button
                  onclick={undo}
                  ><Icon icon="reverse-left" size={12} />{t("Desfazer")}</Button
                >
              </li>{:else}<li
                data-brief-done-row={d.key}
                class="group relative flex min-w-0 items-center hover:bg-accent/40 has-focus-visible:bg-accent/40"
              >
                <button
                  type="button"
                  data-brief-done-open={d.key}
                  class="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-2 pl-3 text-left text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  onclick={() => open({ group: "done", ...d })}
                  ><RoomAvatar
                    title={d.room}
                    icon={port.icon?.(d.book) ?? null}
                    {lang}
                    size="2xs"
                    surface="background"
                  /><span class="flex min-w-0 flex-1 flex-col"
                    ><span class="truncate">{d.title}</span><span
                      class="truncate text-xs text-muted-foreground"
                      >{proofText(d)} · {d.room}</span
                    ></span
                  ></button
                ><span
                  class="flex shrink-0 items-center gap-0.5 pr-2 pl-1 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
                  ><IconButton
                    label={t("Concluir")}
                    tooltipSide="left"
                    data-brief-done-conclude={d.key}
                    class="text-success hover:text-success"
                    onclick={() => {
                      conclude({ group: "done", ...d }, true);
                    }}><Icon icon="check" size={16} /></IconButton
                  ><IconButton
                    label={t("Não fechar")}
                    tooltipSide="left"
                    data-brief-done-keep={d.key}
                    class="text-muted-foreground"
                    onclick={() => {
                      keep({ group: "done", ...d }, true);
                    }}><Icon icon="x" size={16} /></IconButton
                  ></span
                >
              </li>{/if}{/each}
        </ul>
      </section>
      <p
        data-brief-done-keys
        class="m-0 -mt-1 hidden flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-muted-foreground md:flex"
      >
        <span><kbd class={KBD_CLASS}>E</kbd> {t("concluir")}</span><span
          ><kbd class={KBD_CLASS}>M</kbd> {t("manter aberta")}</span
        ><span><kbd class={KBD_CLASS}>enter</kbd> {t("abrir")}</span><span
          ><kbd class={KBD_CLASS}>J</kbd> <kbd class={KBD_CLASS}>K</kbd>
          {t("andar")}</span
        >
      </p>{/if}

    {#each groups.stuck as s (s.key)}<section
        data-brief-stuck={s.key}
        aria-label={s.title}
        class={BOX}
      >
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-control bg-warning/10 text-warning"
            ><Icon icon="clock" size={16} /></span
          ><button
            type="button"
            class="min-w-0 flex-1 basis-48 cursor-pointer text-left"
            onclick={() => open({ group: "stuck", ...s })}
            ><span class="block truncate font-medium"
              >{s.title} · {t("parada há {t}", { t: age(s.since) })}</span
            ><span class="block truncate text-xs text-muted-foreground"
              >{s.who ? t("espera {name}", { name: s.who.name }) : ""}{s.line
                ? ` · ${t("você")}: ${s.line}`
                : ""}</span
            ></button
          >{#if s.who && asking !== s.key}<Button
              variant="outline"
              size="sm"
              data-brief-remind={s.key}
              onclick={() => {
                error = null;
                asking = s.key;
              }}>{t("Lembrar {name}", { name: s.who.name })}</Button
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
              disabled={sending}
              data-brief-remind-send
              onclick={() => void remind({ group: "stuck", ...s })}
              >{t("Enviar")}</Button
            >
          </div>{/if}
      </section>{/each}

    {#if queue.length}<div class="flex items-center gap-3 pt-0.5">
        <Button
          data-brief-triage
          size="sm"
          class="rounded-full"
          onclick={startTriage}
          ><Icon icon="list" size={14} />{t("Triar agora")}<kbd
            class="rounded border border-primary-foreground/30 px-1 text-[11px] leading-4"
            >T</kbd
          ></Button
        ><span class="text-xs text-muted-foreground"
          >{queue.length === 1
            ? t("1 item · uns {m} min", { m: triageMinutes(1) })
            : t("{n} itens · uns {m} min", {
                n: queue.length,
                m: triageMinutes(queue.length),
              })}</span
        >
      </div>{/if}
  {/if}

  {#if pending && !pending.inline}<p
      data-brief-undo
      role="status"
      class="m-0 flex items-center gap-2 text-sm text-muted-foreground"
    >
      <Icon icon="check" size={14} class="text-success" />{pending.label}<Button
        variant="ghost"
        size="xs"
        data-brief-undo-button
        onclick={undo}
        ><Icon icon="reverse-left" size={12} />{t("Desfazer")}</Button
      >
    </p>{/if}
  {#if error}<p role="alert" class="m-0 text-sm text-destructive-text">
      {error}
    </p>{/if}
</div>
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
    {remindText}
    {peeks}
    {threads}
    {vb}
    error={focusError}
  />{/if}
