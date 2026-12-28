// bun test cli/claudeProfile.test.ts
import { afterAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkProfile, claudeFiles, machineAccount, profileRefusal, profilesSupported, unsafeDir, withProfile } from "./claudeProfile";
import { checkFolder } from "./roomFolder";

const root = realpathSync(mkdtempSync(join(tmpdir(), "claude-profile-")));
const home = join(root, "home");
for (const d of [".claude", ".claude-personal", "repo"]) mkdirSync(join(home, d), { recursive: true, mode: 0o755 });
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

  test("refused when another user owns the folder or can write in it", () => {
    const dir = join(home, ".claude-shared");
    mkdirSync(dir);
    symlinkSync(dir, join(home, ".claude-shared-link"));
    for (const [mode, unsafe] of [[0o777, true], [0o775, true], [0o757, true], [0o755, false], [0o700, false]] as const) {
      chmodSync(dir, mode);
      const refused = { error: "unsafe" } as const;
      expect(checkProfile("~/.claude-shared", home)).toEqual(unsafe ? refused : { profile: dir });
      expect(checkProfile("~/.claude-shared-link", home)).toEqual(unsafe ? refused : { profile: `${dir}-link` });
    }
    expect(unsafeDir(dir)).toBe(false);
    expect(unsafeDir(dir, process.getuid!() + 1)).toBe(true);
    // ~/.claude is Claude Code's own folder, not a profile: no new rule for it.
    chmodSync(join(home, ".claude"), 0o777);
    expect(checkProfile("~/.claude", home)).toEqual({ profile: "" });
    chmodSync(join(home, ".claude"), 0o755);
  });

  test("checked again when the agent opens", () => {
    const link = join(home, ".claude-moves");
    const to = (target: string) => {
      rmSync(link, { force: true });
      symlinkSync(target, link);
      return profileRefusal(link, home);
    };
    expect(to(join(home, ".claude-personal"))).toBeUndefined();
    expect(to(join(root, "elsewhere"))).toBe("is outside the home folder");
    expect(to(join(home, "file"))).toBe("is not a folder");
    expect(to(join(home, "none"))).toBe("does not exist");
    expect(to(join(home, ".claude"))).toBe("now leads to ~/.claude");
    unlinkSync(link);
    expect(profileRefusal(link, home)).toBe("does not exist");
    expect(profileRefusal("~/.claude-personal", home)).toBe("is not a full path");
    chmodSync(join(home, ".claude-personal"), 0o777);
    expect(profileRefusal(join(home, ".claude-personal"), home)).toContain("other users can write in it");
    chmodSync(join(home, ".claude-personal"), 0o755);
  });

  test("the machine's plan usage is only from ~/.claude", () => {
    for (const dir of [undefined, "", join(home, ".claude"), join(home, ".claude/")]) expect(machineAccount(dir, home)).toBe(true);
    for (const dir of [join(home, ".claude-personal"), join(home, "none")]) expect(machineAccount(dir, home)).toBe(false);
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
