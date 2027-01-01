import type { ChatMessage } from "../../../app/chatTypes";
import type { MeData } from "../../../../shared/schemas";
import type { ApplicationLanguage } from "../../application/copy";
import { welcomeText, type WelcomeCopyKey } from "../copy";
import {
  AGENT_NAME,
  AI_NAME,
  historyOf,
  roomCards,
  type WelcomeLine,
  type WelcomeLive,
  type WelcomeProgress,
} from "../model";
import type { Company } from "./company.svelte";

/** What the guide's words are about: who you are, and your agent as it is now. */
export type Listener = {
  lang: ApplicationLanguage;
  me: MeData;
  progress: WelcomeProgress;
  live: WelcomeLive;
  /** When the conversation opened: its lines have the times from here on. */
  start: number;
};
/** The AI you said you use (Claude, ChatGPT) in what the guide says. */
const clientName = ({ pick }: WelcomeProgress) => (pick ? AI_NAME[pick] : "");
/** The tool it opens (Claude Code, Codex) on the card of a computer that has it. */
const toolName = ({ pick }: WelcomeProgress) => (pick ? AGENT_NAME[pick] : "");
const names = ({ me, progress, live }: Listener) => ({
  name: (me.name || me.email).split(/\s+/)[0] ?? "",
  client: clientName(progress),
  agent: live.online ?? progress.pick ?? "",
});

/** The words of a line; a card has none. */
export function lineText(
  item: WelcomeLine | undefined,
  listener: Listener,
): string {
  if (!item) return "";
  const { lang, progress, live } = listener;
  switch (item.kind) {
    case "guide":
      return welcomeText(lang, item.key, names(listener));
    case "you":
      return item.text;
    case "machine":
      return live.machine
        ? welcomeText(lang, "found", {
            client: toolName(progress),
            machine: live.machine.name,
          })
        : "";
    case "connect":
    case "prompt":
    case "rooms":
    case "org":
    case "how":
    case "create":
      return "";
    default: {
      const never: never = item;
      return never;
    }
  }
}

/** The chat's message number `i`: the guide is the app's own voice (chat, the room's built-in agent; @vibe before
 *  #1320), "you" is you. One second apart, so the chat groups one speaker's lines under one face and name. */
const messageAt = (
  start: number,
  i: number,
  author: string,
  text: string,
): ChatMessage => ({
  id: i + 1,
  thread: "main",
  ts: start + i * 1000,
  author,
  text,
});
/** The lines as the chat's messages; null for a card with no words. */
export const lineMessages = (
  lines: readonly WelcomeLine[],
  listener: Listener,
): (ChatMessage | null)[] =>
  lines.map((item, i) => {
    const text = lineText(item, listener);
    if (!text) return null;
    return messageAt(
      listener.start,
      i,
      item.kind === "you" ? listener.me.email : "ai",
      text,
    );
  });
/** The message before a line, for the chat's grouping: a card between two of the guide's lines keeps them one group. */
export const messageBefore = (
  messages: readonly (ChatMessage | null)[],
  i: number,
): ChatMessage | undefined => {
  for (let k = i - 1; k >= 0; k--) {
    const found = messages[k];
    if (found) return found;
  }
  return undefined;
};

export const HOW_KEYS = ["howThreads", "howDoc", "howMention"] as const;
/** The DM's history: what was said, without the cards (each card's outcome is a line already: your pick, "Pular por
 *  agora", your agent online, the room you made). */
export function historyMessages(
  lines: readonly WelcomeLine[],
  listener: Listener,
  company: Pick<Company, "open" | "joined">,
): ChatMessage[] {
  const { lang, me, progress, start } = listener;
  const say = (key: WelcomeCopyKey, vars?: Record<string, string | number>) =>
    welcomeText(lang, key, vars);
  const own = roomCards(me.books)
    .filter(
      (r) => !company.joined.includes(r.id) && r.id !== progress.created?.id,
    )
    .map((r) => r.title ?? "");
  const entered = (company.open ?? [])
    .filter((r) => company.joined.includes(r.id))
    .map((r) => r.title);
  return historyOf(lines, { rooms: own, joined: entered }).map((line, i) => {
    if (line.who === "you") return messageAt(start, i, me.email, line.text);
    return messageAt(
      start,
      i,
      "ai",
      line.key === "how"
        ? [say("how"), "", ...HOW_KEYS.map((key) => `- ${say(key)}`)].join("\n")
        : say(line.key, { ...names(listener), rooms: line.rooms ?? "" }),
    );
  });
}
