// The deco.chat guide as a room (Gui #7772, epic 5aa5f736): not a page, a room of your own like a DM, "deco.chat
// docs". docs/guide.md lives in this repo: the part before the first "# " heading is the room's doc (the home), and
// each "# Title" section is a chapter, an epic with that text as its doc. Your Claude reads all of it like any room.
// Each deploy carries the file; opening the guide (/guide, the ? on the rail) brings your room up to it.
import type { Env } from "./index";

export type Chapter = { slug: string; title: string; md: string };
export type Guide = { v: string; home: string; chapters: Chapter[] };

export const GUIDE_TITLE = "deco.chat docs";

const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** Splits the guide: home first, then one chapter per "# " heading (headings inside code blocks don't count). */
export function parseGuide(md: string): Guide {
  const parts: { title: string; lines: string[] }[] = [{ title: "", lines: [] }];
  let fence = false;
  // A leading HTML comment is a note for whoever edits the file, not for the room.
  for (const line of md.replace(/\r\n/g, "\n").replace(/^\s*<!--[\s\S]*?-->\s*/, "").split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence;
    const h = !fence && /^# (.+)$/.exec(line);
    if (h) parts.push({ title: h[1]!.trim(), lines: [line] });
    else parts.at(-1)!.lines.push(line);
  }
  const [home, ...rest] = parts;
  const chapters = rest.map((p) => ({ slug: slug(p.title), title: p.title, md: p.lines.join("\n").trim() }));
  let h = 5381;
  for (let i = 0; i < md.length; i++) h = ((h * 33) ^ md.charCodeAt(i)) >>> 0;
  return { v: h.toString(36), home: home!.lines.join("\n").trim(), chapters };
}

/** Your guide room, made the first time and brought up to the guide in this deploy. Returns its id. */
export async function guideRoom(env: Env, email: string, guide: Guide) {
  let id = (await env.DB.prepare(`SELECT id FROM books WHERE guide = ?`).bind(email).first<{ id: string }>())?.id;
  if (!id) {
    // Imported here so the parser above stays free of Worker modules (scripts/guide.test.ts).
    const { createBook } = await import("./rooms");
    id = await createBook(env, email, GUIDE_TITLE);
    await env.DB.prepare(`UPDATE books SET guide = ? WHERE id = ?`).bind(email, id).run();
  }
  await env.BOOK.get(env.BOOK.idFromName(id)).syncGuide(id, guide);
  return id;
}
