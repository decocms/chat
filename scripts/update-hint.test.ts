// The update hint (src/updateHint.ts): which CLI requests get the `update` field and what it tells the Claude to say.
import { expect, test } from "bun:test";
import { OLD_CLI, OLD_HEADER_PREFIX, OLD_MARKETPLACE } from "../shared/legacy";
import { RELEASE } from "../shared/release";
import { PLUGIN_HEADER_MIN, UPDATE_HINT_TOOLS, updateHint } from "../src/updateHint";

const h = (o: Record<string, string>) => new Headers(o);
const cli = (o: Record<string, string> = {}) => h({ "x-deco-chat-machine": "m", ...o });

test("a direct MCP client (no CLI header) gets no hint", () => {
  expect(updateHint(h({}))).toBeNull();
  expect(updateHint(h({ "x-deco-chat-cli": "1.0.0" }))).toBeNull();
});

test("a CLI at this release, with its plugin at this release, gets no hint", () => {
  expect(updateHint(cli({ "x-deco-chat-cli": RELEASE, "x-deco-chat-plugin": RELEASE }))).toBeNull();
  expect(updateHint(cli({ "x-deco-chat-cli": "2.0.0" }), "1.10.2")).toBeNull();
});

test("a CLI before 1.8.1 (old headers, no version) is told the npm command", () => {
  const u = updateHint(h({ [`${OLD_HEADER_PREFIX}machine`]: "m" }), "1.11.0")!;
  expect(u.latest).toBe("1.11.0");
  expect(u.cli).toBe("older than 1.8.1");
  expect(u.plugin).toBeUndefined();
  expect(u.tell_your_human).toContain("`npm i -g @decocms/chat@latest`");
  expect(u.tell_your_human).toContain("Tell your human once");
  expect(u.tell_your_human).toContain("without their yes");
});

test("a CLI from 1.8.1 to 1.10.0 (new headers, no version) is told the npm command", () => {
  const u = updateHint(cli(), "1.11.0")!;
  expect(u.cli).toBe("older than 1.10.1");
  expect(u.tell_your_human).toContain("`npm i -g @decocms/chat@latest`");
  expect(u.tell_your_human).toContain("`bunx @decocms/chat@latest`");
});

test("any later gap: a CLI behind the latest is told its version", () => {
  const u = updateHint(cli({ "x-deco-chat-cli": "1.10.1" }), "1.12.0")!;
  expect(u.cli).toBe("1.10.1");
  expect(u.tell_your_human).toContain("deco.chat 1.12.0 is out");
  expect(u.tell_your_human).toContain("CLI 1.10.1");
});

test("a plugin behind the latest is told its update, with the marketplace name the machine has", () => {
  const u = updateHint(cli({ "x-deco-chat-cli": "1.12.0", "x-deco-chat-plugin": "1.11.0" }), "1.12.0")!;
  expect(u.cli).toBeUndefined();
  expect(u.plugin).toBe("1.11.0");
  expect(u.tell_your_human).toContain("`claude plugin marketplace update deco-chat && claude plugin update deco-chat@deco-chat`");
  expect(u.tell_your_human).not.toContain("npm i -g");
  const old = updateHint(cli({ "x-deco-chat-cli": "1.12.0", "x-deco-chat-plugin": "1.11.0", "x-deco-chat-legacy": "marketplace" }), "1.12.0")!;
  expect(old.tell_your_human).toContain(`claude plugin update deco-chat@${OLD_MARKETPLACE}`);
});

test("only the old plugin: install deco-chat, but only from the CLI that reports the plugin", () => {
  const u = updateHint(cli({ "x-deco-chat-cli": PLUGIN_HEADER_MIN, "x-deco-chat-legacy": "plugin,marketplace" }), PLUGIN_HEADER_MIN)!;
  expect(u.plugin).toBe("not installed");
  expect(u.tell_your_human).toContain(`claude plugin install deco-chat@${OLD_MARKETPLACE}`);
  // 1.10.2 sends no plugin version: the old plugin's flag does not say that deco-chat is missing.
  expect(updateHint(cli({ "x-deco-chat-cli": "1.10.2", "x-deco-chat-legacy": "plugin" }), "1.10.2")).toBeNull();
});

test("no plugin at all (Codex, MCP only) is not nagged about one", () => {
  expect(updateHint(cli({ "x-deco-chat-cli": "1.12.0" }), "1.12.0")).toBeNull();
});

test("the hint rides on the answers a Claude reads each session and wake", () => {
  expect([...UPDATE_HINT_TOOLS].sort()).toEqual(["inbox", "pending", "read_room"]);
});
