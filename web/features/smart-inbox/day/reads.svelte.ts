import type {
  TriagePeekItem,
  TriageThreadResult,
} from "../../../../shared/schemas";
import type { BriefRow } from "../brief";
import type { TriageRoom } from "../triageReply";
import type { BriefPort } from "./summary.svelte";

/** What the focus mode shows of each row beyond the summary's line. Each thread and each room is read once, and kept
 *  while the summary is on screen. */
export class TriageReads {
  /** Summary, PRs, files: one request per triage. */
  peeks = $state.raw<Record<string, TriagePeekItem>>({});
  /** The threads, drawn as the room draws them. null: it did not come (the brief's own line shows). */
  threads = $state.raw<Record<string, TriageThreadResult | null>>({});
  /** The room of each item, for the reply's composer (triageReply.ts). null: it could not be read. */
  rooms = $state.raw<Record<string, TriageRoom | null>>({});
  #askedThreads: Record<string, true> = {};
  #askedRooms: Record<string, true> = {};
  #port: () => BriefPort;
  constructor(port: () => BriefPort) {
    this.#port = port;
  }
  async peek(rows: readonly BriefRow[]) {
    const port = this.#port();
    if (!port.peek) return;
    const want = rows.filter((r) => !this.peeks[r.key]);
    if (!want.length) return;
    const got = await port.peek(want).catch(() => null);
    if (!got) return;
    const next = { ...this.peeks };
    for (const p of got) next[`${p.book_id}/${p.thread}`] = p;
    this.peeks = next;
  }
  async #thread(row: BriefRow) {
    const port = this.#port();
    if (!port.thread || this.#askedThreads[row.key]) return;
    this.#askedThreads[row.key] = true;
    const got = await port.thread(row).catch(() => null);
    this.threads = { ...this.threads, [row.key]: got };
  }
  async #room(row: BriefRow) {
    const port = this.#port();
    if (!port.room || this.#askedRooms[row.book]) return;
    this.#askedRooms[row.book] = true;
    const got = await port.room(row).catch(() => null);
    this.rooms = { ...this.rooms, [row.book]: got };
  }
  /** The threads and the rooms of the items on screen and next. */
  need(items: readonly { row: BriefRow }[]) {
    for (const { row } of items) void this.#thread(row);
    for (const { row } of items) void this.#room(row);
  }
  /** The thread again, after your reply: its copy of it takes the sending row's place. */
  async again(row: BriefRow) {
    const got =
      (await this.#port()
        .thread?.(row)
        .catch(() => null)) ?? null;
    if (got) this.threads = { ...this.threads, [row.key]: got };
  }
}
