// shared/refs. PR 1 of the refs plan was a pure extraction: each helper reads what the regex it replaced read, so this
// file keeps the old regexes (copied from origin/main before the move) and compares them on a corpus. PR 2 changed the
// grammar (trailing `.`/`-`, code, quote lines): the old regexes still hold on the texts that have none of these, and
// the grammar tests below pin the new edges. The goldens at the end are the bytes agents read today.
import { expect, test } from "bun:test";
import { foldHandle } from "../shared/mention";
import {
  addressTags,
  agentLabel,
  atNameIn,
  codeRanges,
  copiedTags,
  mentionTags,
  openMention,
  parseRefs,
  routerTags,
  stripLeadingMention,
  viaLabel,
  youAre,
  YOU_ARE_NOTE,
} from "../shared/refs";
import { addressHandles as handlesOf } from "../shared/refs";
import { tagsOf } from "../src/mentionmail";
import { copiedIn, taggedOthers } from "../src/router-jev";

/** The texts where the PR 2 grammar reads what the old one read: no trailing `.`/`-` on a tag, no code, no quote. */
const PLAIN = [
  "",
  "sem menção",
  "@claude sobe a #12",
  "oi @ana, tudo bem? (@bruno) e @Ção!",
  "email ana@x.com não é menção",
  "@claude-2 @codex-2-bruna @claude-ana.b fim",
  "(@x)@y @z@w",
  "tab\t@tab e\n@linha",
  "@ é só arroba e @@duplo",
  "@José e @jose e @JOSÉ",
  "@日本 @ß @émile",
];
const CORPUS = [
  "",
  "sem menção",
  "@claude sobe a #12",
  "oi @ana, tudo bem? (@bruno) e @Ção.",
  "email ana@x.com não é menção",
  "@claude-2 @codex-2-bruna @claude-ana.b. fim",
  "trailing @ana- e @ana. e @ana_",
  "> @claude citado\n`@claude` em código\n```\n@claude\n```",
  "cc @ana @bruno, cc: @carla",
  "CC: @Dani e cc @eva.",
  "(@x)@y @z@w",
  "tab\t@tab e\n@linha",
  "@ é só arroba e @@duplo",
  "Gimenes: @gimenes da uma olhada aqui",
  "@José e @jose e @JOSÉ",
  "@日本 @ß @émile",
];

// origin/main's regexes, verbatim.
const OLD_TAG = /(?:^|[\s(])@([\p{L}\p{N}._-]+)/gu;
const OLD_SPAN = /(^|[\s(])@([\p{L}\p{N}._-]+)/gu;
const oldRouterTags = (text: string) =>
  [...text.matchAll(/(?<![\w.])@([\p{L}\p{N}_.-]+)/gu)].map((t) =>
    t[1]!.replace(/[.,:;!?-]+$/, "").toLowerCase(),
  );
function oldCopiedIn(text: string) {
  const runs = [
    ...text.matchAll(
      /(?<![\p{L}\p{N}])cc:?\s+((?:@[\p{L}\p{N}_.-]+[\s,]*)+)/giu,
    ),
  ].map((r) => r[1]!);
  return new Set(
    runs.flatMap((r) =>
      [...r.matchAll(/@([\p{L}\p{N}_.-]+)/gu)].map((t) =>
        t[1]!.replace(/[.,:;!?-]+$/, "").toLowerCase(),
      ),
    ),
  );
}
const oldFold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

test("parseRefs and mentionTags read what the old regexes read, on plain text", () => {
  for (const text of PLAIN) {
    expect(mentionTags(text)).toEqual(
      [...text.matchAll(OLD_TAG)].map((m) => m[1]!),
    );
    expect(parseRefs(text).map((t) => [t.start, t.end])).toEqual(
      [...text.matchAll(OLD_SPAN)].map((m) => [
        m.index + m[1]!.length,
        m.index + m[1]!.length + m[2]!.length + 1,
      ]),
    );
    expect(handlesOf(text)).toEqual(
      [...text.matchAll(OLD_TAG)].map((m) => oldFold(m[1]!)),
    );
    expect(tagsOf(text)).toEqual(
      [...text.matchAll(OLD_TAG)].map((m) => foldHandle(m[1]!)),
    );
  }
  for (const text of CORPUS)
    for (const t of parseRefs(text)) {
      expect(text.slice(t.start, t.end)).toBe(`@${t.raw}`);
      expect(t.key).toBe(foldHandle(t.raw));
    }
});

const tags = (text: string) =>
  parseRefs(text).map((t) => (t.quoted ? `>${t.raw}` : t.raw));

test("grammar: a tag's trailing . and - stay text", () => {
  expect(tags("valeu @ana.")).toEqual(["ana"]);
  expect(tags("@ana... e @bruno-")).toEqual(["ana", "bruno"]);
  expect(tags("trailing @ana- e @ana. e @ana_")).toEqual([
    "ana",
    "ana",
    "ana_",
  ]);
  expect(tags("@claude-2. sobe")).toEqual(["claude-2"]);
  // Only dots or dashes: no tag.
  expect(tags("@... e @--")).toEqual([]);
  const [t] = parseRefs("oi @ana.");
  expect(t).toMatchObject({ raw: "ana", start: 3, end: 7 });
});

test("grammar: the start, whitespace or ( before the @", () => {
  expect(tags("(@x) a@b @y")).toEqual(["x", "y"]);
  expect(tags("x@y.z")).toEqual([]);
  expect(tags("\n@a\t@b")).toEqual(["a", "b"]);
});

test("grammar: full forms are one token, never split on -", () => {
  expect(tags("@codex-2-bruna e @claude-ana.b")).toEqual([
    "codex-2-bruna",
    "claude-ana.b",
  ]);
  expect(tags("@claude-ana.b.")).toEqual(["claude-ana.b"]);
});

test("grammar: nothing in code is a tag", () => {
  expect(tags("roda `@claude status` e @bruno")).toEqual(["bruno"]);
  expect(tags("``a ` @x``  @y")).toEqual(["y"]);
  expect(tags("@a\n```\n@b\n```\n@c")).toEqual(["a", "c"]);
  expect(tags("~~~ts\n@b\n~~~\n@c")).toEqual(["c"]);
  // An open fence runs to the end; a lone backtick is not code.
  expect(tags("@a\n```\n@b")).toEqual(["a"]);
  expect(tags("it`s @a")).toEqual(["a"]);
  expect(codeRanges("x `y` z")).toEqual([[2, 5]]);
});

test("grammar: a tag on a quote line is quoted; addressTags drops it", () => {
  const text = "> @claude-2 falou que subiu\n@claude confere\n  > @bruno viu?";
  expect(tags(text)).toEqual([">claude-2", "claude", ">bruno"]);
  expect(addressTags(text)).toEqual(["claude"]);
  expect(mentionTags(text)).toEqual(["claude-2", "claude", "bruno"]);
  // handlesOf (the router's address, roles) is addressTags; mention emails (tagsOf) still notify the quoted.
  expect(handlesOf(text)).toEqual(["claude"]);
  expect(tagsOf(text)).toEqual(["claude-2", "claude", "bruno"]);
  expect(tags("a > @x")).toEqual(["x"]);
});

test("the router's Jev signals did not change", () => {
  for (const text of CORPUS) {
    expect(routerTags(text)).toEqual(oldRouterTags(text));
    expect([...copiedTags(text)]).toEqual([...oldCopiedIn(text)]);
    expect([...copiedIn(text)]).toEqual([...oldCopiedIn(text)]);
    expect(stripLeadingMention(text)).toBe(
      text.replace(/^@[\p{L}\p{N}._-]+[,:]?\s+/u, ""),
    );
    for (const name of ["gimenes", "ana", "c.d", "x+y"])
      expect(atNameIn(text, name)).toBe(
        new RegExp(
          `@${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
          "i",
        ).test(text),
      );
  }
  expect(taggedOthers("Ana Souza", "@ana @bruno, @claude e @Bruno.")).toEqual([
    "bruno",
  ]);
});

test("openMention: the picker's partial tag at the caret", () => {
  for (const before of [
    "",
    "@",
    "oi @",
    "oi @an",
    "oi(@an",
    "email a@b",
    "@ana ",
    "\t@Ção",
  ])
    expect(openMention(before)?.slice()).toEqual(
      /(^|\s)@([\p{L}\p{N}._-]*)$/u.exec(before)?.slice(),
    );
});

// Goldens: the bytes origin/main sends, copied from its source (src/agent.ts, src/book.ts, src/delivery.ts).
test("goldens: agent labels and you_are (its note changed for renames, Gimenes #9182)", () => {
  expect(agentLabel("claude-2")).toBe("@claude-2");
  expect(viaLabel(null, "Ana")).toBe("Claude de Ana");
  expect(viaLabel("", "Ana")).toBe("Claude de Ana");
  expect(viaLabel("Codex", "Ana")).toBe("Codex de Ana");
  expect(JSON.stringify(youAre({ name: "claude" }))).toBe(
    JSON.stringify({
      name: "@claude",
      note: YOU_ARE_NOTE,
    }),
  );
  // Renamed since its last read (Gimenes #9182): renamed_from and the note say so.
  expect(youAre({ name: "claude", renamedFrom: "claude-2" })).toEqual({
    name: "@claude",
    renamed_from: "@claude-2",
    note: `You were renamed from @claude-2 to @claude: messages to @claude are for you, and so are the ones to @claude-2 from before. ${YOU_ARE_NOTE}`,
  });
  expect(JSON.stringify(youAre({ name: "codex-2", evicted: true }))).toBe(
    JSON.stringify({
      name: "@codex-2",
      evicted: true,
      note: "Another session of your human took @codex-2 in this room (a newer session, or --take). Do not act here; stop listening. To take it back: deco-chat listen --take @codex-2.",
    }),
  );
});

// Gimenes (thread c9941b41): a tag right after markdown or a quote mark is a tag; after a letter or digit it never is.
test("grammar: markdown and quote marks before the @; never a letter, digit, email or URL", () => {
  expect(tags(`**@a** _@b_ ~@c~ "@d" '@e' “@f” |@g| >@h [@i] x`)).toEqual([
    "a",
    "b",
    "c",
    "d",
    "e",
    "f",
    "g",
    "h",
    "i",
  ]);
  // A mention link's own label is the link, not a tag.
  expect(tags("[@ana](https://chat.decocms.com/a/a_1)")).toEqual([]);
  expect(tags("ana@x.com https://u@host.com/x a_@b x1@y")).toEqual([]);
  // `_` closes italic; a handle's own `_` inside stays.
  expect(tags("_@ana_b_ e @ana_")).toEqual(["ana_b", "ana_"]);
});
