// bun test cli/claudeProfile.test.ts
import { afterAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkProfile, claudeFiles, profilesSupported, withProfile } from "./claudeProfile";
import { checkFolder } from "./roomFolder";

const root = realpathSync(mkdtempSync(join(tmpdir(), "claude-profile-")));
const home = join(root, "home");
for (const d of [".claude", ".claude-personal", "repo"]) mkdirSync(join(home, d), { recursive: true });
mkdirSync(join(root, "elsewhere"));
writeFileSync(join(home, "file"), "");
symlinkSync(join(home, ".claude-personal"), join(home, ".claude-link"));
symlinkSync(join(root, "elsewhere"), join(home, ".claude-out"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("a room's Claude Code profile", () => {
  test("no profile: Claude Code's own files and the same command", () => {
    expect(claudeFiles("/h")).toEqual({
      config: "/h/.claude.json",
      settings: "/h/.claude/settings.json",
      projects: "/h/.claude/projects",
      plugins: "/h/.claude/plugins/installed_plugins.json",
    });
    const argv = ["claude", "x"];
    expect(withProfile(argv)).toBe(argv);
    for (const none of ["", "  ", "~/.claude", "~/.claude/", join(home, ".claude")])
      expect(checkProfile(none, home)).toEqual({ profile: "" });
  });

  test("a profile holds every file, .claude.json too", () => {
    expect(Object.values(claudeFiles("/h", "/h/.p")).every((f) => f.startsWith("/h/.p/"))).toBe(true);
    expect(claudeFiles("/h", "/h/.p").config).toBe("/h/.p/.claude.json");
  });

  test("the path stays as typed, with no final slash", () => {
    const profile = join(home, ".claude-personal");
    expect(checkProfile("~/.claude-personal", home)).toEqual({ profile });
    expect(checkProfile(`${profile}/`, home)).toEqual({ profile });
    expect(checkProfile("~/.claude-link", home)).toEqual({ profile: join(home, ".claude-link") });
  });

  test("refused as a folder is", () => {
    const cases = { "claude-personal": "absolute", "~/none": "missing", "~/file": "notDir", "~/.claude-out": "outside", "~": "home" } as const;
    for (const [input, error] of Object.entries(cases)) {
      expect(checkProfile(input, home)).toEqual({ error });
      expect(checkFolder(input, home, "room01")).toEqual({ error });
    }
    writeFileSync(join(home, "repo", ".deco-chat"), "room_id=other1\n");
    expect(checkFolder("~/repo", home, "room01")).toEqual({ error: "otherRoom" });
    expect(checkFolder("~/repo", home, "other1")).toEqual({ folder: join(home, "repo") });
  });

  test("it wins over a CLAUDE_CONFIG_DIR that the shell exports", () => {
    const [cmd, ...args] = withProfile(["/bin/sh", "-c", 'printf %s "$CLAUDE_CONFIG_DIR"'], "/h/.my profile");
    const out = execFileSync("/bin/sh", ["-c", 'export CLAUDE_CONFIG_DIR=/rc; exec "$0" "$@"', cmd!, ...args]);
    expect(out.toString()).toBe("/h/.my profile");
  });

  test("not on Windows", () => {
    expect(profilesSupported("win32")).toBe(false);
    expect(profilesSupported("darwin")).toBe(true);
  });
});
