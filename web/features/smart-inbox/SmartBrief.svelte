<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import type { Message } from "../../../shared/room";
  import type { InboxBrief } from "../../../shared/inboxBrief";
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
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
    ownsKeys,
    receiptCounts,
    remindTag,
    saveBriefLocal,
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
   * with the counts, "Precisa de você" (one row each, what to do and since when), "Parecem concluídas" (with the proof
   * and one "Concluir N"), the stuck threads (with "Lembrar <pessoa>"), and "Triar agora" (T): one row at a time in
   * this chat (E concluir, S adiar, R responder, J próxima, Esc sair), each one done folding into a one-line receipt,
   * then "Tudo em dia". What removes rows waits 5 s with "Desfazer" before it goes to the server (docs/design.md,
   * Feedback). No agent needed.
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
  const proofCounts = $derived({
    delivered: groups.done.filter((d) => d.proof === "delivered").length,
    tasks: groups.done.filter((d) => d.proof === "tasks").length,
    said: groups.done.filter((d) => d.proof === "said").length,
  });

  // ---- actions that remove rows: 5 s of "Desfazer", then the server ----
  function later(
    label: string,
    keys: string[],
    receipts: Receipt[],
    run: () => Promise<boolean>,
  ) {
    flush();
    error = null;
    local.gone = [...local.gone, ...keys];
    local.receipts = [...local.receipts, ...receipts];
    const timer = setTimeout(() => void commit(), UNDO_MS);
    pending = { label, keys, receipts, run, timer };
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
    local.gone = local.gone.filter((k) => !p.keys.includes(k));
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
  function conclude(row: BriefRow) {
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
    );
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
      if (row) return { row, index: i };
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
  function act(key: "e" | "s" | "r" | "j") {
    if (!current) return;
    const { row, index } = current;
    if (key === "e") conclude(row);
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
    if (key === "t") return;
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
          {@render key("S", t("Adiar"), () => act("s"))}
          {@render key("R", t("Responder"), () => act("r"))}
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

    {#if groups.done.length}<section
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

  {#if pending}<p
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
