import { untrack } from "svelte";
import type { InboxBrief } from "../../../../shared/inboxBrief";
import type { Translate } from "../../../lib/translate";
import {
  batchReceipt,
  briefGroups,
  briefLocal,
  briefRow,
  doneToday,
  emptyLocal,
  leaveLocal,
  needOf,
  putBackLocal,
  receiptCounts,
  receiptsOf,
  saveBriefLocal,
  settleLocal,
  sweepRows,
  tomorrowAt9,
  triageRows,
  unsettleLocal,
  type BriefLocal,
  type BriefRow,
  type InboxBriefPort,
  type Receipt,
} from "../brief";
import type { TriageRoomPort } from "../triageReply";
import type { UndoLast } from "./undo.svelte";

export type BriefPort = InboxBriefPort &
  TriageRoomPort & { icon?: (book: string) => string | null };
/** What the summary reads from its message and its room. */
export type BriefSource = {
  /** room:message. Its message is its key (InteractiveBody's {#key}): the state it starts from is read once. */
  id: string;
  brief: InboxBrief;
  port: BriefPort;
  t: Translate;
};

const refsOf = (row: BriefRow) => (row.group === "needs" ? row.refs : []);
const target = (row: BriefRow) => ({
  book: row.book,
  thread: row.thread,
  refs: refsOf(row),
});

/** The rows of each box, each with its group. */
function boxesOf(brief: InboxBrief, gone: readonly string[]) {
  const { needs, done, stuck, total } = briefGroups(brief, gone);
  return {
    total,
    needs: needs.map((row) => ({ group: "needs" as const, ...row })),
    done: done.map((row) => ({ group: "done" as const, ...row })),
    stuck: stuck.map((row) => ({ group: "stuck" as const, ...row })),
  };
}

/** The summary of the day minus what you cleared here, and the actions on its rows: each goes to the server at once. The
 *  row leaves now; a refusal brings it back. One row's Concluir, Adiar, Dispensar or Manter aberta has 5 s of
 *  "Desfazer" (undo.svelte.ts). */
export class BriefSummary {
  local = $state<BriefLocal>(emptyLocal());
  error = $state<string | null>(null);
  /** The boxes that show all their rows. */
  more = $state({ needs: false, done: false, stuck: false });
  #read: () => BriefSource;
  #undo: UndoLast;
  groups = $derived.by(() => boxesOf(this.#read().brief, this.local.gone));
  queue = $derived.by(() => triageRows(this.#read().brief, this.local.gone));
  sweep = $derived.by(() => sweepRows(this.#read().brief, this.local.gone));
  /** "Feito hoje: N": what you did with this summary. */
  done = $derived(doneToday(this.local.receipts));
  counts = $derived(receiptCounts(this.local.receipts));
  /** "Tudo em dia": the triage ended with nothing waiting (a row that arrives since takes the summary back). */
  allDone = $derived(this.local.end && !this.queue.length);
  /** "Tudo em dia" was on screen: from the next time on it is one line (mock v5, note 6). */
  #endShown = false;
  constructor(read: () => BriefSource, undo: UndoLast) {
    this.#read = read;
    this.#undo = undo;
    this.local = structuredClone(briefLocal(untrack(() => read().id)));
    $effect(() => saveBriefLocal(read().id, $state.snapshot(this.local)));
    $effect(() => {
      if (this.allDone && !this.local.endSeen) this.#endShown = true;
    });
    const leave = () => {
      if (this.#endShown)
        saveBriefLocal(read().id, {
          ...$state.snapshot(this.local),
          endSeen: true,
        });
    };
    $effect(() => leave);
  }
  /** A row of the summary as it is now. */
  briefRow(key: string) {
    return briefRow(this.#read().brief, key);
  }
  /** A row of the summary, or as it was when you acted on it. */
  rowOf(key: string) {
    return this.briefRow(key) ?? this.local.rows?.[key] ?? null;
  }
  /** The rows you acted on, as they were: the summary built again no longer has them (the triage's stamps, "N
   *  dispensadas"). */
  remember(rows: readonly BriefRow[]) {
    if (!rows.length) return;
    const next = { ...this.local.rows };
    for (const r of rows) next[r.key] = $state.snapshot(r) as BriefRow;
    this.local.rows = next;
  }
  /** What you did with one row, when, and what needed you then: a later ask or line brings the row back (brief.ts
   *  cameBack). */
  receipt(
    row: BriefRow,
    did: Receipt["did"],
    extra: Pick<Receipt, "until" | "who"> = {},
  ): Receipt {
    return {
      key: row.key,
      title: row.title,
      did,
      ...extra,
      at: Date.now(),
      ...needOf(row),
    };
  }
  /** The server took it: the row is out of the queue, with its one receipt. */
  settle(receipt: Receipt) {
    Object.assign(this.local, settleLocal(this.local, receipt));
  }
  /** The row is open again. */
  reopen(key: string) {
    Object.assign(this.local, unsettleLocal(this.local, key, null));
  }
  async #act(
    keys: string[],
    receipt: Receipt,
    run: () => Promise<boolean>,
    failed: string,
    row?: BriefRow,
  ) {
    this.error = null;
    const before = receiptsOf(this.local.receipts, keys);
    Object.assign(this.local, leaveLocal(this.local, keys, [receipt]));
    if (row) this.remember([row]);
    const ok = await run().catch(() => false);
    if (ok) {
      if (row) this.#undo.offer(row, receipt.did);
      return;
    }
    Object.assign(
      this.local,
      putBackLocal(this.local, keys, [receipt], before),
    );
    this.error = failed;
  }
  /** As every open: at what you last read, else the end (chat-viewport), never at the message (msg 3748). A task of
   *  yours in review is the exception: it opens at the agent's message that asks for the ok (Pamela, thread 3bf05c29). */
  open = (row: BriefRow) => {
    const msg =
      row.group === "needs" && row.verb === "review" ? row.msg : undefined;
    this.#read().port.open({
      book: row.book,
      thread: row.thread,
      ...(msg ? { msg } : {}),
    });
  };
  conclude = (row: BriefRow) => {
    const { port, t } = this.#read();
    void this.#act(
      [row.key],
      this.receipt(row, "done"),
      () => port.done([target(row)]),
      t("Não deu para concluir."),
      row,
    );
  };
  snooze = (row: BriefRow) => {
    const { port, t } = this.#read();
    const until = tomorrowAt9();
    void this.#act(
      [row.key],
      this.receipt(row, "snoozed", { until }),
      () => port.snooze(row, until),
      t("Não deu para adiar."),
      row,
    );
  };
  dismiss = (row: BriefRow) => {
    const { port, t } = this.#read();
    void this.#act(
      [row.key],
      this.receipt(row, "dismissed"),
      () => port.dismiss([target(row)], "row"),
      t("Não deu para dispensar."),
      row,
    );
  };
  /** "Não fechar": this thread is not offered as done again until a newer line. */
  keep = (row: BriefRow) => {
    const { port, t } = this.#read();
    void this.#act(
      [row.key],
      this.receipt(row, "kept"),
      () => port.keep(row),
      t("Não deu para manter aberta."),
      row,
    );
  };
  concludeAll = () => {
    const { port, t } = this.#read();
    const rows = this.groups.done;
    if (!rows.length) return;
    void this.#act(
      rows.map((r) => r.key),
      batchReceipt(
        "batch",
        t("{n} concluídas", { n: rows.length }),
        rows,
        "done",
      ),
      () => port.done(rows.map((r) => ({ book: r.book, thread: r.thread }))),
      t("Não deu para concluir."),
    );
  };
  /** "Dispensar N paradas…": the rows you left checked. */
  dismissAll(keys: readonly string[]) {
    const { port, t } = this.#read();
    const rows = this.sweep.filter((s) => keys.includes(s.key));
    if (!rows.length) return;
    void this.#act(
      rows.map((r) => r.key),
      batchReceipt(
        "sweep",
        t("{n} dispensadas", { n: rows.length }),
        rows,
        "dismissed",
      ),
      () =>
        port.dismiss(
          rows.map((r) => ({ book: r.book, thread: r.thread, refs: r.refs })),
          "sweep",
        ),
      t("Não deu para dispensar."),
    );
  }
  /** "+N mais" and "Mostrar menos" of a box. */
  toggle(box: keyof BriefSummary["more"]) {
    this.more[box] = !this.more[box];
  }
  /** "voltar ao resumo", from "Tudo em dia". */
  back = () => {
    this.local.end = false;
    this.local.endSeen = true;
  };
}
