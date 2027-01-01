import type { RoomSearchResult } from "../../../../shared/schemas";
import { matchesQuery, searchActive, type SearchFilter } from "../roomSearch";
import { isBot } from "../model";

/** A message that the search lists: one that the room has loaded, or one of the server's. */
export type Hit = {
  id: number;
  thread: string;
  author: string;
  ts: number;
  text: string;
  /** Written by the person's agent (kind "agent"), in their name. */
  kind?: string | null;
  via?: string | null;
  /** Its @name and kind when it posted (src/agentNames.ts); absent on older messages. */
  agent_name?: string | null;
  agent_kind?: string | null;
  agent_id?: string | null;
  deleted?: number | null;
  files?: readonly { name: string }[] | null;
};
/** The room's roster by agent id: each agent's own picture (its version). */
export type AgentPictures = Readonly<
  Record<string, { avatar?: number | null }>
>;
/** A thread of the room, found by its title. */
export type SearchThread = { id: string; title: string; at: number };
export type SearchWords = {
  t: (text: string, vars?: Record<string, string | number>) => string;
  name: (email: string) => string;
  ago: (ts: number) => string;
  avatarVersion: (email: string) => number | null | undefined;
};

export const serverHits = (result: RoomSearchResult): Hit[] =>
  result.messages.map((m) => ({
    id: m.id,
    thread: m.thread,
    author: m.author,
    ts: m.ts,
    text: m.snippet,
    kind: m.by_agent ? "agent" : null,
    via: m.via,
    agent_name: m.agent_name,
    agent_kind: m.agent_kind,
    agent_id: m.agent_id,
    files: m.files,
  }));

/** The threads whose title matches, the newest first. None with a person: a person has no titles. */
export const titlesOf = (
  threads: readonly SearchThread[],
  filter: SearchFilter,
) =>
  searchActive(filter) && filter.text.trim() && !filter.person
    ? threads
        .filter((thread) => matchesQuery(thread.title, filter.text))
        .sort((a, b) => b.at - a.at)
    : [];

/** The query's words marked in a line of the message. */
export function markedParts(value: string, q: string) {
  const words = q
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 1);
  if (!words.length) return [{ text: value, hit: false }];
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return value
    .split(new RegExp(`(${escaped.join("|")})`, "ig"))
    .filter(Boolean)
    .map((piece) => ({
      text: piece,
      hit: words.some((w) => w.toLowerCase() === piece.toLowerCase()),
    }));
}

/** What a row shows: the text, or the names of the files of a message without text. */
export const hitLine = (hit: Hit) =>
  hit.text || (hit.files ?? []).map((file) => file.name).join(", ");

export function hitName(vb: SearchWords, hit: Hit) {
  if (hit.author === "ai") return "chat";
  if (isBot(hit)) return hit.agent_name || vb.t("Webhook");
  return hit.kind === "agent"
    ? vb.t("{via} de {who}", {
        via: hit.agent_name || hit.via || "agent",
        who: vb.name(hit.author),
      })
    : vb.name(hit.author);
}

export function countText(vb: SearchWords, found: number, more: boolean) {
  if (more) return vb.t("{n}+ resultados", { n: found });
  return vb.t(found === 1 ? "1 resultado" : "{n} resultados", { n: found });
}

/** The empty line names the words of the server's last first page (`searched`), not the words typed since. */
export const nothingText = (vb: SearchWords, searched: SearchFilter) =>
  searchActive({ text: searched.text, person: "" })
    ? vb.t("Nada encontrado para “{q}”", { q: searched.text })
    : vb.t("Nada encontrado nesta sala");
