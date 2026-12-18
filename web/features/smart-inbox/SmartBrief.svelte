<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import type { Message } from "../../../shared/room";
  import type { BriefDone, InboxBrief } from "../../../shared/inboxBrief";
  import type { ChatBridge } from "../../app/chatTypes";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Progress from "../../lib/studio/Progress.svelte";
  import { cn } from "../../lib/studio/utils";
  import { KBD_CLASS } from "../app-navigation/shortcut";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import {
    briefGroups,
    briefKey,
    briefLocal,
    briefRow,
    claimKeys,
    hidesDone,
    ownsKeys,
    receiptCounts,
    remindTag,
    saveBriefLocal,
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
    officialInboxChat = false,
    port,
    vb,
  }: {
    brief: InboxBrief;
    message: Message;
    roomId: string;
    officialInboxChat?: boolean;
    port: InboxBriefPort & { icon?: (book: string) => string | null };
    vb: ChatBridge;
  } = $props();
  const t = (pt: string, vars?: Record<string, string | number>) =>
    vb.t(pt, vars);
  const lang = $derived(vb.locale?.startsWith("en") ? "en" : "pt");
  const id = $derived(
    `${roomId}:${message.id}${officialInboxChat ? ":official" : ""}`,
  );
  // Its message is its key (InteractiveBody's {#key}): the state it starts from is read once.
  let local = $state<BriefLocal>(
    structuredClone(briefLocal(untrack(() => id))),
  );
  $effect(() => saveBriefLocal(id, $state.snapshot(local)));
  const groups = $derived(briefGroups(brief, local.gone, local.kept));
  const queue = $derived(
    triageRows(brief, local.gone, officialInboxChat, local.kept),
  );
  /** "Precisa de você" shows five rows; the others open with "+N". */
  const SHOWN = 5;
  let allNeeds = $state(false),
    proofs = $state(false),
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
    kept?: Pick<BriefDone, "key" | "since">;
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
          : t("responder");
  const proofCounts = $derived({
    delivered: groups.done.filter((d) => d.proof === "delivered").length,
    tasks: groups.done.filter((d) => d.proof === "tasks").length,
    said: groups.done.filter((d) => d.proof === "said").length,
  });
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
        if (!local.gone.includes(d.key) && !hidesDone(d, local.kept))
          return [{ row: d, did: null }];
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
    kept?: Pick<BriefDone, "key" | "since">,
  ) {
    flush();
    error = null;
    if (kept) local.kept[kept.key] = kept.since;
    else local.gone = [...local.gone, ...keys];
    local.receipts = [...local.receipts, ...receipts];
    const timer = setTimeout(() => void commit(), UNDO_MS);
    pending = { label, keys, receipts, run, timer, inline, kept };
  }
  async function commit(p = pending) {
    if (!p) return;
    clearTimeout(p.timer);
    if (pending === p) pending = null;
    const ok = await p.run().catch(() => false);
    if (!ok) {
      putBack(p);
      error = t("Não deu certo. Tente de novo.");
    }
  }
  function putBack(p: Pending) {
    if (p.kept) {
      if (local.kept[p.kept.key] === p.kept.since)
        delete local.kept[p.kept.key];
    } else {
      local.gone = local.gone.filter((k) => !p.keys.includes(k));
    }
    local.receipts = local.receipts.filter((r) => !p.receipts.includes(r));
  }
  function undo() {
    const p = pending;
    if (!p) return;
    clearTimeout(p.timer);
    pending = null;
    putBack(p);
    // In the triage, the row comes back as the current one.
    if (local.triage && p.keys.length === 1) {
      const at = local.triage.keys.indexOf(p.keys[0]!);
      if (at >= 0) local.triage = { ...local.triage, at };
    }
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
    if (officialInboxChat) flush();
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
  function keep(row: BriefDone, inline = false) {
    later(
      t("Mantida aberta"),
      [row.key],
      [{ key: row.key, title: row.title, did: "kept" }],
      () => port.keep(row),
      inline,
      { key: row.key, since: row.since },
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
    else keep(row, true);
    void focusDone(at);
  }
  function snooze(row: BriefRow) {
    later(
      t("Adiada até amanhã"),
      [row.key],
      [{ key: row.key, title: row.title, did: "snoozed" }],
      () => port.snooze(row, tomorrowAt9()),
    );
  }
  function open(row: BriefRow) {
    port.open({
      book: row.book,
      thread: row.thread,
      ...(row.group === "needs" && row.msg ? { msg: row.msg } : {}),
    });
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
      error = t("Não deu certo. Tente de novo.");
      return;
    }
    local.gone = [...local.gone, row.key];
    local.receipts = [
      ...local.receipts,
      { key: row.key, title: row.title, did: "reminded", who: row.who.name },
    ];
    if (local.triage) {
      const at = local.triage.keys.indexOf(row.key);
      if (at >= 0) next(at);
    }
  }

  // ---- the triage ----
  let cardEl = $state<HTMLElement | null>(null);
  const current = $derived.by(() => {
    const tr = local.triage;
    if (!tr) return null;
    for (let i = tr.at; i < tr.keys.length; i++) {
      const key = tr.keys[i]!;
      if (local.gone.includes(key)) continue;
      const row = rowOf(key);
      if (row && (row.group !== "done" || !hidesDone(row, local.kept)))
        return { row, index: i };
    }
    return null;
  });
  const progress = $derived.by(() => {
    const tr = local.triage;
    if (!tr || !current) return { at: 0, of: 0 };
    return { at: current.index + 1, of: tr.keys.length };
  });
  async function startTriage() {
    if (!queue.length) return;
    flush();
    local.triage = { keys: queue.map((r) => r.key), at: 0 };
    await tick();
    cardEl?.focus();
  }
  /** On to the row after `index` (the current one before the action moved it). */
  function next(index = current?.index) {
    const tr = local.triage;
    if (!tr || index === undefined) return;
    local.triage = { ...tr, at: index + 1 };
    void tick().then(() => cardEl?.focus());
  }
  function stopTriage() {
    local.triage = null;
  }
  function act(key: "e" | "s" | "r" | "m" | "j" | "enter") {
    if (!current) return;
    const { row, index } = current;
    // A "parece concluída": E concluir, M manter aberta, Enter abrir (no S or R). The others: no M.
    if (row.group === "done" ? key === "s" || key === "r" : key === "m") return;
    if (key === "enter") {
      open(row);
      return;
    }
    if (key === "e") conclude(row);
    else if (key === "m" && row.group === "done") keep(row);
    else if (key === "s") snooze(row);
    else if (key === "r") {
      local.gone = [...local.gone, row.key];
      local.receipts = [
        ...local.receipts,
        { key: row.key, title: row.title, did: "replied" },
      ];
      next(index);
      open(row);
      return;
    }
    next(index);
  }
  const counts = $derived(receiptCounts(local.receipts));
  const ended = $derived(!!local.triage && !current);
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
  function onkey(event: KeyboardEvent) {
    if (!ownsKeys(message.id) || event.defaultPrevented) return;
    const key = briefKey(event);
    if (!key) return;
    if (!local.triage) {
      if (key !== "t" || !queue.length) return;
      event.preventDefault();
      void startTriage();
      return;
    }
    if (
      key === "t" ||
      key === "k" ||
      (!officialInboxChat && (key === "m" || key === "enter"))
    )
      return;
    // Enter opens the row only from the card itself: on one of its buttons, Enter is that button's.
    if (key === "enter" && event.target !== cardEl) return;
    event.preventDefault();
    if (key === "esc") stopTriage();
    else if (!ended) act(key);
  }
  const did = (r: Receipt) =>
    r.did === "done"
      ? r.n
        ? t("em lote")
        : t("concluída")
      : r.did === "snoozed"
        ? t("adiada até amanhã")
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

<!-- Capture: during the triage, J is "Próxima" here, before the sidebar list's j (AppShell smartKeys) sees it. -->
<svelte:window onkeydowncapture={onkey} />

<div
  data-smart-brief={brief.day}
  data-triage={local.triage ? (ended ? "end" : "on") : undefined}
  class="flex max-w-[40rem] flex-col gap-2.5 font-sans text-sm"
>
  <p
    data-brief-headline
    class={cn(
      "m-0 leading-6",
      local.triage ? "text-muted-foreground" : "text-foreground",
    )}
  >
    {hello}{brief.name ? `, ${brief.name}` : ""}.
    {#if parts.length}{#each parts as part, i (part.text)}{#if i > 0}{i ===
          parts.length - 1
            ? ` ${t("e")} `
            : ", "}{/if}{#if part.strong && !local.triage}<b
            class="font-semibold">{part.text}</b
          >{:else}{part.text}{/if}{/each}.{:else}{t(
        "Nada esperando você agora.",
      )}{/if}
  </p>

  {#if local.triage}
    {#if local.receipts.length}<ul
        data-brief-receipts
        class="m-0 flex list-none flex-col gap-1 p-0 text-sm"
      >
        {#each local.receipts as r (r.key)}<li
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
    {#if current}{@const row = current.row}
      <section
        bind:this={cardEl}
        tabindex="-1"
        data-brief-card={row.key}
        aria-label={row.title}
        class="overflow-hidden rounded-surface border border-border bg-card shadow-edge outline-none focus-visible:outline-2 focus-visible:outline-ring"
      >
        <header
          class="flex items-center gap-2 px-4 pt-3 text-xs text-muted-foreground"
        >
          <RoomAvatar
            title={row.room}
            icon={port.icon?.(row.book) ?? null}
            {lang}
            size="2xs"
            surface="background"
          /><span class="min-w-0 flex-1 truncate"
            >{row.room} · {row.group === "needs"
              ? verb(row.verb)
              : row.group === "done"
                ? t("parece concluída")
                : t("parada há {t}", { t: age(row.since) })}</span
          ><Progress
            class="w-24 shrink-0"
            tone="dark"
            aria-hidden="true"
            value={(progress.at / Math.max(1, progress.of)) * 100}
          /><span data-brief-progress class="shrink-0 tabular-nums"
            >{t("{i} de {n}", { i: progress.at, n: progress.of })}</span
          >
        </header>
        <div class="flex flex-col gap-1 px-4 pt-2 pb-3">
          <h3 class="m-0 text-base leading-6 font-semibold">{row.title}</h3>
          {#if row.group === "needs" && row.line}<p
              class="m-0 leading-5 text-muted-foreground"
            >
              {row.who ? `${row.who}: ` : ""}{row.line}
            </p>{:else if row.group === "stuck"}<p
              class="m-0 leading-5 text-muted-foreground"
            >
              {row.who
                ? t("espera {name}", { name: row.who.name })
                : ""}{row.line ? ` · ${t("você")}: ${row.line}` : ""}
            </p>{:else if row.group === "done"}<p class="m-0">
              <Badge variant="success" size="sm" data-brief-proof
                ><Icon icon="check" size={12} />{proofText(row)}</Badge
              >
            </p>{/if}
        </div>
        <footer
          class="flex flex-wrap items-center gap-1 border-t border-border bg-muted/40 px-2 py-1.5"
        >
          {#snippet key(
            k: string,
            label: string,
            fn: () => void,
            strong = false,
          )}<Button
              variant="ghost"
              size="xs"
              data-brief-key={k}
              class={strong
                ? "font-semibold text-foreground"
                : "font-normal text-muted-foreground"}
              onclick={fn}><kbd class={KBD_CLASS}>{k}</kbd>{label}</Button
            >{/snippet}
          {@render key("E", t("Concluir"), () => act("e"), true)}
          {#if row.group === "done"}{@render key("M", t("Manter aberta"), () =>
              act("m"),
            )}{@render key("enter", t("Abrir"), () =>
              act("enter"),
            )}{:else}{@render key("S", t("Adiar"), () => act("s"))}{@render key(
              "R",
              t("Responder"),
              () => act("r"),
            )}{/if}
          {@render key("J", t("Próxima"), () => act("j"))}
          <span class="flex-1"></span>
          {@render key("esc", t("Parar"), stopTriage)}
        </footer>
      </section>{:else}<!-- The end: one quiet line in the chat's flow, as a receipt (Pamela: no big card). -->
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
          onclick={stopTriage}>{t("voltar ao resumo")}</button
        >
      </p>{/if}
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
                    late ? "text-destructive" : "text-muted-foreground",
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

    {#if officialInboxChat && doneList.length}<section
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
                      keep(d, true);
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
      </p>{:else if !officialInboxChat && groups.done.length}<section
        data-brief-done
        aria-label={t("Parecem concluídas")}
        class={BOX}
      >
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-control bg-success/10 text-success"
            ><Icon icon="check" size={16} /></span
          ><button
            type="button"
            data-brief-done-proofs
            class="min-w-0 flex-1 basis-48 cursor-pointer text-left"
            aria-expanded={proofs}
            onclick={() => (proofs = !proofs)}
            ><span class="block font-medium"
              >{groups.done.length === 1
                ? t("{n} parece concluída", { n: 1 })
                : t("{n} parecem concluídas", { n: groups.done.length })}</span
            ><span class="block truncate text-xs text-muted-foreground"
              >{[
                proofCounts.delivered === 1
                  ? t("1 entregue pelo agent")
                  : proofCounts.delivered
                    ? t("{n} entregues pelo agent", {
                        n: proofCounts.delivered,
                      })
                    : "",
                proofCounts.tasks
                  ? t("{n} com as tarefas feitas", { n: proofCounts.tasks })
                  : "",
                proofCounts.said
                  ? t("{n} “pronto pra fechar”", { n: proofCounts.said })
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}</span
            ></button
          ><Button
            variant="outline"
            size="sm"
            data-brief-conclude
            onclick={concludeAll}
            >{t("Concluir {n}", { n: groups.done.length })}</Button
          >
        </div>
        {#if proofs}<ul
            data-brief-proofs
            class="m-0 flex max-h-72 list-none flex-col divide-y divide-border overflow-y-auto border-t border-border p-0"
          >
            {#each groups.done as d (d.key)}<li>
                <button
                  type="button"
                  class={ROW}
                  onclick={() => open({ group: "done", ...d })}
                  ><span class="min-w-0 flex-1 truncate">{d.title}</span><span
                    class="max-w-[50%] shrink-0 truncate text-xs text-muted-foreground"
                    >{d.proof === "said"
                      ? `“${d.quote ?? ""}”`
                      : d.proof === "tasks"
                        ? t("tarefas feitas")
                        : t("entregue pelo agent")}</span
                  ></button
                >
              </li>{/each}
          </ul>{/if}
      </section>{/if}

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
          onclick={() => void startTriage()}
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
  {#if error}<p role="alert" class="m-0 text-sm text-destructive">
      {error}
    </p>{/if}
</div>
