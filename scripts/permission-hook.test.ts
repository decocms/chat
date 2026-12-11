// The plugin's PermissionRequest hook (claude-plugin/hooks/permission.sh) with a fake deco-chat CLI and a fake
// transcript: an answer in the terminal (Claude Code writes the call's tool_result) closes the room question, and an
// answer in the room still goes back to Claude.
import { expect, test } from "bun:test";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HOOK = join(import.meta.dir, "../claude-plugin/hooks/permission.sh");
const ASK = 42;

/** A fake `deco-chat call`: post gives message 42, permission_wait answers with the file `answer` (else no decision
 *  after 1 s), and each call is logged. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "dc-permission-"));
  const bin = join(dir, "bin");
  Bun.spawnSync(["mkdir", bin]);
  writeFileSync(
    join(bin, "deco-chat"),
    `#!/bin/sh
echo "$2 $3" >> "${dir}/calls"
case "$2" in
  post) if [ -n "$OLD_SERVER" ] && printf %s "$3" | grep -q '"permission"'; then echo '{"ok":false,"error":"unknown argument permission for post; it takes: room_id, text, choices"}'; else echo '{"ok":true,"id":${ASK}}'; fi ;;
  permission_wait) if [ -f "${dir}/answer" ]; then echo "{\\"decision\\":\\"$(cat "${dir}/answer")\\"}"; else sleep 1; echo '{"decision":null}'; fi ;;
  *) echo '{"ok":true}' ;;
esac
`,
  );
  chmodSync(join(bin, "deco-chat"), 0o755);
  const transcript = join(dir, "session.jsonl");
  writeFileSync(transcript, "");
  const line = (o: unknown) => appendFileSync(transcript, `${JSON.stringify(o)}\n`);
  return {
    dir,
    transcript,
    use: (id: string, name: string, input: Record<string, unknown>) =>
      line({
        type: "assistant",
        message: { role: "assistant", content: [{ type: "tool_use", id, name, input }] },
      }),
    result: (id: string, content = "ok") =>
      line({
        type: "user",
        message: { role: "user", content: [{ type: "tool_result", content, tool_use_id: id }] },
      }),
    calls: () => (existsSync(join(dir, "calls")) ? readFileSync(join(dir, "calls"), "utf8") : ""),
    start: (input: Record<string, unknown>, env: Record<string, string> = {}) => {
      const proc = Bun.spawn(["sh", HOOK], {
        stdin: new Blob([
          JSON.stringify({
            session_id: "11111111-2222-3333-4444-555555555555",
            transcript_path: transcript,
            hook_event_name: "PermissionRequest",
            tool_name: "Bash",
            tool_input: input,
          }),
        ]),
        stdout: "pipe",
        stderr: "ignore",
        cwd: dir,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          DECO_CHAT_ROOM: "abcdefabcdef",
          DECO_CHAT_PERMISSION_WAIT: "30",
          ...env,
        },
      });
      return {
        proc,
        out: () => new Response(proc.stdout).text(),
      };
    },
  };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const closed = `permission_close {"message_id":${ASK}}`;

test("an approve in the terminal closes the room question when the call's result is in the transcript", async () => {
  const f = fixture();
  const hook = f.start({ command: "ls", description: "List files" });
  await sleep(500);
  f.use("toolu_A", "Bash", { command: "ls", description: "List files" });
  await sleep(2500);
  expect(f.calls()).not.toContain("permission_close");
  f.result("toolu_A", "a b c");
  expect(await hook.proc.exited).toBe(0);
  expect(await hook.out()).toBe("");
  expect(f.calls()).toContain(closed);
}, 15_000);

test("with parallel calls, only the result of this request's call closes it (a deny in the terminal)", async () => {
  const f = fixture();
  // A call with the same input that ended before the hook started is an earlier one.
  f.use("toolu_old", "Bash", { command: "rm -rf build" });
  f.result("toolu_old");
  const hook = f.start({ command: "rm -rf build" });
  f.use("toolu_A", "Bash", { command: "rm -rf build" });
  f.use("toolu_B", "Bash", { command: "git push" });
  f.result("toolu_B", "The user doesn't want to proceed with this tool use.");
  await sleep(3000);
  expect(f.calls()).not.toContain("permission_close");
  f.result("toolu_A", "The user doesn't want to proceed with this tool use.");
  expect(await hook.proc.exited).toBe(0);
  expect(await hook.out()).toBe("");
  expect(f.calls()).toContain(closed);
}, 15_000);

test("an answer in the room still goes back to Claude, and the room question is not closed", async () => {
  const f = fixture();
  const hook = f.start({ command: "ls" });
  f.use("toolu_A", "Bash", { command: "ls" });
  await sleep(1500);
  writeFileSync(join(f.dir, "answer"), "allow");
  expect(await hook.proc.exited).toBe(0);
  expect(JSON.parse(await hook.out())).toEqual({
    hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } },
  });
  expect(f.calls()).not.toContain("permission_close");
}, 15_000);

test("Claude Code ending the hook closes the room question", async () => {
  const f = fixture();
  const hook = f.start({ command: "ls" });
  await sleep(1500);
  hook.proc.kill("SIGTERM");
  await hook.proc.exited;
  expect(f.calls()).toContain(closed);
}, 15_000);

test("the post carries the tool and the URL hosts for the room's Aprovar sempre rules", async () => {
  const f = fixture();
  const hook = f.start({ command: "curl https://example.com", description: "Fetch" });
  await sleep(1500);
  hook.proc.kill("SIGTERM");
  await hook.proc.exited;
  // The fake CLI's log is `echo`, which may turn the text's \n into lines: look for the field itself.
  expect(f.calls()).toContain('"permission":{"tool":"Bash","hosts":[]}');
}, 15_000);

test("a server before 1.10.125 refuses the permission argument: the same ask goes again without it", async () => {
  const f = fixture();
  const hook = f.start({ command: "ls", description: "List files" }, { OLD_SERVER: "1" });
  await sleep(1500);
  writeFileSync(join(f.dir, "answer"), "allow");
  expect(await hook.proc.exited).toBe(0);
  expect(JSON.parse(await hook.out())).toEqual({
    hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } },
  });
  expect(f.calls().match(/^post \{/gm)?.length).toBe(2);
  // The second post is the full ask (its summary), not the tool-name-only fallback.
  expect(f.calls()).not.toContain("O comando não pôde vir pra sala");
  expect(f.calls()).toContain("List files");
}, 15_000);
