import { writable } from "svelte/store";
import type { IconName } from "../../lib/studio/icons";

export type SlashId =
  "title" | "subtitle" | "list" | "quote" | "table" | "code" | "diagram";

export type SlashCommand = {
  id: SlashId;
  key: string;
  icon: IconName;
  text: string;
  cursor: number;
};

const TABLE = "|  |  |\n| --- | --- |\n|  |  |";
const CODE = "```\n\n```";
const DIAGRAM = "```mermaid\ngraph TD\n  A-->B\n```";

export const SLASH_COMMANDS: SlashCommand[] = [
  { id: "title", key: "Título", icon: "heading-01", text: "# ", cursor: 2 },
  {
    id: "subtitle",
    key: "Subtítulo",
    icon: "heading-02",
    text: "## ",
    cursor: 3,
  },
  { id: "list", key: "Lista", icon: "list", text: "- ", cursor: 2 },
  {
    id: "quote",
    key: "Citação",
    icon: "left-indent-01",
    text: "> ",
    cursor: 2,
  },
  { id: "table", key: "Tabela", icon: "table", text: TABLE, cursor: 2 },
  { id: "code", key: "Código", icon: "code-02", text: CODE, cursor: 4 },
  {
    id: "diagram",
    key: "Diagrama",
    icon: "dataflow-03",
    text: DIAGRAM,
    cursor: DIAGRAM.indexOf("graph"),
  },
];

const ENGLISH: Record<SlashId, string> = {
  title: "Title",
  subtitle: "Subtitle",
  list: "List",
  quote: "Quote",
  table: "Table",
  code: "Code",
  diagram: "Diagram",
};

export type SlashMenuState = {
  open: boolean;
  ids: SlashId[];
  index: number;
  query: string;
  left: number;
  top: number;
  bottom: number;
};

const CLOSED: SlashMenuState = {
  open: false,
  ids: [],
  index: 0,
  query: "",
  left: 0,
  top: 0,
  bottom: 0,
};

export const slashMenu = writable<SlashMenuState>(CLOSED);

export function closeSlash() {
  slashMenu.set(CLOSED);
}

let apply: ((id: SlashId) => void) | undefined;
let dismiss: (() => void) | undefined;

export function bindSlashApply(fn: (id: SlashId) => void) {
  apply = fn;
  return () => {
    if (apply === fn) apply = undefined;
  };
}

export function bindSlashDismiss(fn: () => void) {
  dismiss = fn;
  return () => {
    if (dismiss === fn) dismiss = undefined;
  };
}

/** Close the menu and end the `/` session, so a later caret move does not reopen it. */
export function dismissSlash() {
  dismiss?.();
  closeSlash();
}

export function chooseSlash(id: SlashId) {
  apply?.(id);
}

export function slashCommand(id: SlashId) {
  return SLASH_COMMANDS.find((command) => command.id === id)!;
}

export function fold(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** `/` after only spaces, from the start of the line to `col`. */
export function slashRange(
  line: string,
  col: number,
): { from: number; query: string } | null {
  const match = /^( *)\/(.*)$/.exec(line.slice(0, col));
  if (!match) return null;
  return { from: match[1]!.length, query: match[2]! };
}

function starts(text: string, query: string) {
  return fold(text).startsWith(query);
}

export function filterSlash(query: string): SlashId[] {
  const q = fold(query);
  return SLASH_COMMANDS.filter((command) => {
    if (!q) return true;
    return (
      starts(command.id, q) ||
      starts(command.key, q) ||
      starts(ENGLISH[command.id], q)
    );
  }).map((command) => command.id);
}

export function slashInsert(id: SlashId) {
  const command = slashCommand(id);
  return { text: command.text, cursor: command.cursor };
}

/** Replace `/query` on the line. Used by tests; the editor does the same in one transaction. */
export function applySlash(
  line: string,
  col: number,
  id: SlashId,
): { text: string; cursor: number } | null {
  const found = slashRange(line, col);
  if (!found) return null;
  const insert = slashInsert(id);
  return {
    text: line.slice(0, found.from) + insert.text + line.slice(col),
    cursor: found.from + insert.cursor,
  };
}
