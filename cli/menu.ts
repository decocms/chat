/** An option row of a menu: `1. …`, with the cursor of Claude Code (`❯`) or of Codex (`›`) on the selected one. */
const OPTION = /^\s*([❯›]\s*)?\d\.\s+\S/;
export type Menu = { question: string; options: string[]; selected: number };
/** The server's limits on a question's choices (src/agent.ts choicesOf). */
const CHOICES = { min: 2, max: 8, length: 120 };
const OPTION_PREFIX = /^\s*([❯›]\s*)?\d\.\s+/;
/** The last line of OpenCode's question box: its keys. */
const OPENCODE_FOOT = /↑↓ select\s+enter submit\s+esc dismiss/;
/** OpenCode's question box: `┃` at the left, a description under each option, and its keys in the last line. Its cursor
 *  is a color, so no row shows it; a digit picks its option. "Type your own answer" needs text: it is left out.
 *  Null when the room can't ask it (CHOICES): its person answers in the terminal. A long label is cut, since the answer
 *  finds its option by the label; two labels that are the same after the cut are refused. */
function opencodeMenu(screen: string): Menu | null {
  const lines = screen.split("\n").map((l) => l.replace(/^\s*┃/, "").trimEnd());
  const foot = lines.map((l) => OPENCODE_FOOT.test(l)).lastIndexOf(true);
  const head = lines.slice(0, Math.max(foot, 0)).map((l) => l.trim()).lastIndexOf("Questions");
  if (head < 0) return null;
  const box = lines.slice(head + 1, foot);
  const first = box.findIndex((l) => /^\s*1\.\s+\S/.test(l));
  if (first < 0) return null;
  const options = box
    .slice(first)
    .filter((l) => /^\s*\d\.\s+\S/.test(l))
    .map((l) => l.replace(OPTION_PREFIX, "").trim())
    .filter((o) => o !== "Type your own answer")
    .map((o) => (o.length > CHOICES.length ? `${o.slice(0, CHOICES.length - 1)}…` : o));
  const question = box.slice(0, first).join(" ").replace(/\s+/g, " ").trim().slice(0, 400);
  const fits = options.length >= CHOICES.min && options.length <= CHOICES.max && new Set(options).size === options.length;
  return question && fits ? { question, options, selected: 0 } : null;
}
/** A menu at the foot of an agent's screen (Claude Code, Codex or OpenCode): the question above the options, the options, and the
 *  index of the option that the cursor is on (0 when no row shows the cursor). */
export function menuOf(screen: string): Menu | null {
  const opencode = opencodeMenu(screen);
  if (opencode) return opencode;
  const lines = screen.split("\n").map((l) => l.replace(/\s+$/, ""));
  let last = -1;
  for (let i = lines.length - 1; i >= 0; i--) if (OPTION.test(lines[i])) { last = i; break; }
  if (last < 0) return null;
  // A box that the room can't ask, below a list in a message: that list is not the question.
  if (lines.slice(last).some((l) => OPENCODE_FOOT.test(l))) return null;
  let first = last;
  while (first > 0 && OPTION.test(lines[first - 1])) first--;
  const rows = lines.slice(first, last + 1);
  const options = rows.map((l) => l.replace(OPTION_PREFIX, "").trim());
  if (options.length < 2 || options.length > 9) return null;
  // The question: the text lines above the options, up to a rule (─ ╌) or a blank gap, read top-down.
  const above: string[] = [];
  for (let i = first - 1; i >= 0 && above.length < 4; i--) {
    const l = lines[i].trim();
    if (/^[╌┄\-]{6,}$/.test(l)) continue; // a dashed rule inside the question box
    if (/^[─━═]{6,}$/.test(l)) { if (above.length) break; else continue; }
    if (!l) { if (above.length) break; else continue; }
    above.unshift(l);
  }
  const question = above.join(" ").replace(/\s+/g, " ").slice(0, 400);
  const selected = Math.max(0, rows.findIndex((l) => /^\s*[❯›]/.test(l)));
  return question ? { question, options, selected } : null;
}

/** The last lines a terminal shows, for its person: what an agent's client waited at when the runner gave up opening it
 *  (the app shows it under the switch's reason). Box rules and blank lines out, at most 300 characters. */
export function screenTail(screen: string): string {
  const lines = screen
    .split("\n")
    .map((l) => l.replace(/[│┃╭╮╰╯]/g, "").trim())
    .filter((l) => l && !/^[─━═╌┄\-]+$/.test(l));
  return lines.slice(-6).join(" / ").slice(-300);
}
