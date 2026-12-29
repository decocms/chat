// What is new, under the "Nova versão" row (Gui and Gimenes, thread d0c3fe39). The same notes as the desktop app's
// update card: decocms/chat-desktop's release-notes/<version>.json, passed on in the newest app release's `notes`
// (/auth/app, the same answer as /api/tray/latest). The web has no app version of its own, so "installed" is the
// newest version whose notes this browser already showed when its person reloaded (`SEEN`).
import type { AppRelease } from "../../../shared/schemas";
import { fetchAppRelease } from "../download/api";

type Note = NonNullable<AppRelease["notes"]>[number];

/** localStorage: the newest notes version this browser showed before a reload. */
const SEEN = "vb-release-notes-seen";
/** Lines in the row, at most (the desktop card's NOTES_MAX). */
const MAX = 3;

const parts = (v: string) => v.split(".").map((x) => Number(x) || 0);
const newer = (a: string, b: string) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

/** The desktop's `notes_between`: the lines of every version above `seen`, newest first, a repeated line once, at most
 *  3, in English when the page is (pt as the fallback). No `seen` (first time): the newest version only. */
export function linesAfter(
  notes: readonly Note[] | undefined,
  seen: string | null,
  lang: "pt" | "en",
): string[] {
  const sorted = [...(notes ?? [])].sort((a, b) =>
    newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0,
  );
  const picked = seen
    ? sorted.filter((n) => newer(n.version, seen))
    : sorted.slice(0, 1);
  const out: string[] = [];
  for (const n of picked)
    for (const line of lang === "en" && n.en.length ? n.en : n.pt)
      if (out.length < MAX && !out.includes(line)) out.push(line);
  return out;
}

const storage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** The lines to show now, the version to remember on reload and the newest app version (the row names it); no lines
 *  when the read fails or nothing is new. */
export async function loadReleaseLines(lang: "pt" | "en") {
  const release = await fetchAppRelease();
  const notes = release?.notes ?? [];
  const lines = linesAfter(notes, storage()?.getItem(SEEN) ?? null, lang);
  return {
    lines,
    newest: notes[0]?.version ?? null,
    version: release?.version ?? null,
  };
}

/** Before the reload: these notes were shown, so the next new version lists only what came after them. */
export function markReleaseNotesSeen(version: string | null) {
  if (!version) return;
  try {
    storage()?.setItem(SEEN, version);
  } catch {
    /* Full or blocked storage: the same lines can show again. */
  }
}

/** The guide menu's "Novidades": the newest version's notes, whatever this browser saw already (null when the read
 *  fails or there are none). A first step until the "O que há de novo" window (thread 1497d9bb) replaces it. */
export async function latestReleaseNotes(lang: "pt" | "en") {
  const release = await fetchAppRelease();
  const notes = [...(release?.notes ?? [])].sort((a, b) =>
    newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0,
  );
  const top = notes[0];
  if (!top) return null;
  return {
    version: top.version,
    lines: lang === "en" && top.en.length ? top.en : top.pt,
  };
}
