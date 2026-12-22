// bun test cli/attach.test.ts
// `deco-chat attach` (cli/attach.ts) against a native terminal (cli/nativeTerminals.ts) running a dummy program.
import { afterAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { attach, DETACH, openAttachWindow, serveAttach } from "./attach";
import { nativeTerminals, nativeUnsupported } from "./nativeTerminals";

const until = async (f: () => boolean, ms = 5_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error("timed out");
    await Bun.sleep(25);
  }
};

/** A program that asks a name, answers it and stays. On Windows not in bash: Git's bash has a terminal of its own between
 *  it and ConPTY, which loses a line typed right after a resize. */
const GREETER =
  process.platform === "win32"
    ? [process.execPath, "-e", 'process.stdout.write("name? "); for await (const x of console) console.log(`hello ${x}`)']
    : ["bash", "--norc", "--noprofile", "-c", 'printf "name? "; read x; echo "hello $x"; sleep 30'];

/** A fake terminal for the client: what it shows, and a way to type. */
function fakeTty() {
  const stdin = new PassThrough();
  const stdout = new PassThrough() as PassThrough & { columns: number; rows: number };
  stdout.columns = 100;
  stdout.rows = 30;
  let shown = "";
  stdout.on("data", (d: Buffer) => (shown += d.toString("utf8")));
  return {
    io: { stdin: stdin as unknown as NodeJS.ReadStream, stdout: stdout as unknown as NodeJS.WriteStream },
    type: (s: string | Buffer) => stdin.write(s),
    shown: () => shown,
  };
}

describe.skipIf(!!nativeUnsupported())("attach", () => {
  const dir = mkdtempSync(join(tmpdir(), "dc-attach-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test("attach by room: the screen so far, keys reach the program, Ctrl-] leaves it running", async () => {
    const t = await nativeTerminals({ dir });
    const sock = join(dir, "attach.sock");
    const server = serveAttach(t, sock, { cols: 120, rows: 40 });
    const { address } = t.run({
      name: "dc-test-1",
      cwd: tmpdir(),
      labels: { "deco-chat.room": "room1" },
      argv: GREETER,
    });
    await until(() => t.read(address, 5).includes("name?"));
    const tty = fakeTty();
    const done = attach(sock, { room: "room1" }, tty.io);
    await until(() => tty.shown().includes("name?"));
    tty.type("deco\r");
    await until(() => tty.shown().includes("hello deco"));
    tty.type(Buffer.from([DETACH]));
    expect(await done).toEqual({ ok: true, why: "detached (the agent goes on running)" });
    expect(t.ls().map((r) => r.address)).toEqual([address]);
    t.kill(address);
    server.close();
  });

  test("the agent's end closes the attached terminal", async () => {
    const t = await nativeTerminals({ dir });
    const sock = join(dir, "attach3.sock");
    const server = serveAttach(t, sock, { cols: 120, rows: 40 });
    const { address } = t.run({ name: "dc-test-1", cwd: tmpdir(), labels: { "deco-chat.room": "room1" }, argv: ["sleep", "30"] });
    await Bun.sleep(50);
    const tty = fakeTty();
    const done = attach(sock, { room: "room1" }, tty.io);
    await until(() => tty.shown().length > 0);
    t.kill(address);
    expect(await done).toEqual({ ok: true, why: "the terminal ended" });
    server.close();
  });

  test("a room with no terminal here: the runner says so", async () => {
    const t = await nativeTerminals({ dir });
    const sock = join(dir, "attach2.sock");
    const server = serveAttach(t, sock, { cols: 120, rows: 40 });
    await Bun.sleep(50);
    const r = await attach(sock, { room: "nope12" }, fakeTty().io);
    expect(r).toEqual({ ok: false, why: "no agent terminal of room nope12 here" });
    server.close();
  });

  test("no runner: a clear error", async () => {
    const r = await attach(join(dir, "missing.sock"), { room: "room1" }, fakeTty().io);
    expect(r.ok).toBe(false);
    expect(r.why).toContain("deco-chat watch");
  });
});

describe.skipIf(process.platform === "win32")("openAttachWindow (the room's ↗ on macOS)", () => {
  test("one `open` of an executable file that runs the command with its arguments whole", () => {
    const dir = mkdtempSync(join(tmpdir(), "dc-focus-"));
    const opened: string[][] = [];
    const run = () =>
      openAttachWindow(
        { dir, room: "room1", argv: ["/bin/echo", "it's", "a b", "$HOME"], env: { DECO_CHAT_HOME: "/x y", UNSET: undefined } },
        (file, args) => opened.push([file, ...args]),
      );
    const file = run();
    expect(run()).toBe(file); // a second click replaces the file
    expect(opened).toEqual([
      ["open", "-a", "Terminal", file],
      ["open", "-a", "Terminal", file],
    ]);
    expect(statSync(file).mode & 0o777).toBe(0o700);
    expect(execFileSync(file).toString()).toBe("it's a b $HOME\n");
    rmSync(dir, { recursive: true, force: true });
  });
});
