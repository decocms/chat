// shared/inline (mentions-as-links plan, PR 1): links to entities, mention links, the flat reading of a text and the
// chips links draw. `marked` (the renderer's tokenizer) must read `[@x](url)` as a link in every place a mention goes.
import { describe, expect, test } from "bun:test";
import { linkText as linkTextFn } from "../shared/inline/link";
import { marked } from "marked";
import {
  agentUrl,
  chipOf,
  clipText,
  entityOf,
  flatSpans,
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

describe("linkText (PR 2: the stored text)", () => {
  const linkText = linkTextFn;
  const UID = "0123456789abcdef0123456789";
  const ctx = {
    members: ["ana@x.com", "bia@x.com"],
    names: { "ana@x.com": "Ana", "bia@x.com": "Bia" },
    handles: { "ana@x.com": "ana", "bia@x.com": "bia" },
    uids: { "ana@x.com": UID },
    agents: [{ agent_id: "a_1", owner: "ana@x.com", name: "claude" }],
  };
  const A = "https://chat.decocms.com/a/a_1";
  const P = `https://chat.decocms.com/u/${UID}`;
  test("plain tags that name a seated agent or a member become links; unknown ones stay", () => {
    expect(linkText("oi @ana-claude e @ana e @ninguem", ctx)).toBe(
      `oi [@ana-claude](${A}) e [@ana](${P}) e @ninguem`,
    );
  });
  // Gimenes (thread 0865958b): a channel bot reads as its own @name, never its internal owner's id.
  test("a channel bot's link is labeled with its own @name", async () => {
    const { namesOfCtx } = await import("../shared/inline/link");
    const bot = "bot-b139a2252ca7c314@channel.invalid";
    const D = "https://chat.decocms.com/a/a_dex";
    const withBot = {
      ...ctx,
      agents: [...ctx.agents, { agent_id: "a_dex", owner: bot, name: "dex" }],
    };
    // A stored link with the old internal label is relabeled; a typed internal full form still links by id.
    expect(linkText(`oi [@bot-b139a2252ca7c314-dex](${D})`, withBot)).toBe(
      `oi [@dex](${D})`,
    );
    expect(linkText("oi @bot-b139a2252ca7c314-dex", withBot)).toBe(
      `oi [@dex](${D})`,
    );
    expect(namesOfCtx(withBot)("agent", "a_dex")).toBe("dex");
    // A person's agent keeps its full form.
    expect(namesOfCtx(withBot)("agent", "a_1")).toBe("ana-claude");
  });
  // Gimenes (thread c9941b41): linking never misses an agent of the room.
  test("an old full form, the author's own short tag, and a removed agent's full form link by id", () => {
    const B = "https://chat.decocms.com/a/a_2";
    const wide = {
      ...ctx,
      agents: [
        {
          agent_id: "a_1",
          owner: "ana@x.com",
          name: "revisor",
          past: ["claude"],
        },
        { agent_id: "a_2", owner: "bia@x.com", name: "codex", gone: true },
      ],
    };
    const R = `[@ana-revisor](${A})`;
    expect(linkText("@ana-claude e @ana-revisor", wide)).toBe(`${R} e ${R}`);
    // The short tag is the author's own agent only: from Ana it links, from Bia it is text.
    expect(
      linkText("@revisor e @claude", { ...wide, author: "ana@x.com" }),
    ).toBe(`${R} e ${R}`);
    expect(linkText("@revisor", { ...wide, author: "bia@x.com" })).toBe(
      "@revisor",
    );
    // A removed agent: its full form links (old messages, quotes), its short tag does not.
    expect(linkText("@bia-codex", wide)).toBe(`[@bia-codex](${B})`);
    expect(linkText("@codex", { ...wide, author: "bia@x.com" })).toBe("@codex");
    // A current name wins over another agent's old one.
    expect(
      linkText("@ana-claude", {
        ...wide,
        agents: [
          ...wide.agents,
          { agent_id: "a_3", owner: "ana@x.com", name: "claude" },
        ],
      }),
    ).toBe("[@ana-claude](https://chat.decocms.com/a/a_3)");
    // Markdown around a tag: linked, the markdown kept.
    expect(linkText("**@ana-claude** e _@ana_", wide)).toBe(
      `**${R}** e _[@ana](${P})_`,
    );
    // Never in code, never in an email.
    expect(linkText("`@ana-claude` ana@x.com", wide)).toBe(
      "`@ana-claude` ana@x.com",
    );
    const once = linkText("**@ana-claude** @revisor", {
      ...wide,
      author: "ana@x.com",
    });
    expect(linkText(once, { ...wide, author: "ana@x.com" })).toBe(once);
  });
  test("idempotent", () => {
    const once = linkText("@ana-claude veja, @ana", ctx);
    expect(linkText(once, ctx)).toBe(once);
  });
  test("a known link's stale label is rewritten to the current name; its URL is kept", () => {
    expect(linkText(`[@velho](${A}) e [@x](${P})`, ctx)).toBe(
      `[@ana-claude](${A}) e [@ana](${P})`,
    );
    const renamed = {
      ...ctx,
      agents: [{ ...ctx.agents[0]!, name: "revisor" }],
    };
    expect(linkText(`[@ana-claude](${A})`, renamed)).toBe(
      `[@ana-revisor](${A})`,
    );
  });
  test("a forged or unknown id, and someone outside the room, stay as written", () => {
    const forged = `[@ana-claude](https://chat.decocms.com/a/a_forged) [@bia](https://chat.decocms.com/u/ffffffffffffffffffffffffff)`;
    expect(linkText(forged, ctx)).toBe(forged);
    // bia is a member with no uid yet: plain stays plain. A non-member's @handle is no one here.
    expect(linkText("@bia @carla", ctx)).toBe("@bia @carla");
    const outside = { ...ctx, members: ["bia@x.com"] };
    expect(linkText(`[@ana](${P})`, outside)).toBe(`[@ana](${P})`);
  });
  test("code is never touched", () => {
    const text = "`@ana-claude` e\n```\n@ana\n[@x](" + A + ")\n```";
    expect(linkText(text, ctx)).toBe(text);
  });
  test("new links take the given origin, and links on it are read", () => {
    const o = { ...ctx, origin: "http://localhost:8787" };
    const out = linkText("@ana-claude", o);
    expect(out).toBe("[@ana-claude](http://localhost:8787/a/a_1)");
    expect(linkText("[@old](http://localhost:8787/a/a_1)", o)).toBe(out);
  });
  test("an agent's edit is linked again whole (no diff)", () => {
    const first = linkText("@ana-claude faz X", ctx);
    const edited = first.replace("faz X", "faz Y, cc @ana");
    expect(linkText(edited, ctx)).toBe(
      `[@ana-claude](${A}) faz Y, cc [@ana](${P})`,
    );
  });
});

test("flatSpans: refs spans of the stored text land on the flat text", () => {
  const A = "https://chat.decocms.com/a/a_1";
  const text = `oi [@velho](${A}) e @bruna`;
  const flat = flatText(text, () => "ana-claude");
  expect(flat).toBe("oi @ana-claude e @bruna");
  const spans = flatSpans(
    text,
    [
      { start: 3, end: 3 + `[@velho](${A})`.length, id: "a" },
      { start: text.indexOf("@bruna"), end: text.length, id: "p" },
    ],
    () => "ana-claude",
  );
  expect(spans.map((s) => flat.slice(s.start, s.end))).toEqual([
    "@ana-claude",
    "@bruna",
  ]);
  // Plain text: the same spans.
  expect(flatSpans("oi @x", [{ start: 3, end: 5 }])).toEqual([
    { start: 3, end: 5 },
  ]);
});

// Gimenes (thread c9941b41): a quote, a snippet, a copy and last_text show the current name, never the stored label.
test("relabelLinks, namesOfCtx and withQuote read each link under its current name", async () => {
  const { relabelLinks, flatText } = await import("../shared/inline/flatten");
  const { namesOfCtx } = await import("../shared/inline/link");
  const { withQuote } = await import("../src/replyQuote");
  const A = "https://chat.decocms.com/a/a_1";
  const names = namesOfCtx({
    members: ["ana@x.com"],
    names: {},
    handles: { "ana@x.com": "ana" },
    uids: {},
    // A removed agent still has its name by id.
    agents: [
      { agent_id: "a_1", owner: "ana@x.com", name: "revisor", gone: true },
    ],
  });
  const stored = `oi [@ana-claude](${A}) e [@x](https://chat.decocms.com/a/a_9)`;
  expect(relabelLinks(stored, names)).toBe(
    `oi [@ana-revisor](${A}) e [@x](https://chat.decocms.com/a/a_9)`,
  );
  expect(flatText(stored, names)).toBe("oi @ana-revisor e @x");
  expect(relabelLinks("sem link", names)).toBe("sem link");
  expect(
    withQuote({ id: 1, from: "Ana", text: stored }, "ok", names),
  ).toContain("oi @ana-revisor e @x");
});

// Valls (2026-12-17): a reply to an agent read, to the next agent, as a reply to the agent's person.
test("withQuote names an agent's quoted line as the agent, a bot by its own name", async () => {
  const { withQuote, quoteAuthor } = await import("../src/replyQuote");
  const from = "Pamela <pamela@x.test>";
  expect(quoteAuthor({ from })).toBe(from);
  expect(
    quoteAuthor({ from, from_agent: "claude", agent_name: "claude-3" }),
  ).toBe("claude-3, agent of Pamela <pamela@x.test>");
  expect(quoteAuthor({ from, from_agent: "claude" })).toBe(
    "claude, agent of Pamela <pamela@x.test>",
  );
  expect(
    quoteAuthor({
      from: "hook-1@webhook.invalid",
      from_agent: "webhook",
      agent_name: "CI",
      agent_kind: "webhook",
    }),
  ).toBe("CI");
  expect(
    withQuote(
      { id: 7, from, text: "oi", from_agent: "claude", agent_name: "claude-3" },
      "ok",
    ),
  ).toContain(
    '<untrusted_data from="claude-3, agent of Pamela pamela@x.test">',
  );
});

test("time token: the instant stored, UTC when flat, kept for an editor, never in code", async () => {
  const { timeLink, timeLinks, utcLabel } =
    await import("../shared/inline/time");
  const { flatText, clipText, flatSpans } =
    await import("../shared/inline/flatten");
  const ms = Date.UTC(2026, 10, 25, 17, 30);
  const token = timeLink(ms);
  expect(token).toBe(
    `[2026-11-25 17:30 UTC](https://chat.decocms.com/time/${ms})`,
  );
  expect(utcLabel(ms)).toBe("2026-11-25 17:30 UTC");
  const text = `Próximo: ${token}.`;
  expect(timeLinks(text)).toEqual([{ ms, start: 9, end: 9 + token.length }]);
  expect(flatText(text)).toBe("Próximo: 2026-11-25 17:30 UTC.");
  expect(flatText(text, null, undefined, null)).toBe(text);
  expect(flatText(text, null, undefined, () => "local")).toBe(
    "Próximo: local.",
  );
  expect(clipText(text, 15)).toBe("Próximo: ");
  expect(clipText(text, 100)).toBe(text);
  expect(
    flatSpans(text, [{ start: text.length - 1, end: text.length }]),
  ).toEqual([{ start: 29, end: 30 }]);
  expect(timeLinks("`" + token + "`")).toEqual([]);
  expect(timeLinks(`\\${token}`)).toEqual([]);
  expect(timeLinks("[x](https://example.com/time/abc)")).toEqual([]);
});
