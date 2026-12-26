import type { IconName } from "../../lib/studio/icons";
import { epicStatus } from "../../../shared/epicStatus";
import type { Epic } from "../../../shared/room";
import { fold } from "./model";

/** A recipe writes a ready request in the field. An action changes the open thread. */
export type CommandKind = "recipe" | "action";

export type ThreadStatus = "todo" | "doing" | "review" | "done";

export type RecipeCommand = {
  id: "summary" | "pending";
  kind: "recipe";
  /** What you type after the "/", in each language. */
  pt: string;
  en: string;
};

export type ActionCommand = {
  id: ThreadStatus;
  kind: "action";
  pt: string;
  en: string;
  status: ThreadStatus;
};

export type Command = RecipeCommand | ActionCommand;

/** One icon for each kind of / command. */
export const COMMAND_KIND_ICON: Record<CommandKind, IconName> = {
  recipe: "stars-01",
  action: "flag-01",
};

/** The / menu of the room's composer, in the order it shows. */
export const COMMANDS: readonly Command[] = [
  { id: "summary", kind: "recipe", pt: "resumir", en: "summary" },
  { id: "pending", kind: "recipe", pt: "pendencias", en: "pending" },
  { id: "todo", kind: "action", pt: "afazer", en: "todo", status: "todo" },
  {
    id: "doing",
    kind: "action",
    pt: "fazendo",
    en: "doing",
    status: "doing",
  },
  {
    id: "review",
    kind: "action",
    pt: "revisao",
    en: "review",
    status: "review",
  },
  { id: "done", kind: "action", pt: "feita", en: "done", status: "done" },
];

/** Where the / menu is open: the main thread, or one epic and its status. */
export type CommandScope = {
  thread: string;
  status?: ThreadStatus;
};

/** The status a / action can set, from the epic the composer is in. */
export function threadCommandStatus(
  epic: Pick<Epic, "status" | "done"> | undefined,
): ThreadStatus | undefined {
  if (!epic) return undefined;
  const status = epicStatus(epic);
  return status === "dismissed" ? "done" : status;
}

/** The Portuguese `t()` key of a slash row. */
export function commandTitle(command: Command): string {
  if (command.kind === "recipe")
    return command.id === "summary"
      ? "Resumir a conversa"
      : "Listar pendências";
  if (command.status === "todo") return "A fazer";
  if (command.status === "doing") return "Fazendo";
  if (command.status === "review") return "Em revisão";
  return "Marcar como feita";
}

const inScope = (command: Command, scope: CommandScope | undefined) => {
  if (command.kind === "recipe") return true;
  // Status commands belong to a thread. The main chat and the call have no epic.
  if (!scope || scope.thread === "main" || !scope.status) return false;
  // The status the thread already has is not a command.
  return command.status !== scope.status;
};

/** `/res` at the start of the draft: the commands it names, and where it ends. Null: no menu. */
export function commandPicks(
  text: string,
  caret: number,
  lang: "pt" | "en",
  scope?: CommandScope,
) {
  const match = /^\/([\p{L}\p{M}\p{N}-]*)$/u.exec(text.slice(0, caret));
  // The caret inside a word or a path ("/us|r/bin") is not a command.
  if (!match || /^\S/.test(text.slice(caret))) return null;
  const query = fold(match[1]);
  // Letters that fold to nothing (Cyrillic, CJK) name no command.
  if (match[1] && !query) return null;
  const pool = COMMANDS.filter((command) => inScope(command, scope));
  const named = (name: "pt" | "en") =>
    pool.filter((command) => command[name].startsWith(query));
  const mine = named(lang);
  // The other language's name only when yours finds nothing.
  const items = mine.length ? mine : named(lang === "pt" ? "en" : "pt");
  return items.length ? { end: caret, items } : null;
}
