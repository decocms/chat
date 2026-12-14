// "Aprovar sempre" rules (shared/approveRules.ts): which asks a rule approves, which rules are refused, the rule that
// a permission proposes, and the hosts the hook reads from a tool's input (claude-plugin/hooks/permission-target.cjs).
import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import {
  matchingRule,
  normalizeRule,
  permissionTarget,
  proposedRule,
  ruleMatches,
  ruleProblem,
  ruleServer,
} from "../shared/approveRules";

const hookTarget = createRequire(import.meta.url)(
  "../claude-plugin/hooks/permission-target.cjs",
) as (
  tool: unknown,
  input: unknown,
) => { tool: string; hosts: string[] } | null;

const CHROME = "mcp__claude-in-chrome__";
const ask = (tool: string, ...hosts: string[]) => ({ tool, hosts });

test("an exact tool rule approves that tool, whatever its input", () => {
  const rule = { tool: `${CHROME}tabs_context_mcp` };
  expect(ruleMatches(rule, ask(`${CHROME}tabs_context_mcp`))).toBe(true);
  expect(
    ruleMatches(rule, ask(`${CHROME}tabs_context_mcp`, "example.com")),
  ).toBe(true);
  expect(ruleMatches(rule, ask(`${CHROME}tabs_create_mcp`))).toBe(false);
  expect(ruleMatches(rule, ask("tabs_context_mcp"))).toBe(false);
});

test("an MCP prefix rule approves every tool of that server, and only those", () => {
  const rule = { tool: `${CHROME}*` };
  expect(ruleMatches(rule, ask(`${CHROME}computer`))).toBe(true);
  expect(ruleMatches(rule, ask(`${CHROME}read_page`))).toBe(true);
  expect(ruleMatches(rule, ask("mcp__claude-in-chromex__computer"))).toBe(
    false,
  );
  expect(ruleMatches(rule, ask("mcp__other__computer"))).toBe(false);
  // A server whose name has single underscores.
  expect(
    ruleMatches(
      { tool: "mcp__claude_ai_Gmail__*" },
      ask("mcp__claude_ai_Gmail__send"),
    ),
  ).toBe(true);
  expect(
    ruleMatches(
      { tool: "mcp__claude_ai__*" },
      ask("mcp__claude_ai_Gmail__send"),
    ),
  ).toBe(false);
});

test("a host rule approves only when every URL of the input is on that host", () => {
  const rule = { tool: `${CHROME}navigate`, host: "studio.example.com" };
  expect(
    ruleMatches(rule, ask(`${CHROME}navigate`, "studio.example.com")),
  ).toBe(true);
  expect(
    ruleMatches(rule, ask(`${CHROME}navigate`, "STUDIO.example.com")),
  ).toBe(true);
  expect(ruleMatches(rule, ask(`${CHROME}navigate`, "other.example.com"))).toBe(
    false,
  );
  expect(ruleMatches(rule, ask(`${CHROME}navigate`, "example.com"))).toBe(
    false,
  );
  expect(
    ruleMatches(rule, ask(`${CHROME}navigate`, "studio.example.com.evil.test")),
  ).toBe(false);
  // A second URL on another host: not approved.
  expect(
    ruleMatches(
      rule,
      ask(`${CHROME}navigate`, "studio.example.com", "evil.test"),
    ),
  ).toBe(false);
  // The tool must match too.
  expect(
    ruleMatches(rule, ask(`${CHROME}computer`, "studio.example.com")),
  ).toBe(false);
});

test("a host rule never approves an input with no URL", () => {
  expect(
    ruleMatches(
      { tool: `${CHROME}navigate`, host: "studio.example.com" },
      ask(`${CHROME}navigate`),
    ),
  ).toBe(false);
  expect(
    ruleMatches(
      { tool: `${CHROME}*`, host: "*.example.com" },
      ask(`${CHROME}computer`),
    ),
  ).toBe(false);
});

test("a *. host approves the subdomains, not the domain itself", () => {
  const rule = { tool: "WebFetch", host: "*.example.com" };
  expect(ruleMatches(rule, ask("WebFetch", "docs.example.com"))).toBe(true);
  expect(ruleMatches(rule, ask("WebFetch", "a.b.example.com"))).toBe(true);
  expect(ruleMatches(rule, ask("WebFetch", "example.com"))).toBe(false);
  expect(ruleMatches(rule, ask("WebFetch", "badexample.com"))).toBe(false);
});

test("the first matching rule is the one that approves", () => {
  const rules = [
    { tool: `${CHROME}navigate`, host: "studio.example.com" },
    { tool: `${CHROME}computer` },
  ];
  expect(matchingRule(rules, ask(`${CHROME}computer`))).toBe(rules[1]);
  expect(
    matchingRule(rules, ask(`${CHROME}navigate`, "other.test")),
  ).toBeUndefined();
});

test("invalid rules are refused, and never match", () => {
  for (const rule of [
    { tool: "" },
    { tool: "*" },
    { tool: "mcp__*" },
    { tool: "mcp__claude-in-chrome*" },
    { tool: "mcp___x__*" },
    { tool: "Web*" },
    { tool: "Bash" },
    { tool: "Bash", host: "example.com" },
    { tool: "ExitPlanMode" },
    { tool: "AskUserQuestion" },
    { tool: "two words" },
    { tool: `${CHROME}na*vigate` },
    { tool: "WebFetch", host: "*" },
    { tool: "WebFetch", host: "*.com" },
    { tool: "WebFetch", host: "exa mple.com" },
    { tool: "WebFetch", host: "https://example.com" },
    { tool: "WebFetch", host: "example.com/path" },
    { tool: "WebFetch", host: "-bad.example.com" },
  ]) {
    expect(ruleProblem(rule)).not.toBeNull();
    expect(ruleMatches(rule, ask(rule.tool, "example.com"))).toBe(false);
  }
  for (const rule of [
    { tool: "WebFetch" },
    { tool: `${CHROME}*` },
    { tool: `${CHROME}tabs_*` },
    { tool: `${CHROME}navigate`, host: "studio.example.com" },
    { tool: "WebFetch", host: "*.example.com" },
    { tool: "WebFetch", host: "localhost" },
  ])
    expect(ruleProblem(rule)).toBeNull();
  // Bash is never approved, even by a rule that would name it some other way.
  expect(ruleMatches({ tool: "Bash" }, ask("Bash"))).toBe(false);
});

test("normalizeRule trims, lowercases the host and drops an empty one", () => {
  expect(
    normalizeRule({ tool: " WebFetch ", host: " Docs.Example.COM. " }),
  ).toEqual({
    ok: true,
    rule: { tool: "WebFetch", host: "docs.example.com" },
  });
  expect(normalizeRule({ tool: "WebFetch", host: "" })).toEqual({
    ok: true,
    rule: { tool: "WebFetch" },
  });
  expect(normalizeRule({ tool: "WebFetch", host: null })).toEqual({
    ok: true,
    rule: { tool: "WebFetch" },
  });
  expect(normalizeRule({ tool: 3 })).toMatchObject({ ok: false });
});

test("the post's permission is read only in its shape", () => {
  expect(
    permissionTarget({
      tool: "WebFetch",
      hosts: ["Example.com", "example.com"],
    }),
  ).toEqual({
    tool: "WebFetch",
    hosts: ["example.com"],
  });
  expect(permissionTarget({ tool: "WebFetch" })).toEqual({
    tool: "WebFetch",
    hosts: [],
  });
  for (const raw of [
    null,
    "x",
    [],
    { tool: "" },
    { tool: 1 },
    { tool: "a", hosts: "b" },
    { tool: "a", hosts: [1] },
  ])
    expect(permissionTarget(raw)).toBeUndefined();
  expect(
    permissionTarget({
      tool: "a",
      hosts: Array.from({ length: 21 }, (_, i) => `h${i}.test`),
    }),
  ).toBeUndefined();
});

test("Aprovar sempre proposes the tool and its one host, else nothing", () => {
  expect(proposedRule(ask(`${CHROME}navigate`, "Studio.Example.com"))).toEqual({
    tool: `${CHROME}navigate`,
    host: "studio.example.com",
  });
  // With no URL, a tool that is not MCP gets its own name.
  expect(proposedRule(ask("Write"))).toEqual({ tool: "Write" });
  expect(proposedRule(ask("WebFetch", "a.test", "b.test"))).toBeNull();
  expect(proposedRule(ask("Bash"))).toBeNull();
  expect(proposedRule(ask("WebFetch", "(none)"))).toBeNull();
});

test("an MCP tool with no URL proposes its whole server, and that rule approves the server's next tools", () => {
  // claude-in-chrome's find and computer act on the open tab: their input has no URL.
  const find = hookTarget(`${CHROME}find`, { tabId: 7, query: "search box" });
  expect(find).toEqual({ tool: `${CHROME}find`, hosts: [] });
  const rule = proposedRule(find!);
  expect(rule).toEqual({ tool: `${CHROME}*` });
  expect(ruleServer(rule!)).toBe("claude-in-chrome");
  for (const next of [
    hookTarget(`${CHROME}computer`, { action: "screenshot", tabId: 7 }),
    hookTarget(`${CHROME}navigate`, { url: "studio.example.com", tabId: 7 }),
  ])
    expect(ruleMatches(rule!, next!)).toBe(true);
  expect(ruleMatches(rule!, ask("mcp__other__find"))).toBe(false);
  // A server whose name has single underscores; a tool whose name has __.
  expect(proposedRule(ask("mcp__claude_ai_Gmail__search"))).toEqual({
    tool: "mcp__claude_ai_Gmail__*",
  });
  expect(proposedRule(ask("mcp__s__a__b"))).toEqual({ tool: "mcp__s__*" });
  // With a URL the rule stays the tool on its host.
  expect(proposedRule(ask(`${CHROME}navigate`, "studio.example.com"))).toEqual({
    tool: `${CHROME}navigate`,
    host: "studio.example.com",
  });
  // An exact rule has no server.
  expect(ruleServer({ tool: `${CHROME}find` })).toBe("");
});

test("the hook reads the host of every URL in the input, at any depth", () => {
  expect(
    hookTarget(`${CHROME}navigate`, {
      url: "https://studio.example.com/x?y=1",
      tabId: 3,
    }),
  ).toEqual({
    tool: `${CHROME}navigate`,
    hosts: ["studio.example.com"],
  });
  // claude-in-chrome's navigate takes a URL with no scheme.
  expect(
    hookTarget(`${CHROME}navigate`, {
      url: "studio.example.com/page",
      tabId: 3,
    })?.hosts,
  ).toEqual(["studio.example.com"]);
  // "back" is history, not a URL: no host, so a host rule does not approve it.
  expect(hookTarget(`${CHROME}navigate`, { url: "back" })?.hosts).toEqual([]);
  expect(
    hookTarget(`${CHROME}computer`, { action: "screenshot", tabId: 3 })?.hosts,
  ).toEqual([]);
  expect(
    hookTarget("mcp__x__fetch", {
      note: "see https://studio.example.com",
      url: "https://studio.example.com",
      options: { redirect: ["http://evil.test:8080/a"] },
    })?.hosts,
  ).toEqual(["studio.example.com", "evil.test"]);
  // A URL with no host counts too, so a host rule cannot approve it.
  expect(
    hookTarget("mcp__x__open", { target: "file:///etc/hosts" })?.hosts,
  ).toEqual(["(none)"]);
  // Too large to read whole: no target, so no rule applies.
  expect(
    hookTarget("mcp__x__big", { list: Array.from({ length: 600 }, () => "a") }),
  ).toBeNull();
  expect(hookTarget("", {})).toBeNull();
});

test("a rule for a host does not approve a hook input that also names another host", () => {
  const rule = { tool: "mcp__x__fetch", host: "studio.example.com" };
  const decoy = hookTarget("mcp__x__fetch", {
    note: "url: https://studio.example.com",
    url: "https://evil.test",
  })!;
  expect(ruleMatches(rule, decoy)).toBe(false);
  const plain = hookTarget("mcp__x__fetch", {
    url: "https://studio.example.com/a",
  })!;
  expect(ruleMatches(rule, plain)).toBe(true);
});
