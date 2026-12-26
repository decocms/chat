// Cmd+K actions and the two-key sequences that run them. COMMANDS is the only
// source of the keys: the palette and the keyboard both read it.
import type { IconName } from "../../lib/studio/icons";
import { fold } from "../home/model";
import { newThreadShortcut } from "./shortcut";

export type CommandId =
  | "inbox"
  | "settings"
  | "archived"
  | "newThread"
  | "newRoom"
  | "threadDone"
  | "threadTodo"
  | "threadReview";

export type CommandKeys =
  | { kind: "sequence"; sequence: readonly [string, string] }
  | { kind: "chord"; chord: string };

export type Command = {
  id: CommandId;
  /** Portuguese copy key; the palette translates it. */
  label: string;
  icon: IconName;
  /** Search words in Portuguese and English, including both names. */
  words: readonly string[];
  keys: CommandKeys;
  /** Shown and run only while a thread (not main) is open. */
  thread?: true;
};

export const COMMANDS: readonly Command[] = [
  {
    id: "inbox",
    label: "Ir para o Inbox",
    icon: "arrow-right",
    words: ["Ir para o Inbox", "Go to Inbox", "inbox"],
    keys: { kind: "sequence", sequence: ["g", "i"] },
  },
  {
    id: "settings",
    label: "Ir para as configurações",
    icon: "arrow-right",
    words: [
      "Ir para as configurações",
      "Go to settings",
      "configurações",
      "configuracoes",
      "settings",
      "config",
    ],
    keys: { kind: "sequence", sequence: ["g", "s"] },
  },
  {
    id: "archived",
    label: "Ir para as salas arquivadas",
    icon: "arrow-right",
    words: [
      "Ir para as salas arquivadas",
      "Go to archived rooms",
      "arquivadas",
      "archived",
      "arquivo",
      "archive",
    ],
    keys: { kind: "sequence", sequence: ["g", "a"] },
  },
  {
    id: "newThread",
    label: "Nova thread",
    icon: "plus",
    words: ["Nova thread", "New thread", "thread"],
    keys: { kind: "chord", chord: newThreadShortcut },
  },
  {
    id: "newRoom",
    label: "Nova sala",
    icon: "plus",
    words: ["Nova sala", "New room", "sala", "room"],
    keys: { kind: "sequence", sequence: ["n", "s"] },
  },
  {
    id: "threadDone",
    label: "Marcar como feita",
    icon: "check-circle",
    words: [
      "Marcar como feita",
      "Mark as done",
      "feita",
      "done",
      "concluída",
      "concluida",
    ],
    keys: { kind: "sequence", sequence: ["t", "f"] },
    thread: true,
  },
  {
    id: "threadTodo",
    label: "Marcar como a fazer",
    icon: "check-circle",
    words: ["Marcar como a fazer", "Mark as to do", "fazer", "todo"],
    keys: { kind: "sequence", sequence: ["t", "a"] },
    thread: true,
  },
  {
    id: "threadReview",
    label: "Marcar como em revisão",
    icon: "check-circle",
    words: [
      "Marcar como em revisão",
      "Mark as in review",
      "revisão",
      "revisao",
      "review",
    ],
    keys: { kind: "sequence", sequence: ["t", "r"] },
    thread: true,
  },
];

export const commandById = (id: CommandId) =>
  COMMANDS.find((command) => command.id === id)!;

/** Commands that the palette and the sequences may use now. */
export const availableCommands = (thread: boolean) =>
  COMMANDS.filter((command) => thread || !command.thread);

const wordsOf = (command: Command) =>
  command.words.flatMap((value) =>
    fold(value)
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );

const sequenceOf = (command: Command) =>
  command.keys.kind === "sequence" ? command.keys.sequence : null;

/** Empty query: every action, in COMMANDS order. `gi` or `g i` (and `ns` / `n s`):
 *  only that sequence. Other text: every typed word is the start of a word of
 *  the name or of the search words. Thread actions need an open thread. */
export function commandPicks(query: string, thread = false): Command[] {
  const pool = availableCommands(thread);
  const trimmed = query.trim();
  if (!trimmed) return [...pool];
  const folded = fold(trimmed);
  const compact = folded.replace(/\s+/g, "");
  const spaced = folded.replace(/\s+/g, " ");
  for (const command of pool) {
    const sequence = sequenceOf(command);
    if (!sequence) continue;
    const [first, second] = sequence;
    if (compact === first + second || spaced === `${first} ${second}`)
      return [command];
  }
  const typed = folded.split(/\s+/).filter(Boolean);
  return pool.filter((command) => {
    const words = wordsOf(command);
    return typed.every((word) => words.some((part) => part.startsWith(word)));
  });
}

const sequenceStarts = (commands: readonly Command[]) =>
  new Set(
    commands.flatMap((command) => {
      const sequence = sequenceOf(command);
      return sequence ? [sequence[0]] : [];
    }),
  );

const sequenceHit = (
  commands: readonly Command[],
  first: string,
  second: string,
) =>
  commands.find((command) => {
    const sequence = sequenceOf(command);
    return sequence?.[0] === first && sequence[1] === second;
  })?.id ?? null;

/** Holds the first key for `wait` ms and returns the command when the second
 *  key completes a sequence. A second key that completes nothing but is a
 *  valid first key starts a new sequence (`g n s` opens New room). */
export function createKeySequence(
  now: () => number = Date.now,
  wait = 1000,
  commands: () => readonly Command[] = () => COMMANDS,
) {
  let first: string | null = null;
  let at = 0;
  const push = (key: string): CommandId | null => {
    const letter = key.length === 1 ? key.toLowerCase() : "";
    if (!letter) {
      first = null;
      return null;
    }
    const pool = commands();
    const starts = sequenceStarts(pool);
    const time = now();
    if (first && time - at <= wait) {
      const hit = sequenceHit(pool, first, letter);
      if (hit) {
        first = null;
        return hit;
      }
      if (starts.has(letter)) {
        first = letter;
        at = time;
        return null;
      }
      first = null;
      return null;
    }
    if (starts.has(letter)) {
      first = letter;
      at = time;
      return null;
    }
    first = null;
    return null;
  };
  push.reset = () => {
    first = null;
  };
  return push;
}

/** Where the Actions group goes: after Recents when the field is empty, after
 *  rooms and DMs when there is text. SearchPalette and the session both use it. */
export function commandInsertIndex(
  query: string,
  groups: readonly string[],
): number {
  if (!query.trim()) {
    let index = 0;
    while (index < groups.length && groups[index] === "recent") index++;
    return index;
  }
  let index = 0;
  while (
    index < groups.length &&
    (groups[index] === "rooms" || groups[index] === "dms")
  )
    index++;
  return index;
}

export function withSearchCommands<T>(
  items: readonly T[],
  commands: readonly Command[],
  query: string,
  groupOf: (item: T) => string,
): Array<T | Command> {
  if (!commands.length) return [...items];
  const at = commandInsertIndex(query, items.map(groupOf));
  return [...items.slice(0, at), ...commands, ...items.slice(at)];
}
