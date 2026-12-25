import { writable } from "svelte/store";
import type { IconName } from "../../lib/studio/icons";

export type BlockId = "text" | "title" | "subtitle" | "list" | "quote" | "code";

export type BlockCommand = {
  id: BlockId;
  key: string;
  icon: IconName;
};

export const BLOCK_COMMANDS: BlockCommand[] = [
  { id: "text", key: "Texto", icon: "align-left" },
  { id: "title", key: "Título", icon: "heading-01" },
  { id: "subtitle", key: "Subtítulo", icon: "heading-02" },
  { id: "list", key: "Lista", icon: "list" },
  { id: "quote", key: "Citação", icon: "left-indent-01" },
  { id: "code", key: "Código", icon: "code-02" },
];

export type SelectBarState = {
  open: boolean;
  kind: BlockId | null;
  left: number;
  top: number;
  bottom: number;
};

const CLOSED: SelectBarState = {
  open: false,
  kind: null,
  left: 0,
  top: 0,
  bottom: 0,
};

export const selectBar = writable<SelectBarState>(CLOSED);

export function closeSelect() {
  selectBar.set(CLOSED);
}

let apply: ((id: BlockId) => void) | undefined;

export function bindSelectApply(fn: (id: BlockId) => void) {
  apply = fn;
  return () => {
    if (apply === fn) apply = undefined;
  };
}

export function chooseBlock(id: BlockId) {
  apply?.(id);
}

const HEADING = /^(\s*)(#{1,6})\s+/;
const LIST = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;
const QUOTE = /^(\s*)>\s?/;

export function lineKind(line: string): BlockId | null {
  if (!line.trim()) return null;
  if (HEADING.test(line)) {
    const marks = HEADING.exec(line)![2]!;
    if (marks === "#") return "title";
    if (marks === "##") return "subtitle";
    return null;
  }
  if (LIST.test(line)) return "list";
  if (QUOTE.test(line)) return "quote";
  return "text";
}

export function stripLine(line: string): { indent: string; body: string } {
  const heading = HEADING.exec(line);
  if (heading)
    return { indent: heading[1]!, body: line.slice(heading[0].length) };
  const list = LIST.exec(line);
  if (list) return { indent: list[1]!, body: line.slice(list[0].length) };
  const quote = QUOTE.exec(line);
  if (quote) return { indent: quote[1]!, body: line.slice(quote[0].length) };
  const indent = /^(\s*)/.exec(line)![1]!;
  return { indent, body: line.slice(indent.length) };
}

export function applyBlock(line: string, id: BlockId): string {
  if (!line.trim() || id === "code") return line;
  const { indent, body } = stripLine(line);
  if (id === "text") return indent + body;
  if (id === "title") return indent + "# " + body;
  if (id === "subtitle") return indent + "## " + body;
  if (id === "list") return indent + "- " + body;
  return indent + "> " + body;
}

export function sharedKind(lines: string[]): BlockId | null {
  const kinds = lines.map(lineKind).filter((kind) => kind !== null);
  if (!kinds.length) return null;
  return kinds.every((kind) => kind === kinds[0]) ? kinds[0]! : null;
}

/** Transform the selected Markdown. Code wraps the whole selection. */
export function transformSelection(text: string, id: BlockId): string {
  if (id === "code") {
    const trimmed = text.replace(/^\n+|\n+$/g, "");
    if (/^```[\s\S]*```$/.test(trimmed))
      return trimmed.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "");
    return "```\n" + text + "\n```";
  }
  return text
    .split("\n")
    .map((line) => applyBlock(line, id))
    .join("\n");
}
