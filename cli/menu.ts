/** An option row of a menu: `1. …`, with the cursor of Claude Code (`❯`) or of Codex (`›`) on the selected one. */
const OPTION = /^\s*([❯›]\s*)?\d\.\s+\S/;
const OPTION_PREFIX = /^\s*([❯›]\s*)?\d\.\s+/;

/** The startup dialog requires the person to review hooks in Codex. */
export function isCodexHookReview(screen: string, wasReviewing = false): boolean {
  const lines = screen.trimEnd().split("\n");
  if (lines.at(-1)?.startsWith("[hc]")) lines.pop();
  const footer = lines.at(-1)?.trim() ?? "";
  if (wasReviewing && (
    (footer.endsWith("esc close") && /^\s*Lifecycle hooks from config and enabled plugins\.\s*$/m.test(screen)) ||
    (footer.endsWith("esc back") && /^\s*(?:\d+ hooks? needs? review before (?:it|they) can run\.|Turn hooks on or off\. Your changes are saved automatically\.)\s*$/m.test(screen))
  )) return true;
  if (!/^enter confirm\s*·\s*esc skip$/.test(footer)) return false;
  const menu = menuOf(screen);
  return !!menu && /^Hooks need review\b/.test(menu.question) &&
    menu.options.includes("Review hooks") &&
    menu.options.some((option) => option.startsWith("Continue without trusting"));
}
/** A menu at the foot of an agent's screen (Claude Code or Codex): the question above the options, the options, and the
 *  index of the option that the cursor is on (0 when no row shows the cursor). */
export function menuOf(screen: string): { question: string; options: string[]; selected: number } | null {
  const lines = screen.split("\n").map((l) => l.replace(/\s+$/, ""));
  let last = -1;
  for (let i = lines.length - 1; i >= 0; i--) if (OPTION.test(lines[i])) { last = i; break; }
  if (last < 0) return null;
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
