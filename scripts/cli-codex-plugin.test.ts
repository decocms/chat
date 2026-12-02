// The runner's check for the deco-chat plugin in Codex (cli/codexPlugin.ts): the fast `codex plugin list --json`.
import { expect, test } from "bun:test";
import { OLD_MARKETPLACE } from "../cli/legacy";
import { CODEX_INSTALLED_ARGS, codexHasDecoChat } from "../cli/codexPlugin";

const list = (installed: unknown[]) => JSON.stringify({ installed, available: [] });

test("the check lists only the installed plugins, as JSON (not every marketplace: 66 s, 3.4 MB)", () => {
  expect(CODEX_INSTALLED_ARGS).toEqual(["plugin", "list", "--json"]);
  expect(CODEX_INSTALLED_ARGS).not.toContain("--available");
});

test("the deco-chat plugin installed (output of Codex 0.173)", () => {
  expect(codexHasDecoChat(list([{ pluginId: "deco-chat@deco-chat", installed: true, enabled: true }]))).toBe(true);
});

test("the plugin from the old marketplace counts", () => {
  expect(codexHasDecoChat(list([{ pluginId: "deco-chat@" + OLD_MARKETPLACE, installed: true }]))).toBe(true);
});

test("other plugins only, or none, is not installed", () => {
  expect(codexHasDecoChat(list([{ pluginId: "parity@parity", installed: true }]))).toBe(false);
  expect(codexHasDecoChat(list([]))).toBe(false);
});

test("output that is not the JSON list throws (an older Codex): the runner installs", () => {
  expect(() => codexHasDecoChat("PLUGIN  STATUS\n")).toThrow();
  expect(() => codexHasDecoChat("{}")).toThrow();
});
