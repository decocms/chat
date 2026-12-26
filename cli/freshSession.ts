// A new conversation after each answer, for the rooms in DECO_CHAT_FRESH_ROOMS (Gui, deco.chat b1e9be13fb69 thread
// 56ae7dc4, msg 8920). The runner always resumes the same Claude session, so its context grows for days (130-300k
// tokens on each model call, 0.5-2M per answer, measured 25/12). In an opted-in room, after the agent answered and is
// free, the runner types /clear and then the listen words: the next message wakes a session that reads only the rules,
// the thread's doc and its recent messages (read_room since #1708). Only when nothing is in flight: no ack still in
// doing, no background task or subagent of the session still running. The decision reads the session's transcript
// (~/.claude/projects/<folder>/<session>.jsonl); pure, so it is tested (cli/freshSession.test.ts).

/** The room ids of DECO_CHAT_FRESH_ROOMS (comma or space separated). Empty: off everywhere. */
export function freshRooms(raw: string | undefined): Set<string> {
  return new Set((raw ?? "").split(/[\s,]+/).filter((r) => /^[\w-]{6,40}$/.test(r)));
}

/** What a session's transcript says about its work. */
export type SessionWork = {
  /** It posted in the room at least once (a new session after /clear has not, until it answers). */
  posted: boolean;
  /** Messages it acked `doing` and did not close: no later ack done/idle, no post with done: true or reply_to it. */
  doing: string[];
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
  if (/"done"\s*:\s*true/.test(args)) open.clear();
  else {
    const to = num(args, "reply_to");
    if (to) open.delete(to);
    open.delete("latest");
  }
}

/** How old an open ack or a background start can be and still count. A resumed or restarted Claude left the older ones
 *  behind with no notification, and they would keep the conversation from ever being cleared.
 *  ponytail: a fixed age; a task that really runs longer than this is not seen. */
export const WORK_MAX_AGE_MS = 6 * 3600_000;

/** Read a session's transcript lines (the whole file of a session after /clear, else its tail). A line that does not
 *  parse (the tail's first one is cut) is skipped. */
export function sessionWork(lines: string[], now = Date.now()): SessionWork {
  const w: SessionWork = { posted: false, doing: [], background: [] };
  const open = new Map<string, true>();
  const bg = new Set<string>();
  for (const line of lines) {
    if (line.includes("<task-notification>"))
      for (const m of line.matchAll(/<tool-use-id>(\w+)<\/tool-use-id>/g)) bg.delete(m[1]);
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

/** How long a free agent stays quiet (its transcript unchanged) before its conversation is cleared. */
export const FRESH_QUIET_MS = 60_000;

/** Whether to clear the agent's conversation now, and why not. */
export function freshDecision(a: {
  /** Its room is in DECO_CHAT_FRESH_ROOMS. */
  optedIn: boolean;
  kind: "claude" | "codex";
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
  if (a.quietMs < FRESH_QUIET_MS) return { clear: false, why: "just acted" };
  const w = a.work();
  if (!w) return { clear: false, why: "no transcript" };
  if (!w.posted) return { clear: false, why: "has not answered yet" };
  if (w.doing.length) return { clear: false, why: `ack doing on ${w.doing.join(", ")}` };
  if (w.background.length) return { clear: false, why: `${w.background.length} background task(s) running` };
  return { clear: true };
}
