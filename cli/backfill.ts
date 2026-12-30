// Backfill of a machine's older Claude Code token use (Gui #3646): the profile's live counter (x-deco-chat-usage) only
// sees sessions from CLI 1.7.6 on. Once per machine the CLI reads every transcript in ~/.claude/projects, sums each
// model call's tokens (input, cache reads and writes, output; a call split over several lines with one message id
// counts once) by the UTC day of the entry, and sends the days with the usage_backfill tool. It counts all Claude Code
// use on the machine, not only sessions in deco.chat rooms. Sessions the live counter already reported are skipped
// (it keeps ~/.deco-chat/usage/<session>.json); the ones scanned get that file at the scanned offset with total 0, so
// the live counter only adds what they write afterwards. Streamed line by line: transcripts reach GBs.
import {
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";

export type Scan = {
  days: Map<string, number>;
  sessions: { sid: string; bytes: number; last: string }[];
};

/** Sum the tokens of every transcript under `root` (one folder per project, `<session>.jsonl` inside), skipping
 *  sessions in `skip`. Days are UTC (YYYY-MM-DD) from each entry's timestamp, else the file's mtime. */
export async function scanTranscripts(
  root: string,
  skip: (sid: string) => boolean,
): Promise<Scan> {
  const days = new Map<string, number>();
  const sessions: Scan["sessions"] = [];
  if (!existsSync(root)) return { days, sessions };
  // <project>/<session>.jsonl, and the subagents a session ran (<project>/<session>/subagents/<agent>.jsonl): they
  // spend tokens too, and the live counter never sees them.
  const files: string[] = [];
  for (const dir of readdirSync(root)) {
    try {
      for (const f of readdirSync(join(root, dir))) {
        if (f.endsWith(".jsonl")) files.push(join(root, dir, f));
        else if (existsSync(join(root, dir, f, "subagents")))
          for (const g of readdirSync(join(root, dir, f, "subagents")))
            if (g.endsWith(".jsonl"))
              files.push(join(root, dir, f, "subagents", g));
      }
    } catch {}
  }
  {
    for (const path of files) {
      const sid = path.slice(path.lastIndexOf("/") + 1, -6);
      if (!/^[\w-]{8,80}$/.test(sid) || skip(sid)) continue;
      let bytes = 0,
        last = "",
        fallback = "";
      try {
        fallback = new Date(statSync(path).mtimeMs).toISOString().slice(0, 10);
      } catch {
        continue;
      }
      const lines = createInterface({
        input: createReadStream(path, { encoding: "utf8" }),
        crlfDelay: Infinity,
      });
      for await (const line of lines) {
        bytes += Buffer.byteLength(line, "utf8") + 1;
        if (!line.includes('"usage"')) continue;
        try {
          const e = JSON.parse(line);
          const m = e?.message,
            u = m?.usage;
          if (!u || (m.id && m.id === last)) continue;
          last = m.id ?? "";
          const n =
            (u.input_tokens || 0) +
            (u.output_tokens || 0) +
            (u.cache_read_input_tokens || 0) +
            (u.cache_creation_input_tokens || 0);
          if (!(n > 0)) continue;
          const day =
            typeof e.timestamp === "string" &&
            /^\d{4}-\d{2}-\d{2}T/.test(e.timestamp)
              ? new Date(e.timestamp).toISOString().slice(0, 10)
              : fallback;
          days.set(day, (days.get(day) ?? 0) + n);
        } catch {}
      }
      sessions.push({ sid, bytes, last });
    }
  }
  return { days, sessions };
}

export type Provider = "claude" | "codex";
/** The days the scanner sends: the last 730. */
export const SCAN_DAYS = 730;
/** The continuous scanner's state (~/.deco-chat/usage-scan.json): each provider's token total per UTC day on this
 *  machine (only what the scanner counted), the totals the server already took, and each Codex rollout's read point. */
export type ScanState = {
  days: Record<Provider, Record<string, number>>;
  sent: Record<Provider, Record<string, number>>;
  codex: Record<
    string,
    { off: number; base: number | null; fork: number; d?: string }
  >;
  at?: number;
  fail?: number;
  until?: number;
};

/** One pass of the continuous scanner (on unless DECO_CHAT_USAGE_SCAN=0, after the one-time backfill): reads only what each
 *  transcript grew since the last pass, newest first, at most `cap` bytes in all, and adds each model call's tokens to
 *  its UTC day in `st.days`. A half-written last line waits for the next pass.
 *  Claude: a session's read point is ~/.deco-chat/usage/<session>.json, the one the live counter and the backfill
 *  keep, so each byte is counted once by whoever reads it first. The file is read again before it is written: if the
 *  live counter moved it meanwhile, this pass drops what it read there. `save` runs after each Claude session, so a
 *  stop in the middle loses no read point that the totals don't have.
 *  Codex: tokens = how much total_token_usage (input + output) grew, so a repeated token_count adds nothing. A fork
 *  (session_meta.forked_from_id) starts from its parent's total, and may copy the parent's token_count lines when it
 *  is made: those (written up to 1 s after its session_meta) only set the start. */
export function scanPass(
  st: ScanState,
  claudeRoot: string,
  usageDir: string,
  codexRoot: string,
  save: () => void,
  cap = 64 << 20,
) {
  const whole = cap;
  /** `<dir>/…/<name>.jsonl` under root, as [name, path parts]; null when root can't be read. */
  const list = (root: string) => {
    try {
      return readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".jsonl"))
        .map((f) => ({ f: join(root, f), parts: f.split(/[\\/]/) }));
    } catch {
      return null;
    }
  };
  const rollouts = list(codexRoot);
  const files = [
    // <project>/<session>.jsonl and the subagents a session ran (<project>/<session>/subagents/<agent>.jsonl), as the
    // backfill.
    ...(list(claudeRoot) ?? [])
      .filter(
        ({ parts }) =>
          parts.length === 2 ||
          (parts.length === 4 && parts[2] === "subagents"),
      )
      .map(({ f }) => ({ f, codex: false })),
    ...(rollouts ?? []).map(({ f }) => ({ f, codex: true })),
  ]
    .flatMap((x) => {
      try {
        const s = statSync(x.f);
        return [{ ...x, size: s.size, m: s.mtimeMs }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.m - a.m);
  const day = (ts: unknown) =>
    typeof ts === "string" && /^\d{4}-\d{2}-\d{2}T/.test(ts)
      ? new Date(ts).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const add = (to: Record<string, number>, d: string, n: number) => {
    to[d] = (to[d] ?? 0) + n;
  };
  /** The complete lines in [off, off + cap) and how many bytes they take. */
  const read = (f: string, off: number, size: number) => {
    const n = Math.min(size - off, cap);
    const buf = Buffer.alloc(n);
    const fd = openSync(f, "r");
    try {
      readSync(fd, buf, 0, n, off);
    } finally {
      closeSync(fd);
    }
    let end = buf.lastIndexOf(10) + 1;
    if (!end && n === whole) end = n; // one line longer than a whole pass: skipped, else it blocks the file forever
    cap -= n;
    return { lines: buf.toString("utf8", 0, end).split("\n"), bytes: end };
  };
  const seen = new Set<string>();
  for (const { f, codex, size } of files) {
    const name = basename(f, ".jsonl");
    if (codex) {
      seen.add(name);
      const c = (st.codex[name] ??= { off: 0, base: null, fork: 0 });
      if (size <= c.off || cap <= 0) continue;
      const { lines, bytes } = read(f, c.off, size);
      lines.forEach((line: string, i: number) => {
        if (!line.includes('"token_count"') && !line.includes('"session_meta"'))
          return;
        try {
          const e = JSON.parse(line);
          if (e?.type === "session_meta") {
            if (c.off === 0 && i === 0 && e.payload?.forked_from_id)
              c.fork = Date.parse(e.timestamp) || 1;
            return;
          }
          const info = e?.payload?.type === "token_count" && e.payload.info;
          if (!info) return;
          const sum = (u: { input_tokens?: number; output_tokens?: number }) =>
            (Number(u?.input_tokens) || 0) + (Number(u?.output_tokens) || 0);
          const total = sum(info.total_token_usage),
            last = sum(info.last_token_usage);
          if (c.fork && !(Date.parse(e.timestamp) > c.fork + 1000)) {
            c.base = total;
            return;
          }
          if (c.base === null) c.base = total - last;
          const n = total >= c.base ? total - c.base : last;
          c.base = total;
          if (n > 0) {
            const d = day(e.timestamp);
            add(st.days.codex, d, n);
            if (!(c.d && c.d >= d)) c.d = d;
          }
        } catch {}
      });
      c.off += bytes;
      continue;
    }
    if (!/^[\w-]{8,80}$/.test(name) || cap <= 0) continue;
    const mark = join(usageDir, `${name}.json`);
    const json = () => {
      try {
        return JSON.parse(readFileSync(mark, "utf8"));
      } catch {
        return null;
      }
    };
    const u = json() ?? { off: 0, total: 0, last: "" };
    if (size <= u.off) continue;
    const { lines, bytes } = read(f, u.off, size);
    const got: Record<string, number> = {};
    for (const line of lines) {
      if (!line.includes('"usage"')) continue;
      try {
        const e = JSON.parse(line);
        const m = e?.message,
          x = m?.usage;
        if (!x || (m.id && m.id === u.last)) continue;
        u.last = m.id ?? "";
        const n =
          (x.input_tokens || 0) +
          (x.output_tokens || 0) +
          (x.cache_read_input_tokens || 0) +
          (x.cache_creation_input_tokens || 0);
        if (n > 0) add(got, day(e.timestamp), n);
      } catch {}
    }
    if ((json()?.off ?? 0) !== u.off) continue; // the live counter read it meanwhile: its bytes
    mkdirSync(usageDir, { recursive: true });
    writeFileSync(mark, JSON.stringify({ ...u, off: u.off + bytes }));
    for (const [d, n] of Object.entries(got)) add(st.days.claude, d, n);
    save();
  }
  // Forget the rollouts that are gone (only when the folder could be read: else every one would be read again), but
  // not while a day they counted is still sent: a rollout put back (Codex unarchives it) would count again.
  const oldest = new Date(Date.now() - SCAN_DAYS * 864e5)
    .toISOString()
    .slice(0, 10);
  if (rollouts)
    for (const [k, c] of Object.entries(st.codex))
      if (!seen.has(k) && !(c.d && c.d >= oldest)) delete st.codex[k];
}
