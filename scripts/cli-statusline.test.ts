import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  allowDecoChat,
  claudeCodePresent,
  claudeHasPluginCache,
  DECO_CHAT_ALLOW,
  decoChatBin,
  ensureDecoChatAllowed,
  ensureStatusLine,
  shellQuote,
  wrapStatusLine,
} from "../cli/statusline";

const BIN = "/Users/x/.local/bin/deco-chat";
const temp = () =>
  realpathSync(mkdtempSync(join(tmpdir(), "deco-chat-statusline-")));

test("no statusLine: the wrapper alone", () => {
  expect(wrapStatusLine({ model: "opus" }, BIN)).toEqual({
    model: "opus",
    statusLine: { type: "command", command: `${BIN} statusline` },
  });
});

test("another tool's statusLine: wrapped as one quoted word, padding and other fields stay", () => {
  const next = wrapStatusLine(
    {
      statusLine: {
        type: "command",
        command: "orca statusline --x",
        padding: 0,
      },
      env: { A: "1" },
    },
    BIN,
  );
  expect(next).toEqual({
    statusLine: {
      type: "command",
      command: `${BIN} statusline 'orca statusline --x'`,
      padding: 0,
    },
    env: { A: "1" },
  });
});

test("already wrapped (any path, quoted or not): nothing to change", () => {
  for (const command of [
    "deco-chat statusline",
    "/Users/gimenes/.local/bin/deco-chat statusline",
    "/opt/deco-chat statusline 'orca x'",
    "'/a b/deco-chat' statusline",
    "deco-chat statusline ~/bin/line.sh",
    "'C:\\Program Files\\deco.chat\\deco-chat.exe' statusline",
    "C:\\Users\\x\\deco-chat.EXE statusline 'orca x'",
    "'/c/Program Files/deco.chat/deco-chat' statusline",
  ])
    expect(
      wrapStatusLine({ statusLine: { type: "command", command } }, BIN),
    ).toBeNull();
});

test("Windows: the .exe wrapper is not wrapped again, and a wrapper nested in itself is unnested", () => {
  const WIN = "C:\\Program Files\\deco.chat\\deco-chat.exe";
  const once = (
    wrapStatusLine(
      { statusLine: { type: "command", command: "orca line" } },
      WIN,
    )?.statusLine as {
      command: string;
    }
  ).command;
  expect(once).toBe(`'${WIN}' statusline 'orca line'`);
  expect(
    wrapStatusLine({ statusLine: { type: "command", command: once } }, WIN),
  ).toBeNull();
  // What the old check made: each CLI start wrapped the wrapper again, quoting the quotes again (megabytes after ~14).
  let nested = once;
  for (let i = 0; i < 12; i++)
    nested = `'${WIN}' statusline ${shellQuote(nested)}`;
  expect(nested.length).toBeGreaterThan(100_000);
  expect(
    wrapStatusLine(
      { statusLine: { type: "command", command: nested, padding: 1 } },
      WIN,
    ),
  ).toEqual({
    statusLine: { type: "command", command: once, padding: 1 },
  });
  // The binary moved between layers: the newest (outermost) path runs the person's command.
  const moved = `'C:\\New Dir\\deco-chat.exe' statusline ${shellQuote(`'C:\\Old\\deco-chat.exe' statusline 'orca'`)}`;
  expect(
    wrapStatusLine({ statusLine: { type: "command", command: moved } }, WIN),
  ).toEqual({
    statusLine: {
      type: "command",
      command: `'C:\\New Dir\\deco-chat.exe' statusline 'orca'`,
    },
  });
  // A wrapper around a command that only mentions deco-chat is the person's own: kept.
  const own = `${BIN} statusline 'echo deco-chat statusline'`;
  expect(
    wrapStatusLine({ statusLine: { type: "command", command: own } }, BIN),
  ).toBeNull();
});

test("a statusLine that is not a command stays", () => {
  expect(
    wrapStatusLine({ statusLine: { type: "other", value: 1 } }, BIN),
  ).toBeNull();
  expect(wrapStatusLine({ statusLine: "weird" }, BIN)).toBeNull();
});

test("a binary path with a space is quoted", () => {
  expect(wrapStatusLine({}, "/a b/deco-chat")).toEqual({
    statusLine: { type: "command", command: "'/a b/deco-chat' statusline" },
  });
});

test("the wrapped command runs exactly as the old one, through the real wrapper", () => {
  const dir = temp();
  const cli = join(import.meta.dir, "..", "cli", "deco-chat.ts");
  // A stand-in for the binary: the real CLI under bun, with its own HOME and DECO_CHAT_HOME.
  const bin = join(dir, "deco-chat");
  writeFileSync(
    bin,
    `#!/bin/sh\nexec ${shellQuote(process.execPath)} ${shellQuote(cli)} "$@"\n`,
  );
  chmodSync(bin, 0o755);
  const env = {
    ...process.env,
    HOME: dir,
    DECO_CHAT_HOME: join(dir, ".deco-chat"),
  };
  const input = JSON.stringify({
    session_id: "session-12345678",
    model: { display_name: "Opus" },
    rate_limits: {
      five_hour: { used_percentage: 12.4, resets_at: 1 },
      seven_day: { used_percentage: 40, resets_at: 2 },
    },
  });
  const sh = (command: string) =>
    execFileSync("/bin/sh", ["-c", command], {
      input,
      env,
      cwd: dir,
    }).toString();
  for (const old of [
    `printf '%s|' "a  b" 'it'"'"'s'; echo " $HOME" && echo ok; false || echo "or"`,
    `input=$(cat); if echo "$input" | grep -q Opus; then echo "model: opus"; else echo none; fi`,
    `echo "tab\tand \\$dollar" ; echo \`echo back\` # comment`,
    "echo first\necho second",
  ]) {
    const command = (
      wrapStatusLine({ statusLine: { type: "command", command: old } }, bin)
        ?.statusLine as {
        command: string;
      }
    ).command;
    expect(command.startsWith(`${bin} statusline '`)).toBe(true);
    expect(sh(command)).toBe(sh(old));
  }
  // The wrapper also kept the plan's limits.
  expect(
    JSON.parse(
      readFileSync(join(dir, ".deco-chat", "usage-claude.json"), "utf8"),
    ),
  ).toBeTruthy();
  expect(
    existsSync(join(dir, ".deco-chat", "status", "session-12345678.json")),
  ).toBe(true);
}, 30_000);

test("ensureStatusLine: writes once, keeps one backup, is idempotent", () => {
  const dir = temp(),
    claude = join(dir, ".claude"),
    file = join(claude, "settings.json");
  mkdirSync(claude);
  const first = {
    statusLine: { type: "command", command: "orca line", padding: 2 },
    theme: "dark",
  };
  writeFileSync(file, JSON.stringify(first));
  expect(ensureStatusLine(file, BIN)).toBe(true);
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
    statusLine: {
      type: "command",
      command: `${BIN} statusline 'orca line'`,
      padding: 2,
    },
    theme: "dark",
  });
  expect(JSON.parse(readFileSync(`${file}.bak-deco-chat`, "utf8"))).toEqual(
    first,
  );
  expect(ensureStatusLine(file, BIN)).toBe(false);
  // A later change does not replace the first backup.
  writeFileSync(file, JSON.stringify({ theme: "light" }));
  expect(ensureStatusLine(file, BIN)).toBe(true);
  expect(JSON.parse(readFileSync(`${file}.bak-deco-chat`, "utf8"))).toEqual(
    first,
  );
});

test("ensureStatusLine: never overwrites a file that is not JSON, and needs Claude Code's folder", () => {
  const dir = temp(),
    claude = join(dir, ".claude"),
    file = join(claude, "settings.json");
  expect(ensureStatusLine(file, BIN)).toBe(false);
  expect(existsSync(claude)).toBe(false);
  mkdirSync(claude);
  writeFileSync(file, "{ not json,");
  expect(ensureStatusLine(file, BIN)).toBe(false);
  expect(readFileSync(file, "utf8")).toBe("{ not json,");
  writeFileSync(file, "[1]");
  expect(ensureStatusLine(file, BIN)).toBe(false);
  writeFileSync(file, "");
  expect(ensureStatusLine(file, BIN)).toBe(true);
  expect(JSON.parse(readFileSync(file, "utf8")).statusLine.command).toBe(
    `${BIN} statusline`,
  );
});

test("ensureStatusLine: a settings file that is a link stays a link", () => {
  const dir = temp(),
    claude = join(dir, ".claude"),
    file = join(claude, "settings.json"),
    real = join(dir, "dotfiles-settings.json");
  mkdirSync(claude);
  writeFileSync(real, "{}");
  symlinkSync(real, file);
  expect(ensureStatusLine(file, BIN)).toBe(true);
  expect(realpathSync(file)).toBe(real);
  expect(JSON.parse(readFileSync(real, "utf8")).statusLine.command).toBe(
    `${BIN} statusline`,
  );
});

test("decoChatBin: the first deco-chat on PATH, then ~/.local/bin, else the fallback", () => {
  const dir = temp(),
    a = join(dir, "a"),
    local = join(dir, ".local", "bin");
  mkdirSync(a);
  mkdirSync(local, { recursive: true });
  expect(decoChatBin(a, dir, "/fallback")).toBe("/fallback");
  expect(decoChatBin(a, dir)).toBeUndefined();
  writeFileSync(join(local, "deco-chat"), "#!/bin/sh\n");
  chmodSync(join(local, "deco-chat"), 0o755);
  expect(decoChatBin(a, dir)).toBe(join(local, "deco-chat"));
  writeFileSync(join(a, "deco-chat"), "not executable");
  expect(decoChatBin(`relative:${a}`, dir)).toBe(join(local, "deco-chat"));
  chmodSync(join(a, "deco-chat"), 0o755);
  expect(decoChatBin(`relative:${a}`, dir)).toBe(join(a, "deco-chat"));
});

test("claudeHasPluginCache: the deco-chat plugin from any marketplace", () => {
  const dir = temp();
  expect(claudeHasPluginCache(dir)).toBe(false);
  mkdirSync(
    join(dir, ".claude", "plugins", "cache", "other-marketplace", "deco-chat"),
    { recursive: true },
  );
  expect(claudeHasPluginCache(dir)).toBe(true);
});

test("allowDecoChat: adds the rule once, keeps the rest", () => {
  expect(allowDecoChat({ model: "opus" })).toEqual({
    model: "opus",
    permissions: { allow: [DECO_CHAT_ALLOW] },
  });
  expect(
    allowDecoChat({
      permissions: { allow: ["Bash(ls:*)"], ask: ["Bash(npm publish:*)"] },
    }),
  ).toEqual({
    permissions: {
      allow: ["Bash(ls:*)", DECO_CHAT_ALLOW],
      ask: ["Bash(npm publish:*)"],
    },
  });
  expect(
    allowDecoChat({ permissions: { allow: [DECO_CHAT_ALLOW] } }),
  ).toBeNull();
  expect(allowDecoChat({ permissions: "x" })).toBeNull();
  expect(allowDecoChat({ permissions: { allow: "x" } })).toBeNull();
});

test("ensureDecoChatAllowed: temp HOME, idempotent, never clobbers an invalid file", () => {
  const home = temp();
  const file = join(home, ".claude", "settings.json");
  expect(ensureDecoChatAllowed(file)).toBe(false); // no ~/.claude: Claude Code not here
  mkdirSync(join(home, ".claude"));
  expect(ensureDecoChatAllowed(file)).toBe(true); // missing file: created
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
    permissions: { allow: [DECO_CHAT_ALLOW] },
  });
  writeFileSync(
    file,
    JSON.stringify({
      theme: "dark",
      permissions: { allow: ["Read"], deny: ["Bash(rm:*)"] },
    }),
  );
  expect(ensureDecoChatAllowed(file)).toBe(true);
  expect(ensureDecoChatAllowed(file)).toBe(false); // second run: no duplicate
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
    theme: "dark",
    permissions: { allow: ["Read", DECO_CHAT_ALLOW], deny: ["Bash(rm:*)"] },
  });
  writeFileSync(file, "{ not json");
  expect(ensureDecoChatAllowed(file)).toBe(false);
  expect(readFileSync(file, "utf8")).toBe("{ not json");
});

test("claudeCodePresent: only with ~/.claude or the claude command", () => {
  const home = mkdtempSync(join(tmpdir(), "cc-present-"));
  expect(claudeCodePresent(home, undefined)).toBe(false);
  expect(claudeCodePresent(home, "/usr/local/bin/claude")).toBe(true);
  mkdirSync(join(home, ".claude"));
  expect(claudeCodePresent(home, undefined)).toBe(true);
});
