import type { BriefRow, Receipt, SettleKind } from "../brief";

/** One item of the triage: its row in the summary and what you did with it here (null: still open). */
export type FocusItem = {
  key: string;
  row: BriefRow;
  did: Receipt["did"] | null;
  /** It came back with a new answer after you acted on it (brief.ts cameBack): "voltou: nova resposta". */
  answered?: boolean;
};
/** What the triage asks of the summary (day/triage.svelte.ts owns the state and the server). */
export type FocusActions = {
  /** E, M, S and D: goes to the server at once; once the server took it, the item gets its stamp and the triage goes
   *  on. On an item already settled, it changes what you did (canSettle: any other action; a concluded thread opens
   *  again first; a dismissed one can only still be concluded). */
  settle(kind: SettleKind, until?: number): void;
  /** R: your reply left the room's composer (triageReply.ts) for the item `key`: its other actions wait. */
  replying(key: string): void;
  /** The room's answer to it. ok: the item gets its stamp, and the triage goes on once the thread's copy shows. */
  replied(key: string, ok: boolean): void;
  go(index: number): void;
  exit(): void;
  open(): void;
};
