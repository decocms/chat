// The newest deco.chat app (GET /api/tray/latest), for setup.sh, the app's "Procurar atualizações" and the download page.
// Before, both read GitHub's API with no token: 60 requests an hour for each address. A Mac that ran out read no
// release, and setup.sh said "no release of the app yet" and did not update the app (Gimenes, Dec 2026).
//
// Each repo deploys itself (Dex, Dec 2026): the app (window + menu bar) is released by decocms/chat-desktop, as the
// GitHub release v<version> (its .github/workflows/release.yml). Up to 1.10.59 this repo built it, as tray-v<version>.
// The Worker reads, for both repos at the same time, two pages of github.com that are not the API: the release that
// GitHub marks "Latest" (/releases/latest redirects to its tag), then that release's SHA256SUMS.txt (both workflows
// upload every file with it in one `gh release create`, so that file means the release is complete). It answers the
// newer of the two, with the links of that repo's files. So the installed apps (1.10.41 and older read only `version`;
// setup.sh reads the link of its file) move from this repo's releases to chat-desktop's without a reinstall, and a
// chat-desktop release that is not complete yet (or its retired v0.x app) never wins over tray-v1.10.59.
// The answer is cached at the edge for 5 minutes.
// `notes` (Gui, Dec 2026: 1-3 short bullets per update, a reason to update): chat-desktop's release.json carries the
// notes of its newest versions (release-notes/<version>.json there), and this passes them on, checked and capped. One
// answer for everyone (no per-client query, so the cache stays one key): the app picks the versions above its own.
import { AppRelease } from "../shared/schemas";

/** Where the app is released now: tags v<version>. */
export const APP_REPO = "decocms/chat-desktop";
/** Where it was released up to 1.10.59: tags tray-v<version>. Read as long as installed apps may be older than its
 *  newest release (harmless after: chat-desktop's version is higher). */
export const OLD_APP_REPO = "decocms/chat";

/** The files of a release that setup.sh downloads, by the name after `deco.chat-` (docs/app.md, "Release"). */
export const TRAY_ASSETS = [
  "macos-aarch64.app.tar.gz",
  "macos-x86_64.app.tar.gz",
  "macos-aarch64.dmg",
  "macos-x86_64.dmg",
  "windows-x86_64.msi",
  "linux-x86_64.AppImage",
  "linux-x86_64.deb",
] as const;

export type TrayLatest = AppRelease;

/** A repo that releases the app, and the prefix of its tags before the version. */
export type AppSource = { repo: string; tag: "v" | "tray-v" };
export const APP_SOURCES: readonly AppSource[] = [
  { repo: APP_REPO, tag: "v" },
  { repo: OLD_APP_REPO, tag: "tray-v" },
];

const VERSION = "\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}";

const newer = (a: string, b: string) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++)
    if (x[i] !== y[i]) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

export type ReleaseNote = NonNullable<TrayLatest["notes"]>[number];

export function trayRelease(
  version: string,
  source: AppSource = APP_SOURCES[0]!,
  cli?: string,
  notes?: ReleaseNote[],
): TrayLatest {
  const tag = `${source.tag}${version}`;
  return {
    version,
    tag,
    assets: Object.fromEntries(
      TRAY_ASSETS.map((a) => [
        a,
        `https://github.com/${source.repo}/releases/download/${tag}/deco.chat-${a}`,
      ]),
    ),
    ...(cli ? { cli } : {}),
    ...(notes?.length ? { notes } : {}),
  };
}

/** Versions whose notes are passed on, lines per version and characters per line, at most (chat-desktop writes 20, 3
 *  and 56: the caps only guard the answer's size). */
export const NOTES_VERSIONS = 20;
const NOTE_LINES = 3;
const NOTE_CHARS = 120;
/** Characters of a line's sentence, at most (chat-desktop writes 110). */
const NOTE_DESC_CHARS = 200;

/** release.json's `notes`, what can be read of it: valid versions up to `version`, newest first, 1-3 short lines each
 *  (pt required, en optional), at most NOTES_VERSIONS. Anything else is left out, never the release. */
export function notesOf(raw: unknown, version: string): ReleaseNote[] {
  if (!Array.isArray(raw)) return [];
  const clean = (l: unknown) =>
    typeof l === "string" ? l.replace(/\s+/g, " ").trim() : "";
  // The lines, 1-3 short ones, each with its sentence by position ("" when it has none, or one too long) and its phone
  // mark (true only when it says true): a line left out takes both with it, so they never shift.
  const lines = (v: unknown, d: unknown, p?: unknown) => {
    const ds = Array.isArray(d) ? d : [];
    const ps = Array.isArray(p) ? p : [];
    const pairs = (Array.isArray(v) ? v : [])
      .map((l, i) => [clean(l), clean(ds[i]), ps[i] === true] as const)
      .filter(([l]) => l && [...l].length <= NOTE_CHARS)
      .slice(0, NOTE_LINES)
      .map(
        ([l, x, on]) =>
          [l, [...x].length <= NOTE_DESC_CHARS ? x : "", on] as const,
      );
    return {
      lines: pairs.map(([l]) => l),
      descs: pairs.map(([, x]) => x),
      phone: pairs.map(([, , on]) => on),
    };
  };
  const seen = new Set<string>();
  const out: ReleaseNote[] = [];
  for (const n of raw.slice(0, 100) as {
    version?: unknown;
    pt?: unknown;
    en?: unknown;
    pt_desc?: unknown;
    en_desc?: unknown;
    phone?: unknown;
  }[]) {
    const v = typeof n?.version === "string" ? n.version : "";
    if (!new RegExp(`^${VERSION}$`).test(v) || newer(v, version) || seen.has(v))
      continue;
    const pt = lines(n.pt, n.pt_desc, n.phone),
      en = lines(n.en, n.en_desc);
    if (!pt.lines.length) continue;
    seen.add(v);
    out.push({
      version: v,
      pt: pt.lines,
      en: en.lines,
      ...(pt.descs.some(Boolean) ? { pt_desc: pt.descs } : {}),
      ...(en.descs.some(Boolean) ? { en_desc: en.descs } : {}),
      ...(pt.phone.some(Boolean) ? { phone: pt.phone } : {}),
    });
  }
  return out
    .sort((a, b) =>
      newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0,
    )
    .slice(0, NOTES_VERSIONS);
}

/** What a release's release.json says: the CLI inside and what is new. decocms/chat-desktop's release workflow uploads
 *  release.json ({version, cli, commit, notes}) with every release; a tray-v release of this repo shipped the CLI of its
 *  own version and has no notes. cli "" when it cannot be read. */
async function manifestOf(
  fetcher: typeof fetch,
  source: AppSource,
  version: string,
): Promise<{ cli: string; notes: ReleaseNote[] }> {
  if (source.tag === "tray-v") return { cli: version, notes: [] };
  try {
    const r = await fetcher(
      `https://github.com/${source.repo}/releases/download/${source.tag}${version}/release.json`,
      {
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!r.ok) return { cli: "", notes: [] };
    const j = (await r.json()) as { cli?: unknown; notes?: unknown };
    const cli = String(j.cli ?? "");
    return {
      cli: new RegExp(`^${VERSION}$`).test(cli) ? cli : "",
      notes: notesOf(j.notes, version),
    };
  } catch {
    return { cli: "", notes: [] };
  }
}

/** The version of a repo's Latest release when it is a complete app release, else "". */
async function latestOf(
  fetcher: typeof fetch,
  source: AppSource,
): Promise<string> {
  const base = `https://github.com/${source.repo}`;
  const signal = () => AbortSignal.timeout(8000);
  try {
    const r = await fetcher(`${base}/releases/latest`, {
      method: "HEAD",
      redirect: "manual",
      signal: signal(),
    });
    const version = r.headers
      .get("location")
      ?.match(new RegExp(`/releases/tag/${source.tag}(${VERSION})$`))?.[1];
    if (!version) return "";
    const sums = await fetcher(
      `${base}/releases/download/${source.tag}${version}/SHA256SUMS.txt`,
      { method: "HEAD", redirect: "manual", signal: signal() },
    );
    return sums.status === 200 || (sums.status >= 301 && sums.status <= 308)
      ? version
      : "";
  } catch {
    return "";
  }
}

/** The newest complete app release of the sources, or null when none answers (GitHub down, or no release). */
export async function trayLatest(
  fetcher: typeof fetch,
  sources: readonly AppSource[] = APP_SOURCES,
): Promise<TrayLatest | null> {
  const found = await Promise.all(
    sources.map(async (source) => ({
      source,
      version: await latestOf(fetcher, source),
    })),
  );
  let best: (typeof found)[number] | null = null;
  for (const f of found)
    if (f.version && (!best || newer(f.version, best.version))) best = f;
  if (!best) return null;
  const { cli, notes } = await manifestOf(fetcher, best.source, best.version);
  return trayRelease(best.version, best.source, cli, notes);
}

/** trayLatest through the edge cache (5 minutes), for /api/tray/latest and the download page. A miss (GitHub did not
 *  answer) is cached for 30 seconds, so a GitHub outage does not get two requests per visit. */
const cacheKey = (origin: string) =>
  new Request(
    `${origin}/api/tray/latest?from=${APP_SOURCES.map((s) => s.repo).join(",")}&cli=1&notes=1`,
  );

/** The cached answer only, never GitHub: undefined when this edge has none (src/agent.ts's update hint, which must not
 *  hold an MCP call on GitHub; it refreshes in the background with cachedTrayLatest). */
export async function peekTrayLatest(
  origin: string,
): Promise<TrayLatest | undefined> {
  const hit = await caches.default.match(cacheKey(origin));
  const cached = hit
    ? AppRelease.safeParse(await hit.json().catch(() => null))
    : null;
  return cached?.success ? cached.data : undefined;
}

export async function cachedTrayLatest(
  origin: string,
): Promise<TrayLatest | null> {
  const key = cacheKey(origin);
  const miss = new Request(`${key.url}&miss=1`);
  const cached = await peekTrayLatest(origin);
  if (cached) return cached;
  if (await caches.default.match(miss)) return null;
  const latest = await trayLatest(fetch);
  if (latest)
    await caches.default.put(
      key,
      Response.json(latest, {
        headers: { "cache-control": "public, max-age=300" },
      }),
    );
  else
    await caches.default.put(
      miss,
      new Response("miss", {
        headers: { "cache-control": "public, max-age=30" },
      }),
    );
  return latest;
}
