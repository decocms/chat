// "Programar envio": the messages that wait for their time, in the Book of their room (docs/architecture.md,
// "Scheduled messages"). This module has the rows and their states. The Book has the two ends: its commands
// (`schedule.*`) and `send`, which is the room's own `msg` command.
//
// One message, always. A row is claimed (state "sending") in one synchronous UPDATE, so the alarm and "Enviar agora"
// can never both run it. The row's id is the message's client_id, and the room has one message for each author and
// client_id (messages_client_id): a run that was cut in the middle finds the message, or sends it, and never twice.
import {
  SCHEDULE_LATE_MS,
  SCHEDULE_MAX,
  SCHEDULE_REFUSED,
  SCHEDULE_UNDO_MS,
  scheduleTimeRefusal,
  type ScheduledItem,
  type ScheduleError,
} from "../shared/schedule";

export type ScheduledRow = {
  id: string;
  author: string;
  thread: string;
  text: string;
  reply_to: number | null;
  /** JSON: the people picked with "Convidar" (the `invite` of a `msg` command). */
  invite: string | null;
  sent_via: string | null;
  at: number;
  state: "waiting" | "sending" | "failed" | "cancelled";
  error: ScheduleError | null;
  attempts: number;
  /** When the alarm has something to do with the row. Null: never (failed). */
  due: number | null;
  ts: number;
};
/** Sent, not now (try again), or never. */
export type ScheduledSend =
  { ok: true } | { ok: false; error: ScheduleError | "retry" };

type Sql = {
  exec(
    query: string,
    ...binds: (string | number | null)[]
  ): { toArray(): Record<string, unknown>[] };
};
export type ScheduledPorts = {
  sql: Sql;
  /** Sets the room's one alarm, or keeps an earlier one (Book.wakeAt). */
  wakeAt(at: number): Promise<void>;
  /** Posts it as its author, now. */
  send(row: ScheduledRow): Promise<ScheduledSend>;
  /** The room has the message of this row. */
  posted(author: string, id: string): boolean;
  /** This person's list changed: their other tabs read it again. */
  changed(author: string): void;
  /** One run ended (analytics). */
  ended(row: ScheduledRow, how: "time" | "now", error?: ScheduleError): void;
};

const COLUMNS = `id, author, thread, text, reply_to, invite, sent_via, at, state, error, attempts, due, ts`;
/** The waits between the tries of one that failed for a passing reason (D1 away). Then it is "failed". */
const RETRY_MS = [10_000, 30_000, 60_000, 300_000];
/** A run is this long at most. A row still "sending" after it was cut by a restart. */
const RUN_MS = 60_000;
const RUNS_MAX = RETRY_MS.length + 3;

export class ScheduledMessages {
  /** The rows that this object is sending now. After a restart it is empty: a "sending" row is then a cut run. */
  private readonly running = new Set<string>();
  constructor(private readonly ports: ScheduledPorts) {
    ports.sql.exec(
      `CREATE TABLE IF NOT EXISTS scheduled (
         id TEXT NOT NULL, author TEXT NOT NULL, thread TEXT NOT NULL, text TEXT NOT NULL, reply_to INTEGER,
         invite TEXT, sent_via TEXT, at INTEGER NOT NULL, state TEXT NOT NULL, error TEXT,
         attempts INTEGER NOT NULL DEFAULT 0, due INTEGER, ts INTEGER NOT NULL, PRIMARY KEY (author, id))`,
    );
    ports.sql.exec(
      `CREATE INDEX IF NOT EXISTS scheduled_due ON scheduled (due) WHERE due IS NOT NULL`,
    );
    ports.sql.exec(`UPDATE scheduled SET due = 1 WHERE state = 'sending'`);
  }
  private rows(where: string, ...binds: (string | number | null)[]) {
    return this.ports.sql
      .exec(`SELECT ${COLUMNS} FROM scheduled WHERE ${where}`, ...binds)
      .toArray() as ScheduledRow[];
  }
  private row(author: string, id: string) {
    return this.rows(`author = ? AND id = ?`, author, id)[0];
  }
  /** When the alarm is needed next. */
  next(): number | null {
    return (this.ports.sql
      .exec(`SELECT min(due) AS t FROM scheduled WHERE due IS NOT NULL`)
      .toArray()[0]?.t ?? null) as number | null;
  }
  private async arm() {
    const next = this.next();
    if (next !== null) await this.ports.wakeAt(next);
  }
  /** What the author sees. Nobody else has a way to it. */
  list(author: string): ScheduledItem[] {
    return this.rows(
      `author = ? AND state != 'cancelled' ORDER BY at, ts`,
      author,
    ).map((row) => ({
      id: row.id,
      thread: row.thread,
      text: row.text, // raw-text: its author reads and edits their own text
      reply_to: row.reply_to,
      at: row.at,
      state: row.state as ScheduledItem["state"],
      error: row.error,
    }));
  }
  private full(author: string) {
    return (
      Number(
        this.ports.sql
          .exec(
            `SELECT count(*) AS n FROM scheduled WHERE author = ? AND state != 'cancelled'`,
            author,
          )
          .toArray()[0]?.n ?? 0,
      ) >= SCHEDULE_MAX
    );
  }
  /** Why the row cannot change: the message is out, or on its way, or there is no such row. */
  private gone(author: string, id: string) {
    const row = this.row(author, id);
    return row?.state === "sending" || this.ports.posted(author, id)
      ? SCHEDULE_REFUSED.sent
      : SCHEDULE_REFUSED.unknown;
  }

  /** Each change answers null, or why not (SCHEDULE_REFUSED). A repeat of the same add changes nothing. */
  async add(
    author: string,
    item: Pick<
      ScheduledRow,
      "id" | "thread" | "text" | "reply_to" | "invite" | "sent_via" | "at"
    >,
    now = Date.now(),
  ): Promise<string | null> {
    if (this.row(author, item.id) || this.ports.posted(author, item.id))
      return null;
    const refused = scheduleTimeRefusal(item.at, now);
    if (refused) return refused;
    if (this.full(author)) return SCHEDULE_REFUSED.limit;
    this.ports.sql.exec(
      `INSERT INTO scheduled (id, author, thread, text, reply_to, invite, sent_via, at, state, due, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?)`,
      item.id,
      author,
      item.thread,
      item.text, // raw-text: the text as its author wrote it, sent later through the `msg` command
      item.reply_to,
      item.invite,
      item.sent_via,
      item.at,
      item.at,
      now,
    );
    this.ports.changed(author);
    await this.arm();
    return null;
  }
  private change(
    author: string,
    id: string,
    set: string,
    ...binds: (string | number | null)[]
  ): string | null {
    // One statement: a row that the alarm claimed a moment ago is not "waiting" any more, so it does not change.
    const done = this.ports.sql
      .exec(
        `UPDATE scheduled SET ${set} WHERE author = ? AND id = ? AND state IN ('waiting', 'failed') RETURNING id`,
        ...binds,
        author,
        id,
      )
      .toArray().length;
    if (!done) return this.gone(author, id);
    this.ports.changed(author);
    return null;
  }
  edit(author: string, id: string, text: string): string | null {
    return this.change(author, id, `text = ?`, text);
  }
  async retime(author: string, id: string, at: number, now = Date.now()) {
    const refused =
      scheduleTimeRefusal(at, now) ??
      this.change(
        author,
        id,
        `at = ?, due = ?, state = 'waiting', error = NULL, attempts = 0`,
        at,
        at,
      );
    if (!refused) await this.arm();
    return refused;
  }
  /** Cancelled at once: it can never go out from here. The row stays for SCHEDULE_UNDO_MS, for `undo`. */
  async cancel(author: string, id: string, now = Date.now()) {
    if (this.row(author, id)?.state === "cancelled") return null;
    const refused = this.change(
      author,
      id,
      `state = 'cancelled', due = ?`,
      now + SCHEDULE_UNDO_MS,
    );
    if (!refused) await this.arm();
    return refused;
  }
  /** "Desfazer": as it was. One whose time passed in these seconds goes out now. */
  async undo(author: string, id: string) {
    const row = this.row(author, id);
    if (row && row.state !== "cancelled") return null;
    if (!row) return this.gone(author, id);
    if (this.full(author)) return SCHEDULE_REFUSED.limit;
    this.ports.sql.exec(
      `UPDATE scheduled SET state = CASE WHEN error IS NULL THEN 'waiting' ELSE 'failed' END, due = CASE WHEN error IS NULL THEN at END WHERE author = ? AND id = ? AND state = 'cancelled'`,
      author,
      id,
    );
    this.ports.changed(author);
    await this.arm();
    return null;
  }
  /** "Enviar agora". A second press, or the alarm at the same moment, finds the row claimed. */
  async sendNow(
    author: string,
    id: string,
    now = Date.now(),
  ): Promise<ScheduleError | string | null> {
    const before = this.row(author, id);
    const row = before && this.claim(before, ["waiting", "failed"], now);
    if (!row)
      return this.ports.posted(author, id) || before?.state === "sending"
        ? null // it is out, or on its way: what the person asked for
        : this.gone(author, id);
    // If this object stops in the middle, the alarm ends the run.
    await this.ports.wakeAt(row.due!).catch(() => {});
    const out = await this.run(row, "now");
    if (out.ok) return null;
    if (out.error !== "retry") {
      this.fail(row, out.error, "now");
      return SCHEDULE_REFUSED.failed;
    }
    // A passing failure: the row is as it was before the press, with its time.
    this.ports.sql.exec(
      `UPDATE scheduled SET state = ?, due = ?, attempts = ? WHERE author = ? AND id = ? AND state = 'sending'`,
      before.state,
      before.due,
      before.attempts,
      author,
      id,
    );
    this.ports.changed(author);
    await this.arm();
    return SCHEDULE_REFUSED.failed;
  }

  /** The room's alarm: sends what is due, the oldest first, and sets the next alarm. */
  async alarm(now = Date.now()): Promise<void> {
    for (const row of this.rows(
      `due IS NOT NULL AND due <= ? ORDER BY at, ts`,
      now,
    )) {
      if (row.state === "cancelled") {
        this.ports.sql.exec(
          `DELETE FROM scheduled WHERE author = ? AND id = ? AND state = 'cancelled'`,
          row.author,
          row.id,
        );
        continue;
      }
      if (this.running.has(key(row))) {
        this.ports.sql.exec(
          `UPDATE scheduled SET due = ? WHERE author = ? AND id = ?`,
          now + RUN_MS,
          row.author,
          row.id,
        );
        continue;
      }
      const claimed = this.claim(row, [row.state], now);
      if (!claimed) continue;
      const out = await this.run(
        claimed,
        "time",
        // A run that never comes back (the object stops each time) ends too.
        claimed.attempts > RUNS_MAX
          ? "error"
          : now - row.at > SCHEDULE_LATE_MS
            ? "late"
            : undefined,
      );
      if (out.ok) continue;
      const wait = RETRY_MS[claimed.attempts - 1];
      if (out.error !== "retry" || wait === undefined) {
        this.fail(claimed, out.error === "retry" ? "error" : out.error, "time");
        continue;
      }
      this.ports.sql.exec(
        `UPDATE scheduled SET state = 'waiting', due = ? WHERE author = ? AND id = ? AND state = 'sending'`,
        now + wait,
        row.author,
        row.id,
      );
      this.ports.changed(row.author);
    }
    await this.arm();
  }
  /** Takes the row for this run. Synchronous, and only from a state that was read: one caller gets it. */
  private claim(
    row: ScheduledRow,
    from: ScheduledRow["state"][],
    now: number,
  ): ScheduledRow | undefined {
    if (this.running.has(key(row))) return undefined;
    // The text and the reply come from the claim itself: an edit is in the message, or is refused.
    const claimed = this.ports.sql
      .exec(
        `UPDATE scheduled SET state = 'sending', due = ?, attempts = attempts + 1 WHERE author = ? AND id = ? AND state IN (${from.map(() => "?").join()}) RETURNING ${COLUMNS}`,
        now + RUN_MS,
        row.author,
        row.id,
        ...from,
      )
      .toArray()[0] as ScheduledRow | undefined;
    if (claimed) this.running.add(key(claimed));
    return claimed;
  }
  private async run(
    row: ScheduledRow,
    how: "time" | "now",
    stop?: ScheduleError,
  ): Promise<ScheduledSend> {
    let out: ScheduledSend;
    try {
      // The last run was cut after the message went in.
      out = this.ports.posted(row.author, row.id)
        ? { ok: true }
        : stop
          ? { ok: false, error: stop }
          : await this.ports.send(row);
    } catch (error) {
      console.error("scheduled message", String(error));
      out = { ok: false, error: "retry" };
    } finally {
      this.running.delete(key(row));
    }
    // An error after the insert is not a failure: the message is in the room.
    if (!out.ok && this.ports.posted(row.author, row.id)) out = { ok: true };
    if (out.ok) {
      this.ports.sql.exec(
        `DELETE FROM scheduled WHERE author = ? AND id = ?`,
        row.author,
        row.id,
      );
      this.ports.ended(row, how);
      this.ports.changed(row.author);
    }
    return out;
  }
  private fail(row: ScheduledRow, error: ScheduleError, how: "time" | "now") {
    this.ports.sql.exec(
      `UPDATE scheduled SET state = 'failed', error = ?, due = NULL WHERE author = ? AND id = ? AND state = 'sending'`,
      error,
      row.author,
      row.id,
    );
    this.ports.ended(row, how, error);
    this.ports.changed(row.author);
  }
  /** The room is deleted: nothing of it stays, and nothing is sent. */
  clear() {
    this.ports.sql.exec(`DELETE FROM scheduled`);
  }
}
const key = (row: Pick<ScheduledRow, "author" | "id">) =>
  `${row.author}\n${row.id}`;
