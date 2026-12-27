// A new conversation after the prompt cache went cold (Gui, deco.chat b1e9be13fb69 thread 56ae7dc4, msgs 8920 and
// 9039). The runner always resumes the same Claude session, so its context grows for days (130-300k tokens on each model
// call). Claude Code writes its prompt cache with a 1 h TTL: a warm wake reads ~180k cached tokens (~$0.15-0.18), a
// fresh session writes ~59k (~$0.47), and a wake after the cache expired rewrites all ~180k (~$1.4). So the runner
// clears only when the cache is cold anyway: the agent answered, it is free, and its transcript did not change for
// 55 min. Only when nothing is in flight: no ack still in doing, no background task or subagent of the session still
// running. The decision reads the session's transcript (~/.claude/projects/<folder>/<session>.jsonl); pure, so it is
// tested (cli/freshSession.test.ts). On by default; DECO_CHAT_FRESH_ROOMS=off turns it off, a list of room ids limits it.

/** Which rooms get the new conversation, from DECO_CHAT_FRESH_ROOMS: unset, empty, "on" or "all": every room; "off",
 *  "0", "false" or "none": none; else only the room ids listed (comma or space separated). */
export function freshRooms(raw: string | undefined): (room: string) => boolean {
  const v = (raw ?? "").trim().toLowerCase();
  if (!v || v === "on" || v === "all") return () => true;
  if (/^(off|0|false|none|no)$/.test(v)) return () => false;
  const ids = new Set((raw ?? "").split(/[\s,]+/).filter((r) => /^[\w-]{6,40}$/.test(r)));
  return (room) => ids.has(room);
}

/** What a session's transcript says about its work. */
export type SessionWork = {
  /** It posted in the room at least once (a new session after /clear has not, until it answers). */
  posted: boolean;
  /** Messages it acked `doing` and did not close: no later ack done/idle, no post with reply_to it; a post with
   *  done: true and no reply_to closes only the newest open ack (Sacci's review of #1714: not all of them). A post whose
   *  JSON is in a file or a variable shows nothing here: its ack stays open (the safe side: no clear for 6 h). */
  doing: string[];
  /** Words a person typed into this session's terminal, not the runner's (a wake, the listen words, /clear): rules
   *  given only there would be lost at a clear, so such a session is never cleared. */
  typed: boolean;
  /** Ids of the tool calls it started in the background (run_in_background) with no task-notification yet. Its own
   *  `deco-chat listen` is not work. */
  background: string[];
};

const LISTEN = /\bdeco-chat\S*\s+listen\b/;
const CALL = /\bdeco-chat\S*\s+call\s+(ack|post)\b/g;
const num = (s: string, key: string) => s.match(new RegExp(`"${key}"\\s*:\\s*(\\d+)`))?.[1];
const strOf = (s: string, key: string) => s.match(new RegExp(`"${key}"\\s*:\\s*"(\\w+)"`))?.[1];

/** One ack or post, as its arguments' text (a CLI call's JSON, quotes unescaped, or an MCP call's input). */
function roomCall(w: SessionWork, open: Map<string, true>, tool: string, args: string, recent: boolean) {
  const id = num(args, "message_id") ?? "latest";
  if (tool === "ack") {
    if ((strOf(args, "status") ?? "doing") === "doing") {
      if (recent) open.set(id, true);
    }
    else open.delete(id);
    return;
  }
  w.posted = true;
  const to = num(args, "reply_to");
  if (to) open.delete(to);
  else if (/"done"\s*:\s*true/.test(args)) open.delete([...open.keys()].at(-1) ?? "");
  open.delete("latest");
}

/** What the runner types into a Claude, and what Claude Code writes as a user turn on its own. */
const NOT_TYPED = /^(deco-chat|deco\.chat|Ouça a sala|\/(clear|compact|deco-chat)|<(task-notification|command-|local-command|system-reminder|user-memory)|Caveat:|\[Request interrupted|This session is being continued)/;
/** A user line's text, when a person may have typed it (not a tool result, not Claude Code's own). */
function typedText(j: { type?: string; isMeta?: boolean; isCompactSummary?: boolean; operation?: string; content?: unknown; message?: { content?: unknown } }): string {
  if (j.type === "queue-operation") return j.operation === "enqueue" && typeof j.content === "string" ? j.content : "";
  if (j.type !== "user" || j.isMeta || j.isCompactSummary) return "";
  const c = j.message?.content;
  if (typeof c === "string") return c;
  if (!Array.isArray(c)) return "";
  return c.map((p: { type?: string; text?: string }) => (p?.type === "text" ? (p.text ?? "") : "")).join(" "); // raw-text: a transcript line, only tested for being typed
}

/** How old an open ack or a background start can be and still count. A resumed or restarted Claude left the older ones
 *  behind with no notification, and they would keep the conversation from ever being cleared.
 *  ponytail: a fixed age; a task that really runs longer than this is not seen. */
export const WORK_MAX_AGE_MS = 6 * 3600_000;

/** Read a session's transcript lines (the whole file of a session after /clear, else its tail). A line that does not
 *  parse (the tail's first one is cut) is skipped. */
export function sessionWork(lines: string[], now = Date.now()): SessionWork {
  const w: SessionWork = { posted: false, doing: [], background: [], typed: false };
  const open = new Map<string, true>();
  const bg = new Set<string>();
  for (const line of lines) {
    if (line.includes("<task-notification>"))
      for (const m of line.matchAll(/<tool-use-id>(\w+)<\/tool-use-id>/g)) bg.delete(m[1]);
    if (!w.typed && (line.includes('"type":"user"') || line.includes('"queue-operation"')))
      try {
        const t = typedText(JSON.parse(line)).trim();
        if (t && !NOT_TYPED.test(t)) w.typed = true;
      } catch {}
    if (!line.includes('"tool_use"')) continue;
    let content: unknown;
    let recent = true;
    try {
      const j = JSON.parse(line);
      if (j?.type !== "assistant") continue;
      content = j.message?.content;
      const ts = Date.parse(j.timestamp);
      recent = !(now - ts > WORK_MAX_AGE_MS);
    } catch {
      continue;
    }
    if (!Array.isArray(content)) continue;
    for (const c of content as { type?: string; id?: string; name?: string; input?: Record<string, unknown> }[]) {
      if (c?.type !== "tool_use") continue;
      const input = c.input ?? {};
      const command = typeof input.command === "string" ? input.command : "";
      if (recent && input.run_in_background === true && c.id && !LISTEN.test(command)) bg.add(c.id);
      const mcp = c.name?.match(/__(ack|post)$/)?.[1];
      if (mcp) roomCall(w, open, mcp, JSON.stringify(input), recent);
      // A CLI call in a Bash command: each `deco-chat call ack|post`, its arguments up to the next call.
      const calls = [...command.matchAll(CALL)];
      calls.forEach((m, i) => {
        const args = command.slice(m.index + m[0].length, calls[i + 1]?.index ?? command.length).replace(/\\"/g, '"');
        roomCall(w, open, m[1], args, recent);
      });
    }
  }
  w.doing = [...open.keys()];
  w.background = [...bg];
  return w;
}

/** How long a free agent stays quiet (its transcript unchanged) before its conversation is cleared: just under Claude
 *  Code's 1 h cache TTL, so a clear never throws away a warm cache (60 s cost more than it saved in a busy room). */
export const FRESH_QUIET_MS = 55 * 60_000;

/** Whether to clear the agent's conversation now, and why not. */
export function freshDecision(a: {
  /** DECO_CHAT_FRESH_ROOMS lets its room clear (freshRooms). */
  optedIn: boolean;
  kind: "claude" | "codex" | "opencode";
  /** herdr says the agent is free (idle or done). */
  free: boolean;
  /** The server says its session waits on the room (its listen runs again after the answer). */
  listening: boolean;
  /** The session the runner tends now, and the one it cleared last (until the server reports the new one). */
  session?: string;
  clearedFrom?: string;
  /** Time since the transcript last changed. */
  quietMs: number;
  /** Its transcript's work, read only when the cheap checks pass (a 4 MB tail). */
  work: () => SessionWork | undefined;
}): { clear: true } | { clear: false; why: string } {
  if (!a.optedIn) return { clear: false, why: "room not opted in" };
  if (a.kind !== "claude") return { clear: false, why: "not a Claude" };
  if (!a.session || a.session === a.clearedFrom) return { clear: false, why: "new session not known yet" };
  if (!a.free) return { clear: false, why: "busy" };
  if (!a.listening) return { clear: false, why: "not listening" };
  if (a.quietMs < FRESH_QUIET_MS) return { clear: false, why: "cache still warm" };
  const w = a.work();
  if (!w) return { clear: false, why: "no transcript" };
  if (!w.posted) return { clear: false, why: "has not answered yet" };
  if (w.doing.length) return { clear: false, why: `ack doing on ${w.doing.join(", ")}` };
  if (w.background.length) return { clear: false, why: `${w.background.length} background task(s) running` };
  if (w.typed) return { clear: false, why: "a person typed in its terminal (rules that may live only there)" };
  return { clear: true };
}
