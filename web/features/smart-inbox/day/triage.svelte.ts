import { untrack } from "svelte";
import type { InboxBrief } from "../../../../shared/inboxBrief";
import {
  canSettle,
  focusHere,
  growQueue,
  nextOpen,
  returnedKeys,
  sendSettle,
  settleSteps,
  tomorrowAt9,
  triageRows,
  type BriefLocal,
  type SettleKind,
} from "../brief";
import type { FocusActions, FocusItem } from "../TriageFocus.svelte";
import { REPLY_BEAT_MS } from "../triageReply";
import { TriageReads } from "./reads.svelte";
import type { BriefSource } from "./source.svelte";
import type { BriefSummary } from "./summary.svelte";
import type { UndoLast } from "./undo.svelte";

const REFRESH_MS = 60_000,
  SETTLED_REFRESH_MS = 1_500;

/** The items of a triage, in its order, each with what you did with it here. */
const itemsOf = (local: BriefLocal, rowOf: BriefSummary["rowOf"]) =>
  (local.triage?.keys ?? []).flatMap((key): FocusItem[] => {
    const row = rowOf(key);
    if (!row) return [];
    const receipt = local.gone.includes(key)
      ? [...local.receipts].reverse().find((r) => r.key === key)
      : undefined;
    return [
      {
        key,
        row,
        did: receipt?.did ?? null,
        ...(local.answered?.includes(key) ? { answered: true } : {}),
      },
    ];
  });

/** The triage: a focus mode over the frame (TriageFocus). Each action goes to the server at once, as a reply does. The
 *  item gets its stamp and the triage goes on once the server took it; a refused one stays as it was, with its error. To
 *  change one, go back to it and pick another (canSettle, settleSteps: a concluded thread opens again).
 *  The queue is continuous: while it is open the summary is built again (each minute, and soon after each action), so
 *  what got a new answer, and what was past the card's rows, joins the queue, next. */
export class BriefTriage {
  reads: TriageReads;
  /** What the server refused, by item: shown on that item in the focus mode until you act on it again. */
  #errors = $state.raw<Record<string, string>>({});
  /** The items whose E, S, D or M is on its way: no stamp yet, and their actions wait for the answer. */
  #saving = $state.raw<readonly string[]>([]);
  #soon: ReturnType<typeof setTimeout> | undefined;
  #source: BriefSource;
  #summary: BriefSummary;
  #undo: UndoLast;
  items = $derived.by(() =>
    itemsOf(this.#local, (key) => this.#summary.rowOf(key)),
  );
  at = $derived.by(() =>
    Math.max(0, Math.min(this.#local.triage?.at ?? 0, this.items.length - 1)),
  );
  on = $derived.by(() => !!this.#local.triage);
  /** Derived: each update of the room gives the port again, and that must not start the minute again. */
  #refreshes = $derived.by(() => this.on && !!this.#source.port.refresh);
  constructor(source: BriefSource, summary: BriefSummary, undo: UndoLast) {
    this.#source = source;
    this.#summary = summary;
    this.#undo = undo;
    this.reads = new TriageReads(() => source.port);
    const stop = () => clearTimeout(this.#soon);
    $effect(() => stop);
    $effect(() => {
      if (!this.#refreshes) return;
      const timer = setInterval(() => void source.port.refresh?.(), REFRESH_MS);
      return () => clearInterval(timer);
    });
    $effect(() => {
      const { brief } = source;
      untrack(() => this.#merge(brief));
    });
    $effect(() => {
      if (!this.#local.triage) return;
      this.reads.need(this.items.slice(this.at, this.at + 2));
    });
  }
  get #local() {
    return this.#summary.local;
  }
  /** The key on screen. */
  get #here() {
    return this.items[this.at]?.key;
  }
  /** What the server refused on the item on screen. */
  get error() {
    return this.#errors[this.#here ?? ""] ?? null;
  }
  get saving() {
    return this.#saving.includes(this.#here ?? "");
  }
  #setError(key: string, text: string | null) {
    const { [key]: _, ...rest } = this.#errors;
    this.#errors = text ? { ...rest, [key]: text } : rest;
  }
  #refreshSoon() {
    if (!this.#source.port.refresh) return;
    clearTimeout(this.#soon);
    this.#soon = setTimeout(
      () => void this.#source.port.refresh?.(),
      SETTLED_REFRESH_MS,
    );
  }
  /** "Triar agora", or "Continuar triagem": the rows still here, in order. The queue then grows as the summary does
   *  (#merge). */
  start() {
    const { queue, local } = this.#summary;
    if (!queue.length) return;
    this.#summary.error = null;
    this.#errors = {};
    this.#saving = [];
    local.end = false;
    const keys = queue.map((r) => r.key);
    this.#summary.remember(queue);
    local.triage = { keys, at: 0 };
    void this.reads.peek(queue);
    void this.#source.port.refresh?.();
  }
  /** The summary changed (built again): what came back is open again ("voltou: nova resposta"), and in a triage what
   *  it does not have yet goes next. */
  #merge(brief: InboxBrief) {
    const local = this.#local;
    const back = returnedKeys(brief, local);
    if (back.length) {
      local.gone = local.gone.filter((k) => !back.includes(k));
      local.answered = [
        ...(local.answered ?? []).filter((k) => !back.includes(k)),
        ...back,
      ];
    }
    const triage = local.triage;
    if (!triage) return;
    const fresh = triageRows(brief, local.gone).filter(
      (r) => !triage.keys.includes(r.key) || back.includes(r.key),
    );
    if (!fresh.length) return;
    this.#summary.remember(fresh);
    local.triage = growQueue(
      { keys: triage.keys, at: this.at },
      fresh.map((r) => r.key),
    );
    void this.reads.peek(fresh);
  }
  /** On from the current item to the next one still open; none left: the triage ends by itself ("Tudo em dia"). */
  #advance() {
    const local = this.#local;
    if (!local.triage) return;
    this.#merge(this.#source.brief);
    const triage = local.triage;
    const next = nextOpen(
      this.items.map((i) => i.key),
      this.at,
      (k) => !local.gone.includes(k),
    );
    if (next >= 0) {
      local.triage = { ...triage, at: next };
      return;
    }
    setTimeout(() => {
      if (local.triage === triage || local.triage?.keys === triage.keys)
        this.exit();
    }, 450);
  }
  /** "Desfazer" opened an item again: it is the one on screen. */
  reopened(key: string) {
    this.#setError(key, null);
    const local = this.#local;
    if (!local.triage) {
      local.end = false;
      return;
    }
    const at = this.items.findIndex((i) => i.key === key);
    if (at >= 0) local.triage = { ...local.triage, at };
  }
  /** Back to the chat: the summary, in place. Nothing waiting: "Tudo em dia"; else the summary with "Continuar
   *  triagem". Everything already went to the server (the last action's "Desfazer" stays its 5 s). */
  exit() {
    const local = this.#local;
    const triage = local.triage;
    if (!triage) return;
    local.triage = null;
    local.end =
      !this.#summary.queue.length &&
      (local.receipts.some((r) => triage.keys.includes(r.key)) ||
        this.#saving.some((k) => triage.keys.includes(k)));
  }
  /** An answer after you left: the summary shows its receipt, and "Tudo em dia" when nothing is left. */
  #endIfLeft() {
    if (!this.#local.triage && !this.#summary.queue.length)
      this.#local.end = true;
  }
  async #settle(kind: SettleKind, until?: number) {
    const item = this.items[this.at];
    if (!item || this.#saving.includes(item.key) || !canSettle(item.did, kind))
      return;
    if (kind === "kept" && item.row.group !== "done") return;
    const { port, t } = this.#source;
    const summary = this.#summary;
    const { row } = item,
      triage = this.#local.triage;
    const receipt = summary.receipt(
      row,
      kind,
      kind === "snoozed" && until ? { until } : {},
    );
    const steps = settleSteps(
      item.did,
      kind,
      row.thread,
      until ?? tomorrowAt9(),
    );
    this.#setError(row.key, null);
    this.#saving = [...this.#saving, row.key];
    const { ok, back } = await sendSettle(port, row, steps).catch(() => ({
      ok: false,
      back: false,
    }));
    this.#saving = this.#saving.filter((k) => k !== row.key);
    const here = focusHere(this.#local.triage, triage, this.#here, row.key);
    if (ok) {
      summary.settle(receipt);
      this.#undo.offer(row, kind);
      this.#refreshSoon();
      this.#endIfLeft();
      if (here) this.#advance();
      return;
    }
    // What it had was taken back, the rest did not go: it is open again.
    if (back) summary.reopen(row.key);
    if (this.on) this.#setError(row.key, t("Não deu para salvar."));
    else summary.error = t("Não deu para salvar.");
  }
  async #replied(key: string, ok: boolean) {
    this.#saving = this.#saving.filter((k) => k !== key);
    const row = this.#summary.rowOf(key),
      triage = this.#local.triage;
    // Not sent: the row in the preview says "Não enviada", with "Tentar de novo", as in the room.
    if (!ok || !row) return;
    this.#summary.settle({ ...this.#summary.receipt(row, "replied"), key });
    // A reply has no "Desfazer": it is in the thread. The one of the action before it goes.
    this.#undo.close();
    this.#refreshSoon();
    this.#endIfLeft();
    if (!this.on) return;
    // The thread again: its copy of your reply takes the sending row's place. Then, once you saw it land, on.
    await this.reads.again(row);
    await new Promise((done) => setTimeout(done, REPLY_BEAT_MS));
    if (focusHere(this.#local.triage, triage, this.#here, key)) this.#advance();
  }
  /** What the focus mode asks for. */
  actions: FocusActions = {
    settle: (kind, until) => void this.#settle(kind, until),
    // R: the room's composer sends (triageReply.ts); your reply is in the thread's preview at once, as in the room.
    replying: (key) => {
      this.#setError(key, null);
      if (!this.#saving.includes(key)) this.#saving = [...this.#saving, key];
    },
    replied: (key, ok) => void this.#replied(key, ok),
    go: (index) => {
      const { triage } = this.#local;
      if (triage) this.#local.triage = { ...triage, at: index };
    },
    exit: () => this.exit(),
    open: () => {
      const item = this.items[this.at];
      this.exit();
      if (item) this.#summary.open(item.row);
    },
  };
}
