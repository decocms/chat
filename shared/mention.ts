// Who an @tag names, the same rule in the app (highlight, picker), the server (notifications, mention emails) and
// read_room. Names repeat (two "Rafael"s are fine); the @handle is each person's own (users.handle, unique, set in
// Settings › Profile), so the picker always inserts it and a picked mention reaches exactly that person.
import { AGENT_HANDLE } from "./agentNames";

/** Lowercase, accents stripped, only what an @tag can hold. NFKC first, so a full-width `＠ｄｅｘ` is `dex`. */
export const foldHandle = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9._-]/g, "");

/** The form two @handles are compared in for uniqueness (one namespace for people and channel bots, src/handles.ts):
 *  foldHandle, then `.` and `_` read as `-`, runs of `-` as one, and no `-` at the ends. `dex.silva`, `dex_silva` and
 *  `Dex-Silva` are one key. Only for the uniqueness check: a mention still resolves by foldHandle. */
export const handleKey = (value: string) =>
  foldHandle(value)
    .replace(/[._]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

/** Words no person or bot may take as an @handle: the room's own tags (@room, @sala, @todos, and what webhooks read
 *  as everyone), @vibe and its aliases, the agents' names, and names that read as the product or its staff. Compared
 *  by handleKey. A person who already has one keeps it (the audit lists them); a new one is refused. */
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  "room",
  "sala",
  "todos",
  "all",
  "everyone",
  "here",
  "chat",
  "vibe",
  "ai",
  "bot",
  "webhook",
  "deco",
  "decochat",
  "deco-chat",
  "admin",
  "suporte",
  "support",
  "system",
  "sistema",
  "me",
  "eu",
]);
/** A reserved @handle: one of RESERVED_HANDLES, or an agent's name (`claude`, `codex-2`, shared/agentNames.ts). */
export const reservedHandle = (value: string) => {
  const key = handleKey(value);
  return RESERVED_HANDLES.has(key) || AGENT_HANDLE.test(key);
};

export type MentionPeople = {
  members: readonly string[];
  /** email → full name */
  names?: Readonly<Record<string, string>> | null;
  /** email → @handle */
  handles?: Readonly<Record<string, string>> | null;
};

const local = (email: string) => email.split("@")[0] ?? "";
/** Strongest first: the @handle, the email before the @, then the first name or the email's first token. */
const TIERS: ((email: string, people: MentionPeople) => string[])[] = [
  (email, people) => [people.handles?.[email] ?? ""],
  (email) => [local(email)],
  (email, people) => [
    (people.names?.[email] ?? "").split(/\s+/)[0] ?? "",
    local(email).split(/[._+-]/)[0] ?? "",
  ],
];

/** The member an @tag names, or null: no one, or two people at the same strength (two Rafaels typed as @rafael
 *  reach no one; the picker offers each by name and inserts their @handle). `tiers`: only these strengths, [from, to)
 *  of TIERS (shared/refs/resolve.ts resolveTag reads the @handle, then the agents, then the rest). */
export function mentionWho(
  tag: string,
  people: MentionPeople,
  tiers: { from?: number; to?: number } = {},
): string | null {
  const key = foldHandle(tag);
  if (!key) return null;
  for (const tier of TIERS.slice(tiers.from ?? 0, tiers.to)) {
    const hits = people.members.filter((email) =>
      tier(email, people).map(foldHandle).filter(Boolean).includes(key),
    );
    if (hits.length === 1) return hits[0]!;
    if (hits.length > 1) return null;
  }
  return null;
}

/** What a picked mention inserts: the person's @handle, else their first name, else the email's local part or its
 *  first token, the first of these that reaches only them. */
export function mentionHandle(email: string, people: MentionPeople): string {
  const candidates = [
    people.handles?.[email] ?? "",
    (people.names?.[email] ?? "").split(/\s+/)[0] ?? "",
    local(email),
    local(email).split(/[._+-]/)[0] ?? "",
  ]
    .map(foldHandle)
    .filter(Boolean);
  return (
    candidates.find((tag) => mentionWho(tag, people) === email) ??
    foldHandle(local(email))
  );
}
