// The songs of deco.records (decocms.com/records) for the music that a person alone in a call hears
// (web/features/call/holdMusic.ts). The site has no catalog API: its songs are a list in its own script, which the
// records page loads. This reads that list (slug, title, artist, duration, color). If the list changes shape, the
// site's play counts still name every song (only the slug), and the title is made from the slug. Cloudflare's cache
// keeps the site's answers for six hours; the browser loads the mp3 and the cover from the site itself.
import type { RecordSong } from "../shared/schemas";

// The browser's side has the same origin (web/features/call/holdMusic.ts).
export const RECORDS_ORIGIN = "https://www.decocms.com";
const PAGE = `${RECORDS_ORIGIN}/records`,
  PLAYS = `${RECORDS_ORIGIN}/api/records/plays`;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STR = String.raw`"((?:[^"\\]|\\.)*)"`;
// One song in the site's script: {slug:"…",id:"…",title:"…",artist:"…",style:"…",duration:268.76,created:"…",hue:24,…}
const SONG = new RegExp(
  String.raw`\{slug:${STR},id:${STR},title:${STR},artist:${STR},style:${STR},duration:([\d.]+),created:${STR},hue:(\d+)`,
  "g",
);

const text = (raw: string) => {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw;
  }
};

/** The songs in one of the site's scripts, in its order, each slug once. */
export function songsFrom(script: string): RecordSong[] {
  const seen = new Set<string>(),
    songs: RecordSong[] = [];
  for (const m of script.matchAll(SONG)) {
    const slug = m[1]!;
    if (!SLUG.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    songs.push({
      slug,
      title: text(m[3]!).trim() || titleFrom(slug),
      artist: text(m[4]!).trim(),
      duration: Number(m[6]) || 0,
      hue: Math.min(360, Number(m[8]) || 0),
    });
  }
  return songs;
}

/** The scripts that the records page loads, the site's own (deco-vendor, where the songs are) first. */
export function scriptsFrom(html: string): string[] {
  const found = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[\w.-]+\.js)"/g)].map((m) => m[1]!))];
  return found.sort((a, b) => Number(b.includes("deco-vendor")) - Number(a.includes("deco-vendor")));
}

/** "vai-com-deus-admin" → "Vai com deus admin". */
export function titleFrom(slug: string) {
  const words = slug.split("-").join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The songs from the site's play counts (only slugs). */
export function songsFromPlays(body: unknown): RecordSong[] {
  const plays = (body as { plays?: Record<string, unknown> } | null)?.plays;
  if (!plays || typeof plays !== "object") return [];
  return Object.keys(plays)
    .filter((slug) => SLUG.test(slug))
    .map((slug, i) => ({ slug, title: titleFrom(slug), artist: "deco.records", duration: 0, hue: (i * 47) % 360 }));
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
const INIT = {
  headers: { "user-agent": "Mozilla/5.0 (compatible; deco.chat)" },
  cf: { cacheTtl: 21600, cacheEverything: true },
} as RequestInit;
let memo: { at: number; songs: RecordSong[] } | null = null;
const MEMO_MS = 3_600_000;

/** deco.records' songs; empty when the site does not answer. One isolate asks the site at most once an hour. */
export async function readRecords(fetcher: Fetcher = fetch, now = Date.now()): Promise<RecordSong[]> {
  if (memo && now - memo.at < MEMO_MS) return memo.songs;
  let songs: RecordSong[] = [];
  try {
    const page = await fetcher(PAGE, INIT);
    if (page.ok) {
      for (const src of scriptsFrom(await page.text()).slice(0, 4)) {
        const script = await fetcher(`${RECORDS_ORIGIN}${src}`, INIT);
        if (!script.ok) continue;
        songs = songsFrom(await script.text());
        if (songs.length) break;
      }
    }
    if (!songs.length) {
      const plays = await fetcher(PLAYS, INIT);
      if (plays.ok) songs = songsFromPlays(await plays.json());
    }
  } catch (error) {
    console.error("records", String(error));
  }
  if (songs.length) memo = { at: now, songs };
  return songs;
}
/** Tests: forget the isolate's copy. */
export function resetRecords() {
  memo = null;
}
