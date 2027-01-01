// Stored messages stay unknown until projected. Never guess authors or file
// version metadata to make corrupt rows look valid.
import * as z from "zod/mini";
import {
  AttachmentSchema,
  MessageSchema,
  MessageRefsSchema,
  VoiceSchema,
  type Attachment,
  type Message,
} from "../shared/room";
import { cardOf, type Card } from "../shared/card";
import type { MessageRefs } from "../shared/refs";
import { sentViaOf } from "../shared/sentVia";
import { record } from "../shared/validation";
import { moveWords } from "../shared/voiceWords";
import type { StoredIssue } from "./bookStored";
const ignore: StoredIssue = () => {};
function json(raw: unknown, kind: string, issue: StoredIssue): unknown {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string") {
    issue(kind);
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    issue(kind);
    return null;
  }
}
const Choices = z.catchall(
  z.object({
    options: z.array(z.string()),
    multi: z.optional(z.nullable(z.boolean())),
    closed: z.optional(z.nullable(z.union([z.boolean(), z.string()]))),
  }),
  z.json(),
);
export function storedChoices(raw: unknown, issue: StoredIssue = ignore) {
  const value = json(raw, "choices-json", issue);
  if (value == null) return null;
  const parsed = Choices.safeParse(value);
  if (parsed.success) return parsed.data;
  issue("choices");
  return null;
}
/** JSON-safe extensions are recursive, while the DO RPC type mapper must stay
 * finite. Only the string crosses that internal boundary; MCP restores the
 * existing public object after the RPC response has arrived. */
export function agentMessageFromWire<T extends { choices_wire?: string }>(
  message: T,
) {
  const { choices_wire, ...rest } = message;
  return {
    ...rest,
    choices: choices_wire
      ? (storedChoices(choices_wire) ?? undefined)
      : undefined,
  };
}
export function storedCard(
  raw: unknown,
  room: string,
  issue: StoredIssue = ignore,
): Card | null {
  if (typeof raw === "string" && raw.length > 1_000_000) {
    issue("card-large");
    return null;
  }
  const value = json(raw, "card-json", issue);
  if (value == null) return null;
  try {
    return cardOf(value, room);
  } catch {
    issue("card");
    return null;
  }
}
function wire(raw: unknown, valid: unknown): string | null | undefined {
  return raw === undefined
    ? undefined
    : raw === ""
      ? ""
      : typeof raw === "string" && valid
        ? raw
        : null;
}
export function storedAttachments(
  raw: unknown,
  resolve?: (id: string) => Attachment | undefined,
  issue: StoredIssue = ignore,
): Attachment[] {
  const value = json(raw, "message-files-json", issue);
  if (value == null) return [];
  if (!Array.isArray(value)) {
    issue("message-files");
    return [];
  }
  const values: unknown[] = value;
  return values.flatMap((item) => {
    let parsed = AttachmentSchema.safeParse(item);
    if (!parsed.success && record(item) && typeof item.id === "string") {
      const known = resolve?.(item.id),
        combined: Record<string, unknown> = { ...known, ...item };
      // Only metadata for this exact canonical ID can fill absent old fields.
      for (const key of ["name", "type", "size", "author", "ts"] as const)
        if (combined[key] == null && known) combined[key] = known[key];
      if (combined.embed === null) delete combined.embed;
      parsed = AttachmentSchema.safeParse(combined);
    }
    if (parsed.success) return [parsed.data];
    issue("message-file");
    return [];
  });
}
/** A message's files after its text changed from `from` to `to`: a voice message's word times follow the text, or go. The
 *  rest of the stored rows stays as it is. None when no word time is stored. */
export function editedVoice(
  raw: string | null,
  from: string,
  to: string,
): { files: string; words: number[] } | undefined {
  const files = json(raw, "message-files-json", ignore);
  if (!Array.isArray(files)) return;
  let words: number[] | undefined;
  const next = (files as unknown[]).map((file) => {
    const voice = record(file) && VoiceSchema.safeParse(file.voice);
    if (!voice || !voice.success || !voice.data.words) return file;
    const { words: old, ...sound } = voice.data,
      moved = moveWords(old, from, to);
    words = moved ?? [];
    return { ...file, voice: moved ? { ...sound, words: moved } : sound };
  });
  return words && { files: JSON.stringify(next), words };
}
const Ref = z.pick(AttachmentSchema, { id: true, name: true, embed: true });
export function storedFileRefs(raw: unknown, issue: StoredIssue = ignore) {
  const value = json(raw, "file-refs-json", issue);
  if (value == null) return [];
  if (!Array.isArray(value)) {
    issue("file-refs");
    return [];
  }
  const values: unknown[] = value;
  return values.flatMap((item) => {
    const parsed = Ref.safeParse(item);
    if (parsed.success) return [parsed.data];
    issue("file-ref");
    return [];
  });
}
const BaseMessage = z.omit(MessageSchema, {
  files: true,
  choices: true,
  card: true,
  reactions: true,
  refs: true,
});
/** messages.refs (refs plan, item 5): JSON MessageRefs, or nothing. On a private message (private_to: someone's own
 *  ask) the people it names are left out, so who an ask mentions reaches no one else's reader (refs plan, revision
 *  10). */
export function storedRefs(
  raw: unknown,
  privateTo?: unknown,
): MessageRefs | undefined {
  if (typeof raw !== "string" || !raw) return undefined;
  try {
    const parsed = MessageRefsSchema.safeParse(JSON.parse(raw));
    // None found: nothing on the wire (most messages).
    if (
      !parsed.success ||
      (!parsed.data.people.length &&
        !parsed.data.agents.length &&
        !parsed.data.unresolved.length &&
        !parsed.data.room)
    )
      return undefined;
    return privateTo ? { ...parsed.data, people: [] } : parsed.data;
  } catch {
    return undefined;
  }
}
/** messages.reactions: JSON {emoji: [who]}; anything malformed or empty reads as none. */
export function storedReactions(
  raw: unknown,
): Record<string, string[]> | undefined {
  if (typeof raw !== "string" || !raw) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value))
      return undefined;
    const out: Record<string, string[]> = {};
    for (const [emoji, who] of Object.entries(value))
      if (
        Array.isArray(who) &&
        who.length &&
        who.every((w) => typeof w === "string")
      )
        out[emoji] = who as string[];
    return Object.keys(out).length ? out : undefined;
  } catch {
    return undefined;
  }
}
export function storedMessageRows(
  rows: readonly unknown[],
  room: string,
  resolve?: (id: string) => Attachment | undefined,
  issue: StoredIssue = ignore,
): Message[] {
  return rows.flatMap((row) => {
    if (!record(row)) {
      issue("message-row");
      return [];
    }
    // SQLite's scalar subquery returns 1 or NULL; the browser contract is boolean.
    const answersAsk =
      row.answers_ask === 1
        ? true
        : row.answers_ask === 0
          ? false
          : row.answers_ask === null
            ? undefined
            : row.answers_ask;
    const base = BaseMessage.safeParse({
      ...row,
      text: row.text ?? "", // raw-text: the stored projection (the room's wire, rendered as markdown)
      answers_ask: answersAsk,
      quiet: row.quiet_line === 1 ? true : row.quiet,
      agent_name:
        typeof row.agent_name === "string" && row.agent_name
          ? row.agent_name
          : undefined,
      agent_kind:
        typeof row.agent_kind === "string" && row.agent_kind
          ? row.agent_kind
          : undefined,
      shipped: row.shipped === 1 || row.shipped === true ? true : undefined,
      agent_id:
        typeof row.agent_id === "string" && row.agent_id
          ? row.agent_id
          : undefined,
      // Only when set: a null on every message is bytes on every room open.
      sent_via: sentViaOf(row.sent_via) ?? undefined,
    });
    if (
      !base.success ||
      !Number.isSafeInteger(base.data.id) ||
      base.data.id < 1 ||
      Math.abs(base.data.ts) > 8.64e15
    ) {
      issue("message-row");
      return [];
    }
    const card = storedCard(row.card, room, issue);
    // The over-budget branch exposes escaped original text.
    // Keep the opaque string without parsing it into agent card logic.
    const cardWire =
      typeof row.card === "string" && row.card.length > 1_000_000
        ? row.card
        : wire(row.card, card);
    // client_id only when set: a null on every message is bytes on every room open.
    const { client_id, ...fields } = base.data;
    return [
      {
        ...fields,
        ...(client_id ? { client_id } : {}),
        poll: base.data.poll ?? null,
        kind: base.data.kind ?? null,
        files: storedAttachments(row.files, resolve, issue),
        choices: wire(row.choices, storedChoices(row.choices, issue)),
        card: cardWire,
        ...((refs) => (refs ? { refs } : {}))(
          storedRefs(row.refs, row.private_to),
        ),
        ...(storedReactions(row.reactions)
          ? { reactions: storedReactions(row.reactions) }
          : {}),
      },
    ];
  });
}
const Quote = z.object({
  id: z.number(),
  author: z.string(),
  text: z.optional(z.nullable(z.string())),
});
export function storedQuote(row: unknown, issue: StoredIssue = ignore) {
  const parsed = Quote.safeParse(row);
  if (
    !parsed.success ||
    !Number.isSafeInteger(parsed.data.id) ||
    parsed.data.id < 1
  ) {
    issue("quote-row");
    return null;
  }
  return {
    ...parsed.data,
    text: parsed.data.text ?? "", // raw-text: the stored quote row; Book.quotes flattens it
    files:
      record(row) && row.files
        ? storedFileRefs(row.files, issue).map((file) => file.name)
        : undefined,
  };
}
export const AccessRequested = z.object({
  who: z.string().check(z.minLength(1)),
  name: z.optional(z.nullable(z.string())),
});
