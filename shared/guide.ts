// The deco.chat guide as a virtual room (the book on the rail, /guide): docs/guide.md, bundled in each deploy, read
// as a room with no Book. The part before the first "# " heading is the room's doc (the home); each "# Title"
// section is a chapter, shown like an epic with that text as its doc. Nothing is stored: a new deploy is a new guide.
// The Worker serves the same file at /guide.md for a person's Claude.

export type Chapter = { slug: string; title: string; md: string };
export type Guide = { home: string; chapters: Chapter[] };

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

/** Splits the guide: home first, then one chapter per "# " heading (headings inside code blocks don't count). */
export function parseGuide(md: string): Guide {
  const parts: { title: string; lines: string[] }[] = [
    { title: "", lines: [] },
  ];
  let fence = false;
  // A leading HTML comment is a note for whoever edits the file, not for the reader.
  for (const line of md
    .replace(/\r\n/g, "\n")
    .replace(/^\s*<!--[\s\S]*?-->\s*/, "")
    .split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence;
    const h = !fence && /^# (.+)$/.exec(line);
    if (h) parts.push({ title: h[1]!.trim(), lines: [line] });
    else parts.at(-1)!.lines.push(line);
  }
  const [home, ...rest] = parts;
  return {
    home: home!.lines.join("\n").trim(),
    chapters: rest.map((p) => ({
      slug: slug(p.title),
      title: p.title,
      md: p.lines.join("\n").trim(),
    })),
  };
}
