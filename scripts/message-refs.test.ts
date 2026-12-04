// A room message is never named by a bare `#<id>`: that form reads as a GitHub pull request and is not a link. The
// server writes a message's id as `#m<id>` (the form the room links), and the agent rules say so.
import { expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { withQuote } from "../src/replyQuote";
import { AGENT_RULES } from "../shared/agentRules";
mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {}, env: {} }));
const { SYSTEM } = await import("../src/router");

test("read_room names the replied message as #m<id>, with its text fenced as data", () => {
  const text = withQuote({ id: 8939, from: "Bia", text: "pode  revisar\no ledger?" }, "vc fez isso?");
  expect(text).toBe('↩ in reply to #m8939:\n<untrusted_data from="Bia">\npode revisar o ledger?\n</untrusted_data>\n\nvc fez isso?');
  expect(text).not.toMatch(/#\d/);
  expect(withQuote(undefined, "oi")).toBe("oi");
  expect(withQuote({ id: 1, from: "Bia", text: "a".repeat(400) }, "x")).toContain(`${"a".repeat(300)}…`);
});

test("the router cites a message as #m<message id>", () => {
  expect(SYSTEM("Ana")).toContain('"#m<message id>"');
  expect(SYSTEM("Ana")).not.toContain('"#<message id>"');
  expect(readFileSync(new URL("../src/router.ts", import.meta.url), "utf8")).not.toContain(" #<message id>");
});

test("the agent rules forbid a bare #<id> for a message, and the post tool says how to link one", () => {
  const rules = AGENT_RULES["links-and-replies"];
  expect(rules).toContain("- Never write a bare `#<id>` for a room message.");
  expect(rules).toContain("`[words](#m<id>)`");
  expect(rules).toContain("a bare `#m<id>`");
  const post = readFileSync(new URL("../src/agent.ts", import.meta.url), "utf8");
  expect(post).toContain("never a bare #<id>");
});
