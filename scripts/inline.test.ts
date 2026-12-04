// shared/inline (mentions-as-links plan, PR 1): links to entities, mention links, the flat reading of a text and the
// chips links draw. `marked` (the renderer's tokenizer) must read `[@x](url)` as a link in every place a mention goes.
import { expect, test } from "bun:test";
import { marked } from "marked";
import {
  agentUrl,
  chipOf,
  clipText,
  entityOf,
  flatText,
  link,
  linkify,
  mentionLinks,
  personUrl,
  searchableText,
} from "../shared/inline";

const UID = "0123456789abcdef0123456789";
const A = agentUrl("a_0011aabb");
const P = personUrl(UID);

test("entityOf: agents, people by uid only, rooms, GitHub; nothing else", () => {
  expect(entityOf(A)).toEqual({ kind: "agent", id: "a_0011aabb" });
  expect(entityOf(P)).toEqual({ kind: "person", id: UID });
  // A handle is a profile page, never a mention.
  expect(entityOf("https://chat.decocms.com/u/bruna")).toBeNull();
  expect(entityOf("https://chat.decocms.com/b/abc123def")).toMatchObject({
    kind: "room",
  });
  expect(entityOf("https://chat.decocms.com/b/abc123def#m7")).toMatchObject({
    kind: "room",
    link: { message: 7 },
  });
  expect(entityOf("https://github.com/decocms/chat/pull/926")).toEqual({
    kind: "gh",
    owner: "decocms",
    repo: "chat",
    type: "pull",
    n: 926,
  });
  expect(entityOf("https://evil.test/a/a_1")).toBeNull();
  // The page's (or server's) origin is ours too: previews and localhost.
  expect(
    entityOf("http://localhost:8787/a/a_1", "http://localhost:8787/b/x"),
  ).toEqual({ kind: "agent", id: "a_1" });
  expect(entityOf("javascript:alert(1)")).toBeNull();
});

test("mentionLinks: @ labels on /a and /u links, not in code, not escaped, not images; quoted lines marked", () => {
  const text = `oi [@bruna-claude](${A}) e [@bruna](${P})\n> [@x](${A})\n\`[@y](${A})\` \\[@z](${A}) ![@i](${A}) [bare](${A}) [@h](https://chat.decocms.com/u/bruna)`;
  const got = mentionLinks(text);
  expect(got.map((l) => [l.kind, l.id, l.label, l.quoted])).toEqual([
    ["agent", "a_0011aabb", "@bruna-claude", false],
    ["person", UID, "@bruna", false],
    ["agent", "a_0011aabb", "@x", true],
  ]);
  expect(text.slice(got[0]!.start, got[0]!.end)).toBe(`[@bruna-claude](${A})`);
  const fenced = "```\n[@a](" + A + ")\n```";
  expect(mentionLinks(fenced)).toEqual([]);
});

test("link escapes its label; linkify links resolved tags, keeps links and code, and is idempotent", () => {
  expect(link("agent", "a_1", "@we[ird]")).toBe(
    `[@we\\[ird\\]](${agentUrl("a_1")})`,
  );
  expect(mentionLinks(link("agent", "a_1", "@we[ird]"))[0]!.label).toBe(
    "@we[ird]",
  );
  expect(link("person", UID, "bruna")).toBe(`[@bruna](${P})`);
  const resolve = (tag: string) =>
    tag === "bruna"
      ? { kind: "person" as const, id: UID }
      : tag === "bruna-claude"
        ? { kind: "agent" as const, id: "a_1" }
        : null;
  const once = linkify(
    "@bruna and @bruna-claude, not @nobody nor `@bruna`",
    resolve,
  );
  expect(once).toBe(
    `[@bruna](${P}) and [@bruna-claude](${agentUrl("a_1")}), not @nobody nor \`@bruna\``,
  );
  expect(linkify(once, resolve)).toBe(once);
});

test("flatText: current names for known ids, labels otherwise; plain text is the same string", () => {
  const plain = "hello @bruna-claude, see https://chat.decocms.com/b/abc123def";
  expect(flatText(plain)).toBe(plain);
  const text = `ask [@old-name](${A}) and [@bruna](${P}) in \`[@c](${A})\``;
  expect(flatText(text)).toBe(`ask @old-name and @bruna in \`[@c](${A})\``);
  const names = (kind: string, id: string) =>
    kind === "agent" && id === "a_0011aabb" ? "bruna-revisor" : undefined;
  expect(flatText(text, names)).toBe(
    `ask @bruna-revisor and @bruna in \`[@c](${A})\``,
  );
  expect(flatText(null)).toBeNull();
});

test("clipText counts the flat length and never cuts a link", () => {
  expect(clipText("abcdef", 3)).toBe("abc");
  const text = `ab [@xy](${A}) cd`;
  expect(flatText(clipText(text, 6)).length).toBeLessThanOrEqual(6);
  expect(clipText(text, 6)).toBe(`ab [@xy](${A})`);
  expect(clipText(text, 5)).toBe("ab ");
  expect(clipText(text, 100)).toBe(text);
});

test("search ignores URLs", () => {
  expect(searchableText(`oi [@bruna](${P})`)).not.toContain("decocms");
  expect(searchableText(`oi [@bruna](${P})`)).toContain("@bruna");
  expect(searchableText("see https://chat.decocms.com/b/x")).not.toContain(
    "decocms",
  );
});

test("chipOf: agent and person links; a bare label is a chip but no mention", () => {
  expect(chipOf(A, "@x")).toEqual({
    kind: "agent",
    id: "a_0011aabb",
    fallbackLabel: "@x",
    mention: true,
  });
  expect(chipOf(P, "Bruna")?.mention).toBe(false);
  expect(chipOf("https://chat.decocms.com/b/abc123def", "@x")).toBeNull();
});

/** The link tokens marked finds anywhere in a tree. */
function links(src: string) {
  const out: { href: string; text: string }[] = [];
  marked.walkTokens(marked.lexer(src), (t) => {
    if (t.type === "link") out.push({ href: t.href, text: t.text });
  });
  return out;
}
test("marked reads a mention link as a link: plain, any handle, in bold, in a quote; in code it is text", () => {
  for (const label of ["@bruna", "@a.b_c-d", "@x-claude-2"])
    expect(links(`hi [${label}](${A}) there`)).toEqual([
      { href: A, text: label },
    ]);
  expect(links(`**see [@bruna](${P}) now**`)).toEqual([
    { href: P, text: "@bruna" },
  ]);
  expect(links(`> [@bruna](${P}) said`)).toEqual([{ href: P, text: "@bruna" }]);
  expect(links(`\`[@bruna](${P})\``)).toEqual([]);
  expect(links("```\n[@bruna](" + P + ")\n```")).toEqual([]);
  // No GFM email autolink out of the label: it has no local part.
  expect(links(`[@bruna](${P})`)).toHaveLength(1);
});
