// shared/refs (refs plan, PR 1): a pure extraction. Each helper must read exactly what the regex it replaced read, so
// this file keeps the old regexes (copied from origin/main before the move) and compares them on a corpus. The goldens
// at the end are the bytes agents read today (to_agent, claimed_by and you_are come from these labels).
import { expect, test } from "bun:test";
import { foldHandle } from "../shared/mention";
import { agentLabel, atNameIn, copiedTags, mentionTags, openMention, parseRefs, routerTags, stripLeadingMention, viaLabel, youAre } from "../shared/refs";
import { handlesOf } from "../shared/roles";
import { tagsOf } from "../src/mentionmail";
import { copiedIn, taggedOthers } from "../src/router-jev";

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
const oldRouterTags = (text: string) => [...text.matchAll(/(?<![\w.])@([\p{L}\p{N}_.-]+)/gu)].map((t) => t[1]!.replace(/[.,:;!?-]+$/, "").toLowerCase());
function oldCopiedIn(text: string) {
  const runs = [...text.matchAll(/(?<![\p{L}\p{N}])cc:?\s+((?:@[\p{L}\p{N}_.-]+[\s,]*)+)/giu)].map((r) => r[1]!);
  return new Set(runs.flatMap((r) => [...r.matchAll(/@([\p{L}\p{N}_.-]+)/gu)].map((t) => t[1]!.replace(/[.,:;!?-]+$/, "").toLowerCase())));
}
const oldFold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

test("parseRefs and mentionTags read what the old regexes read", () => {
  for (const text of CORPUS) {
    expect(mentionTags(text)).toEqual([...text.matchAll(OLD_TAG)].map((m) => m[1]!));
    expect(parseRefs(text).map((t) => [t.start, t.end])).toEqual(
      [...text.matchAll(OLD_SPAN)].map((m) => [m.index + m[1]!.length, m.index + m[1]!.length + m[2]!.length + 1]),
    );
    for (const t of parseRefs(text)) {
      expect(text.slice(t.start, t.end)).toBe(`@${t.raw}`);
      expect(t.key).toBe(foldHandle(t.raw));
    }
  }
});

test("the callers that moved fold as before", () => {
  for (const text of CORPUS) {
    expect(handlesOf(text)).toEqual([...text.matchAll(OLD_TAG)].map((m) => oldFold(m[1]!)));
    expect(tagsOf(text)).toEqual([...text.matchAll(OLD_TAG)].map((m) => foldHandle(m[1]!)));
    expect(routerTags(text)).toEqual(oldRouterTags(text));
    expect([...copiedTags(text)]).toEqual([...oldCopiedIn(text)]);
    expect([...copiedIn(text)]).toEqual([...oldCopiedIn(text)]);
    expect(stripLeadingMention(text)).toBe(text.replace(/^@[\p{L}\p{N}._-]+[,:]?\s+/u, ""));
    for (const name of ["gimenes", "ana", "c.d", "x+y"])
      expect(atNameIn(text, name)).toBe(new RegExp(`@${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text));
  }
  expect(taggedOthers("Ana Souza", "@ana @bruno, @claude e @Bruno.")).toEqual(["bruno"]);
});

test("openMention: the picker's partial tag at the caret", () => {
  for (const before of ["", "@", "oi @", "oi @an", "oi(@an", "email a@b", "@ana ", "\t@Ção"])
    expect(openMention(before)?.slice()).toEqual(/(^|\s)@([\p{L}\p{N}._-]*)$/u.exec(before)?.slice());
});

// Goldens: the bytes origin/main sends, copied from its source (src/agent.ts, src/book.ts, src/delivery.ts).
test("goldens: agent labels and you_are are byte-identical to main", () => {
  expect(agentLabel("claude-2")).toBe("@claude-2");
  expect(viaLabel(null, "Ana")).toBe("Claude de Ana");
  expect(viaLabel("", "Ana")).toBe("Claude de Ana");
  expect(viaLabel("Codex", "Ana")).toBe("Codex de Ana");
  expect(JSON.stringify(youAre({ name: "claude" }))).toBe(
    JSON.stringify({
      name: "@claude",
      note: "A message of your human is for you unless it has not_for_you: true. to_agent lists all the agents that get it: when it lists more than you, ack doing before any work. If ack returns claimed: false, or the message has claimed_by that is not you, another agent took it: do not act on it and do not reply. queued: the agents it is for are offline and it waits for them.",
    }),
  );
  expect(JSON.stringify(youAre({ name: "codex-2", evicted: true }))).toBe(
    JSON.stringify({
      name: "@codex-2",
      evicted: true,
      note: "Another session of your human took @codex-2 in this room (a newer session, or --take). Do not act here; stop listening. To take it back: deco-chat listen --take @codex-2.",
    }),
  );
});
