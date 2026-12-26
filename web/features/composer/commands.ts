import { fold } from "./model";

export type Command = {
  id: "summary" | "pending";
  /** What you type after the "/", in each language. */
  pt: string;
  en: string;
};

/** The / menu of the room's composer, in the order it shows. */
export const COMMANDS: readonly Command[] = [
  { id: "summary", pt: "resumir", en: "summary" },
  { id: "pending", pt: "pendencias", en: "pending" },
];

/** `/res` at the start of the draft: the commands it names, and where it ends. Null: no menu. */
export function commandPicks(text: string, caret: number, lang: "pt" | "en") {
  const match = /^\/([\p{L}\p{M}\p{N}-]*)$/u.exec(text.slice(0, caret));
  // The caret inside a word or a path ("/us|r/bin") is not a command.
  if (!match || /^\S/.test(text.slice(caret))) return null;
  const query = fold(match[1]);
  // Letters that fold to nothing (Cyrillic, CJK) name no command.
  if (match[1] && !query) return null;
  const named = (name: "pt" | "en") =>
    COMMANDS.filter((command) => command[name].startsWith(query));
  const mine = named(lang);
  // The other language's name only when yours finds nothing.
  const items = mine.length ? mine : named(lang === "pt" ? "en" : "pt");
  return items.length ? { end: caret, items } : null;
}
