// chat's summary of the day in the smart Inbox (shared/inboxBrief.ts), as the web draws it (SmartBrief): the groups
// minus what you cleared here, the triage queue ("Triar agora", one at a time), its receipts and its end. Pure, so
// scripts/smart-brief-dom.test.ts and the component read the same rules.
import type {
  BriefDone,
  BriefNeed,
  BriefStuck,
  InboxBrief,
} from "../../../shared/inboxBrief";
import type {
  TriagePeekItem,
  TriageThreadResult,
} from "../../../shared/schemas";

/** What SmartBrief does outside its room: the room-scope controller gives it, only in a smart Inbox. */
export type InboxBriefPort = {
  /** Opens the row's thread, with its composer; at `msg` when given (a task in review: the agent's ask, lit). */
  open(row: { book: string; thread: string; msg?: number }): void;
  /** "Concluir": each thread is marked done (POST /api/books/:id/threads/:epic/done, the Inbox's "Marcar como feita")
   *  and its waits are cleared (POST /api/waits/resolve-many). False: a part failed. */
  done(
    rows: readonly { book: string; thread: string; refs?: readonly string[] }[],
  ): Promise<boolean>;
  /** "Adiar": hidden from the summary until then (POST /api/smart-inbox/snooze). */
  snooze(
    row: { book: string; thread: string },
    until: number,
  ): Promise<boolean>;
  /** "Lembrar": your short line in the thread, after your confirm (room.command msg). The triage's "Responder" sends
   *  its reply the same way. */
  remind(row: { book: string; thread: string }, text: string): Promise<boolean>;
  /** "Não fechar" on a "parece concluída" row: not offered as done again until a newer line (POST
   *  /api/smart-inbox/keep). */
  keep(row: { book: string; thread: string }): Promise<boolean>;
  /** The triage's focus mode: what it shows of each row (POST /api/smart-inbox/triage), in one request. Null: it did
   *  not come; the triage shows the brief's own line. */
  peek?(
    rows: readonly { book: string; thread: string }[],
  ): Promise<TriagePeekItem[] | null>;
  /** The triage's preview of one row's thread (POST /api/smart-inbox/triage/thread). Null: it did not come; the
   *  triage shows the brief's own line. */
  thread?(row: {
    book: string;
    thread: string;
  }): Promise<TriageThreadResult | null>;
};

export type BriefRow =
  | ({ group: "needs" } & BriefNeed)
  | ({ group: "done" } & BriefDone)
  | ({ group: "stuck" } & BriefStuck);

/** A row that left: what you did, for its receipt and the end's counts. */
export type Receipt = {
  key: string;
  title: string;
  did: "done" | "snoozed" | "replied" | "reminded" | "kept";
  /** A batch ("Concluir N"): how many. */
  n?: number;
  /** Who "Lembrar" called. */
  who?: string;
  /** "Adiar": until when (ms). */
  until?: number;
};

/** The local state of one summary (its message): kept per message in this tab, so a reply in a thread and back finds
 *  the triage where it was. */
export type BriefLocal = {
  /** Keys that left the summary here (done, snoozed, reminded). */
  gone: string[];
  receipts: Receipt[];
  /** The triage (focus mode, TriageFocus): the keys in order when it started, and where it is. null: not triaging. */
  triage: { keys: string[]; at: number } | null;
  /** After a triage: the summary shows its receipts and its end line in place, until "voltar ao resumo". */
  end: boolean;
};
export const emptyLocal = (): BriefLocal => ({
  gone: [],
  receipts: [],
  triage: null,
  end: false,
});

/** The groups minus what left here. */
export function briefGroups(brief: InboxBrief, gone: readonly string[]) {
  const out = new Set(gone);
  const keep = <T extends { key: string }>(rows: readonly T[]) =>
    rows.filter((r) => !out.has(r.key));
  const needs = keep(brief.needs),
    done = keep(brief.done),
    stuck = keep(brief.stuck);
  const left = (total: number, shown: number, all: number) =>
    Math.max(0, total - (all - shown));
  return {
    needs,
    done,
    stuck,
    total: {
      needs: left(brief.total.needs, needs.length, brief.needs.length),
      done: left(brief.total.done, done.length, brief.done.length),
      stuck: left(brief.total.stuck, stuck.length, brief.stuck.length),
    },
  };
}

/** The triage's rows, most urgent first: what needs you, then what looks done (E concluir, M manter aberta; Pamela,
 *  mock chat-inbox-v3, item 3), then what is stuck. */
export function triageRows(
  brief: InboxBrief,
  gone: readonly string[],
): BriefRow[] {
  const g = briefGroups(brief, gone);
  return [
    ...g.needs.map((n) => ({ group: "needs" as const, ...n })),
    ...g.done.map((d) => ({ group: "done" as const, ...d })),
    ...g.stuck.map((s) => ({ group: "stuck" as const, ...s })),
  ];
}
/** About half a minute a row. */
export const triageMinutes = (n: number) => Math.max(1, Math.round(n / 2));

/** The row of a key, in the brief. */
export function briefRow(brief: InboxBrief, key: string): BriefRow | null {
  const need = brief.needs.find((n) => n.key === key);
  if (need) return { group: "needs", ...need };
  const stuck = brief.stuck.find((s) => s.key === key);
  if (stuck) return { group: "stuck", ...stuck };
  const done = brief.done.find((d) => d.key === key);
  return done ? { group: "done", ...done } : null;
}

/** The end's counts ("Tudo em dia"): done, snoozed, replied (a reminder is a reply). */
export function receiptCounts(receipts: readonly Receipt[]) {
  const sum = (dids: readonly Receipt["did"][]) =>
    receipts
      .filter((r) => dids.includes(r.did))
      .reduce((n, r) => n + (r.n ?? 1), 0);
  return {
    done: sum(["done"]),
    snoozed: sum(["snoozed"]),
    replied: sum(["replied", "reminded"]),
    kept: sum(["kept"]),
  };
}

/** "Adiar" goes to tomorrow, 9h on this computer. */
export function tomorrowAt9(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

/** "Adiar · Segunda 9h": the next Monday (never today), 9h on this computer. */
export function nextMondayAt9(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

/** In the triage, the item after `at` that is still open (wrapping around); -1: none left. */
export function nextOpen(
  keys: readonly string[],
  at: number,
  open: (key: string) => boolean,
) {
  for (let step = 1; step <= keys.length; step++) {
    const i = (at + step) % keys.length;
    if (open(keys[i]!)) return i;
  }
  return -1;
}

/** What the triage lets you do with an item, by what you did with it there (null: still open). Each action goes to the
 *  server at once, so a change is one more request: a snoozed or kept item can be concluded or snoozed again, and a
 *  snoozed one that looks done can be kept open (its snooze is cleared). A concluded item stays concluded: the Inbox
 *  has no route that opens a thread again and gives back its cleared waits. A reply is sent and stays. */
export function canSettle(
  did: Receipt["did"] | null,
  kind: "done" | "kept" | "snoozed",
): boolean {
  if (did === null) return true;
  if (did === "snoozed") return true;
  if (did === "kept") return kind !== "kept";
  return false;
}

/** The summary's state once you settle an item in the triage, or change what you did with it: it is out of the queue,
 *  and its one receipt is the new one. */
export function settleLocal(
  local: Pick<BriefLocal, "gone" | "receipts">,
  receipt: Receipt,
): Pick<BriefLocal, "gone" | "receipts"> {
  return {
    gone: local.gone.includes(receipt.key)
      ? local.gone
      : [...local.gone, receipt.key],
    receipts: [...local.receipts.filter((r) => r.key !== receipt.key), receipt],
  };
}

/** Back to what was there before a settle that the server refused: its earlier receipt, or open again. */
export function unsettleLocal(
  local: Pick<BriefLocal, "gone" | "receipts">,
  key: string,
  before: Receipt | null,
): Pick<BriefLocal, "gone" | "receipts"> {
  const others = local.receipts.filter((r) => r.key !== key);
  return before
    ? { gone: local.gone, receipts: [...others, before] }
    : { gone: local.gone.filter((k) => k !== key), receipts: others };
}

/** The mention that "Lembrar" writes: the person's @handle (or the first part of their e-mail). */
export const remindTag = (who: { email: string; handle?: string }) =>
  `@${who.handle || who.email.split("@")[0]}`;

/** A key handled by the summary: T starts the triage; in it E, S, R, M, J, Enter and Esc (on a "parece concluída" row:
 *  E concluir, M manter aberta, Enter abrir). In the "Parecem concluídas" list, J and K move between the rows. Never
 *  while typing, nor with a modifier. */
export type BriefKey =
  "t" | "e" | "s" | "r" | "m" | "j" | "k" | "enter" | "esc";
export function briefKey(event: {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | null;
}): BriefKey | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const el = event.target as
    | (EventTarget & { tagName?: string; isContentEditable?: boolean })
    | null
    | undefined;
  if (
    el &&
    (el.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName ?? ""))
  )
    return null;
  if (event.key === "Escape") return "esc";
  if (event.key === "Enter") return event.shiftKey ? null : "enter";
  const k = event.key.toLowerCase();
  return k === "t" ||
    k === "e" ||
    k === "s" ||
    k === "r" ||
    k === "m" ||
    k === "j" ||
    k === "k"
    ? k
    : null;
}

/** The row of the "Parecem concluídas" list that J or K lands on, from the focused one (-1: none). Stays at the ends. */
export const stepRow = (at: number, count: number, key: "j" | "k") =>
  count ? Math.max(0, Math.min(count - 1, at + (key === "j" ? 1 : -1))) : -1;

/** The summary's local state, per message (room:id), for this tab. */
const locals = new Map<string, BriefLocal>();
export const briefLocal = (id: string) => locals.get(id) ?? emptyLocal();
export const saveBriefLocal = (id: string, value: BriefLocal) =>
  void locals.set(id, value);
/** The newest summary on screen takes the keys (an older day's stays still). */
let newest = 0;
export const claimKeys = (id: number) => void (newest = Math.max(newest, id));
export const ownsKeys = (id: number) => newest === id;
