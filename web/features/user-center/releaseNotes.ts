// What is new, in the "O que há de novo" dialog that the "Nova versão" row opens (Pam, thread 1497d9bb; before: 1-3 lines
// under the row, Gui and Gimenes, thread d0c3fe39). The same notes as the desktop app's
// update card: decocms/chat-desktop's release-notes/<version>.json, passed on in the newest app release's `notes`
// (/auth/app, the same answer as /api/tray/latest). The web has no app version of its own, so "installed" is the
// newest version whose notes this browser already showed when its person reloaded (`SEEN`).
import type { AppRelease } from "../../../shared/schemas";
import { fetchAppRelease } from "../download/api";

type Note = NonNullable<AppRelease["notes"]>[number];

/** localStorage: the newest notes version this browser showed before a reload. */
const SEEN = "vb-release-notes-seen";
/** Items in the "O que há de novo" dialog, at most (the list scrolls inside the dialog past its height). */
const MAX = 12;

const parts = (v: string) => v.split(".").map((x) => Number(x) || 0);
const newer = (a: string, b: string) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

/** One thing that is new: its line and, when the notes have one, its sentence. */
export type ReleaseItem = { title: string; desc: string };

/** The desktop's `notes_between`: the items of every version above `seen`, newest first, a repeated line once, at most
 *  MAX, in English when the page is (pt as the fallback). No `seen` (first time): the newest version only. */
export function itemsAfter(
  notes: readonly Note[] | undefined,
  seen: string | null,
  lang: "pt" | "en",
): ReleaseItem[] {
  const sorted = [...(notes ?? [])].sort((a, b) =>
    newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0,
  );
  const picked = seen
    ? sorted.filter((n) => newer(n.version, seen))
    : sorted.slice(0, 1);
  const out: ReleaseItem[] = [];
  for (const n of picked) {
    const en = lang === "en" && n.en.length > 0;
    const lines = en ? n.en : n.pt,
      descs = (en ? n.en_desc : n.pt_desc) ?? [];
    lines.forEach((title, i) => {
      if (out.length < MAX && !out.some((o) => o.title === title))
        out.push({ title, desc: descs[i] ?? "" });
    });
  }
  return out;
}

const storage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** What is new now, the version to remember on reload and the newest app version (the dialog names it); no items when
 *  the read fails or nothing is new (the row then has no "O que há de novo"). */
export async function loadReleaseItems(lang: "pt" | "en") {
  const release = await fetchAppRelease();
  const notes = release?.notes ?? [];
  const items = itemsAfter(notes, storage()?.getItem(SEEN) ?? null, lang);
  return {
    items,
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
