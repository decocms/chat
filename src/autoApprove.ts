// "Aprovar tudo" (product owner, Dec 2026: "an 'approve all' feature that auto-approves everything from then on"). A
// person turns it on for one agent of theirs from a permission ask (the user center's ask row). From then on, each
// permission ask (⏸, Aprovar / Negar) that agent posts is approved by the server at creation: the hook's
// permission_wait returns at once and nothing asks the person. A question with choices (❓) is never approved here.
//
// Scope: one agent (`agents.auto_approve`, the `a_…` row). An agent lives in one room (src/agentEntity.ts), so this is
// that Claude in that room, and no other agent of the person. It stays on across the agent's sessions (/clear, a new
// session of the same agent) and goes when the agent is removed (src/agentAdmin.ts removeAgent). Only the agent's
// person turns it on or off: every write checks that the agent's room row is theirs (setAutoApprove).
//
// Audit: an approved ask is stored as a private line of that agent (private_to = its person, tag AUTO_TAG):
// "✓ Aprovado automaticamente · Bash · 15:36" and the command, so the person sees what ran. Book.answerTo reads that
// tag as "Aprovar".

type Stmt = {
  bind(...values: unknown[]): Stmt;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<{ meta: { changes: number } }>;
};
export type AutoApproveDb = { prepare(sql: string): Stmt };

/** The column (added by src/agentEntity.ts AGENT_ENTITY_ALTERS): when its person turned "Aprovar tudo" on, else NULL. */
export const AUTO_APPROVE_ALTER = `ALTER TABLE agents ADD COLUMN auto_approve INTEGER`;
/** messages.tag of a permission ask that the server approved. */
export const AUTO_TAG = "auto";
/** What Book.answerTo gives for it: the hook's permission_wait reads it as allow. */
export const AUTO_ANSWER = "Aprovar";

const PERMISSION = /^⏸ Seu Claude (pede permissão|quer seguir)/;

/** A permission ask of the plugin's hook (permission.sh): the ⏸ opener and exactly the options Aprovar / Negar. A ❓
 *  question, or anything with other options, is not one. */
export const isPermissionAsk = (text: string, choices: { options: readonly string[] } | null | undefined) =>
  PERMISSION.test(text) && !!choices && choices.options.length === 2 && choices.options[0] === "Aprovar" && choices.options[1] === "Negar";

/** The tool of a permission ask ("**Bash**"), "plano" for a plan, else "permissão". */
export function askTool(text: string) {
  if (/^⏸ Seu Claude quer seguir/.test(text)) return "plano";
  return text.match(/^⏸ Seu Claude pede permissão: \*\*([^*\n]{1,60})\*\*/)?.[1] ?? "permissão";
}

/** The private line that stands for an ask the server approved: "✓ Aprovado automaticamente · Bash · 15:36", then the
 *  command line of the ask when it has one (permission.sh puts it in backticks on its second line). */
export function autoApproveLine(text: string, ts: number) {
  const hhmm = new Date(ts).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  const what = text.split("\n").find((line) => /^`.+`$/.test(line.trim()));
  return `✓ Aprovado automaticamente · ${askTool(text)} · ${hhmm}${what ? `\n${what.trim()}` : ""}`;
}

/** Is "Aprovar tudo" on for this agent of this person? A removed agent never is. */
export async function autoApproveOn(db: AutoApproveDb, agent: string, email: string) {
  const r = await db.prepare(`SELECT auto_approve FROM agents WHERE id = ? AND email = ? AND coalesce(state, '') != 'removed'`).bind(agent, email).first<{ auto_approve: number | null }>();
  return !!r?.auto_approve;
}

/** The agent (`a_…`) of this person in the room with this @name, else null. A sandbox's row is no agent here. */
export async function agentNamed(db: AutoApproveDb, email: string, book: string, name: string) {
  const r = await db
    .prepare(`SELECT agent_id FROM room_agents WHERE email = ? AND book_id = ? AND name = ? AND coalesce(kind, '') != 'sandbox'`)
    .bind(email, book, name.replace(/^@/, ""))
    .first<{ agent_id: string }>();
  return r?.agent_id ?? null;
}

/** Turn "Aprovar tudo" on or off for one agent of this person in the room. Only its person: an agent that is not theirs
 *  (or not in this room) is "not your agent", and nothing changes. Returns its @name. */
export async function setAutoApprove(
  db: AutoApproveDb,
  email: string,
  book: string,
  agent: string,
  on: boolean,
  now = Date.now(),
): Promise<{ ok: true; name: string } | { error: string; status: 404 }> {
  const row = await db
    .prepare(`SELECT name FROM room_agents WHERE agent_id = ? AND email = ? AND book_id = ? AND coalesce(kind, '') != 'sandbox'`)
    .bind(agent, email, book)
    .first<{ name: string }>();
  if (!row) return { error: "not your agent", status: 404 };
  await db.prepare(`UPDATE agents SET auto_approve = ? WHERE id = ? AND email = ?`).bind(on ? now : null, agent, email).run();
  return { ok: true, name: row.name };
}

/** Book SQL (bind: the person, the agent's @name, the oldest ts): that agent's permission asks still open in the room,
 *  the newest first: not answered by the person, not deleted. The caller checks the choices (isPermissionAsk, closed). */
export const OPEN_ASKS_SQL = `SELECT q.id, q.thread, q.text, q.choices FROM messages q
  WHERE q.kind = 'agent' AND q.author = ?1 AND q.agent_name = ?2 AND q.ts > ?3 AND q.choices IS NOT NULL AND q.deleted IS NULL AND q.text LIKE '⏸ Seu Claude%'
    AND NOT EXISTS (SELECT 1 FROM messages a WHERE a.reply_to = q.id AND a.author = ?1 AND a.kind IS NULL)
  ORDER BY q.id DESC LIMIT 50`;
/** How far back "Aprovar tudo" approves open asks: a hook waits 10 minutes at most (permission.sh), so older ones are
 *  gone already. A day leaves room for a hook with a longer DECO_CHAT_PERMISSION_WAIT. */
export const OPEN_ASKS_AGE = 24 * 3600_000;
