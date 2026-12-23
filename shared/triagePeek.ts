// What the triage's focus mode shows of a row (web/features/smart-inbox/TriageFocus.svelte), read by the server in one
// request (POST /api/smart-inbox/triage, Book.triagePeek): the thread doc's **Agora:** paragraph, the pull requests it
// names and its files. The thread itself comes apart, one thread at a time (POST /api/smart-inbox/triage/thread,
// Book.triageThread). Pure, so the Book and the tests read the same rules.

/** Rows in one request. */
export const TRIAGE_PEEK_MAX = 20;
/** The thread's preview: at least its last TRIAGE_THREAD_MIN messages, and all of the last TRIAGE_THREAD_RECENT_MS
 *  when there are more, up to TRIAGE_THREAD_MAX (docs/agents_deliberate_decisions.md, "Triage preview: how much"). */
export const TRIAGE_THREAD_MIN = 30;
export const TRIAGE_THREAD_RECENT_MS = 2 * 24 * 3600e3;
export const TRIAGE_THREAD_MAX = 80;
/** Pull requests and files of one thread. */
export const TRIAGE_PEEK_PRS = 6;
export const TRIAGE_PEEK_FILES = 6;
/** The summary is stale when the thread moved this long after the doc last changed. */
export const TRIAGE_STALE_MS = 6 * 3600e3;

/** The **Agora:** (or **Now:**) paragraph of a thread doc, without its label; null when there is none. */
export function agoraOf(doc: string): string | null {
  const lines = doc.split("\n");
  const at = lines.findIndex((l) =>
    /^\s*\*\*(?:Agora|Now)\s*:\s*\*\*|^\s*\*\*(?:Agora|Now)\*\*\s*:/i.test(l),
  );
  if (at < 0) return null;
  const out: string[] = [];
  for (let i = at; i < lines.length; i++) {
    const line = lines[i]!;
    if (i > at && (!line.trim() || /^\s*(?:#|```|[-*] |\d+\. )/.test(line)))
      break;
    out.push(line);
  }
  const text = out
    .join(" ")
    .replace(/^\s*\*\*(?:Agora|Now)\s*:?\s*\*\*\s*:?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return text || null;
}

/** The GitHub pull requests named in a text: owner/repo and number, by their full URL. */
export function prsOf(
  text: string,
): { url: string; repo: string; n: number }[] {
  const out: { url: string; repo: string; n: number }[] = [];
  for (const m of text.matchAll(
    /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/g,
  )) {
    const url = `https://github.com/${m[1]}/${m[2]}/pull/${m[3]}`;
    if (!out.some((p) => p.url === url))
      out.push({ url, repo: m[2]!, n: Number(m[3]) });
  }
  return out;
}

/** How many of a thread's newest messages (newest first, their `ts`) the preview shows: TRIAGE_THREAD_MIN, then more
 *  while they are newer than `since`, up to TRIAGE_THREAD_MAX. */
export function triageThreadCount(ts: readonly number[], since: number) {
  const top = Math.min(ts.length, TRIAGE_THREAD_MAX);
  let n = Math.min(top, TRIAGE_THREAD_MIN);
  while (n < top && ts[n]! >= since) n++;
  return n;
}
