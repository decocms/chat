// The smart Inbox triage's look at its rows (POST /api/smart-inbox/triage, shared/triagePeek.ts): one call to each
// room's Book (Book.triagePeek) for all its rows, only rooms the person is in, then one D1 read for the names of the
// people who wrote. No model: the **Agora:** paragraph is read as the room's agents wrote it.
import type { TriagePeekResult } from "../shared/schemas";
import { TRIAGE_PEEK_MAX } from "../shared/triagePeek";
import type { Env } from "./index";
import { bookStub, isMember } from "./rooms";

export async function triagePeek(
  env: Env,
  email: string,
  items: readonly { book_id: string; thread: string }[],
): Promise<TriagePeekResult> {
  const byBook = new Map<string, string[]>();
  for (const { book_id, thread } of items.slice(0, TRIAGE_PEEK_MAX)) {
    const list = byBook.get(book_id) ?? [];
    if (!list.includes(thread)) list.push(thread);
    byBook.set(book_id, list);
  }
  const rooms = await Promise.all(
    [...byBook].map(async ([book, threads]) => {
      if (!(await isMember(env.DB, book, email))) return [];
      const peeks = await bookStub(env, book)
        .triagePeek(book, threads, email)
        .catch(() => []);
      return peeks.map((p) => ({ book, ...p }));
    }),
  );
  const all = rooms.flat();
  const emails = [
    ...new Set(
      all.flatMap((p) =>
        p.messages.map((m) => m.author).filter((a) => a.includes("@")),
      ),
    ),
  ];
  const people = emails.length
    ? (
        await env.DB.prepare(
          `SELECT email, name FROM users WHERE email IN (${emails.map(() => "?").join(",")})`,
        )
          .bind(...emails)
          .all<{ email: string; name: string | null }>()
      ).results
    : [];
  const names = new Map(people.map((p) => [p.email, p.name?.trim() || ""]));
  return {
    items: all.map((p) => ({
      book_id: p.book,
      thread: p.thread,
      summary: p.summary,
      summary_ts: p.summary_ts,
      last_ts: p.last_ts,
      stale: p.stale,
      prs: p.prs,
      files: p.files,
      messages: p.messages.map((m) => {
        const person = m.author.includes("@");
        return {
          id: m.id,
          name: person
            ? names.get(m.author) || m.author.split("@")[0]!
            : m.agent_name || (m.author === "ai" ? "chat" : m.author),
          ...(person ? { email: m.author } : {}),
          agent: !person && m.author !== "ai",
          ts: m.ts,
          text: m.text, // raw-text: already flattened and cut by Book.triagePeek (peekText)
        };
      }),
    })),
  };
}
