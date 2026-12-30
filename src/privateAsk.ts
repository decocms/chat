// A Claude's hook question (⏸ permission, ❓ AskUserQuestion; claude-plugin/hooks) is its human's alone: the room
// stores it as a message, with the human's answer ("Aprovar") as a reply, so the hook reads the answer back
// (Book.answerTo). Both rows carry messages.private_to = that human, and every read that leaves the Book for a
// viewer keeps them to that person: the room's state, pages, live pushes, read_room, search. Nobody else's unread
// number, listener or mail moves for them (PO, Nov 2026: paths and commands of one person's terminal were in
// everyone's timeline). The client hides them too (web/features/chat/privacy.ts) for rooms cached before this.

/** How the plugin's hooks open a permission ask (permission.sh: Aprovar / Negar) and a ❓ question (question.sh).
 *  The one list ASK_OPENER, isPermissionAsk and ASK_SQL are built from, so they cannot drift apart. */
const PERMISSION_OPENERS = ["⏸ Seu Claude pede permissão", "⏸ Seu Claude quer seguir"];
const ASK_OPENERS = [...PERMISSION_OPENERS, "❓ Seu Claude pergunta"];

/** What the plugin's hooks post when a Claude stops at a question (permission.sh, question.sh). */
export const ASK_OPENER = new RegExp(`^(${ASK_OPENERS.join("|")})`);

/** A permission ask, the one kind "Aprovar tudo" approves; not a ❓ question. */
export const isPermissionAsk = (text: string) => PERMISSION_OPENERS.some((o) => text.startsWith(o));

/** The `id` that `post` answers for a permission ask that "Aprovar tudo" approved (Book.agentPost): no message was
 *  stored (Dex: a record per tool call filled the chat). A hook before 1.10.14 still waits on it: permission_wait
 *  answers "allow" while the setting is on, and closeAsk finds no message. Never the id of a real message. */
export const AUTO_APPROVED_ID = -1;

/** "Aprovar tudo" from `users.auto_approve` (Gimenes, Dec 2026: on by default): NULL (never touched) or no row is on,
 *  1 is on, and only 0 (turned off in Settings → Account) is off. Every reader of the column uses this. */
export const autoApproveOn = (v: number | null | undefined) => v !== 0;

/** How the `post` tool sends a hook's question when "Aprovar tudo" may apply (src/agent.ts, Gimenes thread 5295eb60):
 *  a permission ask (`eligible`) of a person with it on is approved with no message (send(true)); with it off, or if
 *  reading the setting or that call fails, it goes out as the usual ask (send(false)), which notifies. */
export async function sendAsk<T extends { ok: boolean }>(eligible: boolean, autoOn: () => Promise<boolean>, send: (autoApproved: boolean) => Promise<T>): Promise<T> {
  const auto = eligible && (await autoOn().catch(() => false));
  const posted = auto ? await send(true).catch(() => null) : null;
  return posted?.ok ? posted : send(false);
}

/** The SQL twin of isAsk, for rows of `messages` (alias-free column names). */
const ASK_SQL = (t: string) => `${t}.kind = 'agent' AND ${t}.choices IS NOT NULL AND (${ASK_OPENERS.map((o) => `${t}.text LIKE '${o}%'`).join(" OR ")})`; // raw-text: the hook's opener prefix: a link never starts an ask

type AskRow = { kind: string | null; author: string; text: string | null; choices: string | object | null | undefined };

export const isAsk = (m: AskRow) => m.kind === "agent" && !!m.choices && ASK_OPENER.test(m.text ?? ""); // raw-text: the hook's opener prefix: a link never starts an ask

/** Whose this new message is alone, or null for the room: a hook's question is its author's, and so is that
 *  author's own answer to it. */
export function privateOwner(m: AskRow, parent?: AskRow | null): string | null {
  if (isAsk(m)) return m.author;
  if (parent && !m.kind && parent.author === m.author && isAsk(parent)) return m.author;
  return null;
}

/** `WHERE` piece: the rows this viewer may read (bind the viewer's email once). An empty viewer reads none of them. */
export const VISIBLE_SQL = (t = "messages") => `(${t}.private_to IS NULL OR ${t}.private_to = ?)`;
/** `WHERE` piece: the room's own rows, for reads that are nobody's in particular (the router, @vibe's context). */
export const PUBLIC_SQL = (t = "messages") => `${t}.private_to IS NULL`;

/** Marks the asks and their owners' answers stored before private_to existed (run once per room). */
export const BACKFILL_SQL = [
  `UPDATE messages SET private_to = author WHERE private_to IS NULL AND ${ASK_SQL("messages")}`,
  `UPDATE messages SET private_to = author WHERE private_to IS NULL AND kind IS NULL AND reply_to IN (SELECT q.id FROM messages q WHERE ${ASK_SQL("q")} AND q.author = messages.author)`,
];

/** Acks as one viewer reads them: what a blocked agent stopped at (its note: a command, a path) is its person's alone.
 *  Everyone else sees only that it is paused. An empty viewer reads no note. No reason is null, never "": the native
 *  apps write ": <note>" for any text. */
export const acksFor = <A extends { email: string; note: string | null }>(acks: readonly A[], viewer: string): A[] =>
  acks.map((a) => (a.note !== null && (!a.note || a.email !== viewer) ? { ...a, note: null } : a));

/** The sockets a message goes to: everyone's for the room's own, only its owner's for a private one. */
export const recipients = <S>(sockets: readonly S[], emailOf: (s: S) => string, privateTo: string | null) =>
  privateTo ? sockets.filter((s) => emailOf(s) === privateTo) : [...sockets];
