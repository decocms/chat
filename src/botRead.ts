// What a channel bot reads of a room (GET /bot/<id>/rooms/<room>/messages, src/channelBot.ts) when a member let it
// (room_agents.reads): what people and agents say in the open room. It is always less than what a member sees: no private
// line, no line for one person, no deleted one, no words of a call, none of the room's own notices, no thread that a
// person killed. A file is its name, type and size, and an author is a name and an opaque id, never an email.
import { channelBotId } from "../shared/channelBot";
import type { Message } from "../shared/room";
import type { BotLine } from "../shared/schemas";
import { WEBHOOK_KIND } from "../shared/webhookBot";
import { PUBLIC_SQL } from "./privateAsk";

/** `WHERE` piece on `messages`: the lines a bot reads. Every tag but `done` (an agent's answer) is on a notice of the
 *  room: a reminder, a presence line, a call's card or note. */
export const BOT_READS_SQL = `${PUBLIC_SQL()} AND for_who IS NULL AND deleted IS NULL AND coalesce(tag, 'done') = 'done' AND coalesce(kind, '') != 'transcript' AND thread NOT IN (SELECT id FROM epics WHERE killed IS NOT NULL)`;

/** The email of the person behind a line, who wrote it themself or with their agent; null for a bot, a webhook and
 *  @vibe. */
export const personOf = (author: string) =>
  author.includes("@") && !author.endsWith(".invalid") ? author : null;

/** A person as `users` has them. */
type Person = {
  email: string;
  name: string | null;
  handle: string | null;
  uid: string | null;
};
/** The people who wrote these lines themselves, by email. */
export async function readPeople(
  db: Pick<D1Database, "prepare">,
  lines: readonly Pick<Message, "author" | "kind">[],
): Promise<Map<string, Person>> {
  const emails = [...new Set(lines.flatMap((m) => (m.kind ? [] : [m.author])))];
  if (!emails.length) return new Map();
  const { results } = await db
    .prepare(
      `SELECT email, name, handle, uid FROM users WHERE email IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(emails))
    .all<Person>();
  return new Map(results.map((p) => [p.email, p]));
}

/** A person's name as a bot reads it: some people have their email there. */
const shownName = (p: Person | undefined) =>
  (p?.name?.includes("@") ? null : p?.name?.trim()) ||
  (p?.handle ? `@${p.handle}` : "member");

/** A line as a bot reads it. `text`: flat (mentions as `@tags`). */
export function botLine(
  m: Message,
  text: string,
  people: ReadonlyMap<string, Person>,
): BotLine {
  const bot = channelBotId(m.author);
  const person = people.get(m.author);
  const from: BotLine["from"] =
    bot || m.agent_kind === WEBHOOK_KIND
      ? {
          kind: "bot",
          id: bot ?? m.agent_id ?? null,
          name: m.agent_name ?? "bot",
        }
      : m.author === "ai"
        ? { kind: "agent", id: null, name: "vibe" }
        : m.kind === "agent"
          ? {
              kind: "agent",
              id: m.agent_id ?? null,
              name: m.agent_name ?? "agent",
            }
          : {
              kind: "person",
              id: person?.uid ?? null,
              name: shownName(person),
            };
  return {
    id: m.id,
    thread: m.thread,
    ts: m.ts,
    text,
    reply_to: m.reply_to ?? null,
    edited: m.edited ?? null,
    from,
    files: (m.files ?? []).map(({ name, type, size }) => ({
      name,
      type,
      size,
    })),
  };
}
