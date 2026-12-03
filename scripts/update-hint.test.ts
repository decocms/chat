// The update hint (src/updateHint.ts): which CLI requests get the `update` field and what it tells the Claude to say.
import { expect, test } from "bun:test";
import { OLD_CLI, OLD_HEADER_PREFIX, OLD_MARKETPLACE } from "../shared/legacy";
import { RELEASE } from "../shared/release";
import { APP_HEADER, PLUGIN_HEADER_MIN, runsInApp, UPDATE_HINT_TOOLS, updateHint } from "../src/updateHint";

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

// The CLI inside the deco.chat app (x-deco-chat-app, Dec 2026): it updates only with the app, which decocms/chat-desktop
// releases with the newest CLI from npm. So it is compared with the CLI of the newest app release, never with this one.
const app = (o: Record<string, string> = {}) => cli({ [APP_HEADER]: "1.11.0", ...o });

test("the app's CLI is not told to update before an app with a newer CLI exists", () => {
  expect(runsInApp(app())).toBe(true);
  expect(runsInApp(cli())).toBe(false);
  // This release is 1.12.0, but the newest app still carries CLI 1.11.5: nothing to say.
  expect(updateHint(app({ "x-deco-chat-cli": "1.11.5" }), "1.12.0", "1.11.5")).toBeNull();
  // The newest app's CLI is unknown (GitHub did not answer, or no release.json): never a hint about the CLI.
  expect(updateHint(app({ "x-deco-chat-cli": "1.11.5" }), "1.12.0", null)).toBeNull();
  expect(updateHint(app({ "x-deco-chat-cli": "1.11.5" }), "1.12.0")).toBeNull();
});

test("the app's CLI behind the newest app's CLI is told the app's update, not npm", () => {
  const u = updateHint(app({ "x-deco-chat-cli": "1.11.5" }), "1.12.0", "1.12.0")!;
  expect(u.cli).toBe("1.11.5");
  expect(u.latest).toBe("1.12.0");
  expect(u.tell_your_human).toContain("a deco.chat app with CLI 1.12.0 is out");
  expect(u.tell_your_human).toContain("app's CLI 1.11.5");
  expect(u.tell_your_human).toContain("Instalar atualização");
  expect(u.tell_your_human).not.toContain("npm i -g");
});

test("an npm CLI keeps the old rule, whatever the app has", () => {
  const u = updateHint(cli({ "x-deco-chat-cli": "1.11.5" }), "1.12.0", "1.11.5")!;
  expect(u.cli).toBe("1.11.5");
  expect(u.tell_your_human).toContain("deco.chat 1.12.0 is out");
  expect(u.tell_your_human).toContain("`npm i -g @decocms/chat@latest`");
});

test("the app's CLI is current but its plugin is behind: the plugin hint, against this release", () => {
  const u = updateHint(app({ "x-deco-chat-cli": "1.11.5", "x-deco-chat-plugin": "1.11.0" }), "1.12.0", "1.11.5")!;
  expect(u.cli).toBeUndefined();
  expect(u.plugin).toBe("1.11.0");
  expect(u.latest).toBe("1.12.0");
  expect(u.tell_your_human).toContain("deco.chat 1.12.0 is out");
  expect(u.tell_your_human).not.toContain("Instalar atualização");
});
