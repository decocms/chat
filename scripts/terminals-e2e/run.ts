// The runner's terminals end to end (deco.chat thread 44271470): the real `deco-chat watch` against a fake deco.chat
// server on loopback, with a fake `claude` in a real terminal, and the real herdr-core (`hc`) when HC_BIN names one.
//   bun scripts/terminals-e2e/run.ts
// ONLY on a computer with no agents of its own (CI): the runner's failsafe ends each process of the user that carries an
// agent's launch token outside its own terminals, whatever HOME it runs with. So it refuses to run without CI=true.
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { attach, attachPath, DETACH } from "../../cli/attach";

if (process.env.CI !== "true") throw new Error("only on CI: this runner would end the agents of the person's own runner");

const root = join(import.meta.dir, "..", "..");
const win = process.platform === "win32";
const exe = win ? ".exe" : "";
// macOS: a socket path has at most 104 characters, and its temp folder alone has 50.
const work = mkdtempSync(join(win ? tmpdir() : "/tmp", "dc-e2e-"));
const bin = join(work, "bin");
mkdirSync(bin);
const build = (args: string[]) => {
  const r = Bun.spawnSync(["bun", "build", ...args], { cwd: root, stdout: "inherit", stderr: "inherit" });
  if (r.exitCode !== 0) throw new Error(`bun build ${args.join(" ")}`);
};
build([join(import.meta.dir, "fake-claude.ts"), "--compile", "--outfile", join(bin, `claude${exe}`)]);
// The same as npm installs it on Windows: a .cmd that runs a script.
const shims = join(work, "shims");
mkdirSync(join(shims, "node_modules", "claude"), { recursive: true });
build([join(import.meta.dir, "fake-claude.ts"), "--target", "node", "--outfile", join(shims, "node_modules", "claude", "cli.js")]);
writeFileSync(join(shims, "node_modules", "claude", "package.json"), '{"type":"module"}');
writeFileSync(join(shims, "claude.cmd"), '@ECHO off\r\nSETLOCAL\r\nSET dp0=%~dp0\r\n"node"  "%dp0%\\node_modules\\claude\\cli.js" %*\r\n');
// The CLI as people get it: the npm file (Node or Bun runs it), and the app's compiled binary.
const cli = join(work, "cli.mjs");
build(["cli/deco-chat.ts", "--outfile", cli, "--target", "node", "--format", "esm"]);
const compiled = join(work, `deco-chat${exe}`);
build([cli, "--compile", "--outfile", compiled]);

const ROOM = "e2eroom12345";
const AGENT = `a_${"1".repeat(32)}`;
type Start = { event: string; pid: number; tty?: boolean; resumed?: boolean; session?: string; profile?: string; room?: string; token?: boolean };

const until = async (what: string, f: () => unknown, ms = 60_000) => {
  const t0 = Date.now();
  while (!(await f())) {
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
    await Bun.sleep(100);
  }
};
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** A computer: its own HOME, its own machine, one agent that the server wants on it. */
function computer(name: string, o: { hc?: boolean; bun?: boolean; shim?: boolean } = {}) {
  const home = join(work, name);
  const deco = join(home, ".deco-chat");
  mkdirSync(deco, { recursive: true });
  const own = join(home, "tools");
  mkdirSync(own);
  if (o.hc) {
    copyFileSync(process.env.HC_BIN!, join(own, `hc${exe}`));
    chmodSync(join(own, `hc${exe}`), 0o755);
    if (win) cpSync(join(dirname(process.env.HC_BIN!), "conpty"), join(own, "conpty"), { recursive: true });
  }
  if (o.bun) copyFileSync(process.execPath, join(own, `bun${exe}`));
  if (o.bun && !win) chmodSync(join(own, "bun"), 0o755);
  const log = join(home, "claude.ndjson");
  writeFileSync(log, "");
  const machine = `m_${"2".repeat(32)}`;
  writeFileSync(join(deco, "machine.json"), JSON.stringify({ id: machine }));
  const events = () => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Start);
  const starts = () => events().filter((e) => e.event === "start");
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      if (new URL(req.url).pathname !== "/mcp" || req.method !== "POST") return new Response("no", { status: 404 });
      const m = (await req.json()) as { id?: number; method: string; params?: { name?: string } };
      const desired = [
        { agent_id: AGENT, room_id: ROOM, title: "Teste", name: "teste", kind: "claude", machine, token: `${AGENT}:${"3".repeat(32)}`, epoch: 1, session: starts().at(-1)?.session ?? null },
      ];
      const result =
        m.method === "tools/list"
          ? { tools: [{ name: "claude_rooms", description: "", inputSchema: { type: "object", properties: {} } }] }
          : m.method === "tools/call"
            ? { content: [{ type: "text", text: m.params?.name === "claude_rooms" ? JSON.stringify({ desired, kill: [] }) : "{}" }] }
            : { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "fake", version: "1" } };
      return Response.json({ jsonrpc: "2.0", id: m.id ?? null, result });
    },
  });
  writeFileSync(
    join(deco, "session.json"),
    JSON.stringify({ origin: `http://127.0.0.1:${server.port}`, client_id: "e2e", access_token: "e2e", refresh_token: "e2e", expires_at: Date.now() + 86_400_000 }),
  );
  const system = win
    ? [join(process.env.SystemRoot!, "System32"), process.env.SystemRoot!, join(process.env.SystemRoot!, "System32", "WindowsPowerShell", "v1.0")]
    : ["/usr/bin", "/bin", "/usr/sbin", "/sbin"];
  // The agent starts through the login shell, which sets PATH again.
  const path = [o.shim ? shims : bin, own, dirname(process.env.NODE_BIN || Bun.which("node")!), ...system].join(delimiter);
  if (!win) for (const f of [".bash_profile", ".bashrc"]) writeFileSync(join(home, f), `export PATH='${path}'\n`);
  const keep = win ? ["SystemRoot", "SystemDrive", "TEMP", "TMP", "ComSpec", "PATHEXT", "ProgramData", "ProgramFiles", "NUMBER_OF_PROCESSORS", "OS"] : ["LANG", "TMPDIR"];
  const env: Record<string, string> = {
    ...Object.fromEntries(keep.flatMap((k) => (process.env[k] ? [[k, process.env[k]!]] : []))),
    HOME: home,
    USERPROFILE: home,
    APPDATA: join(home, "AppData", "Roaming"),
    LOCALAPPDATA: join(home, "AppData", "Local"),
    XDG_STATE_HOME: join(home, "state"),
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_RUNTIME_DIR: join(home, "run"),
    PATH: path,
    SHELL: "/bin/bash",
    FAKE_CLAUDE_LOG: log,
    DECO_CHAT_HERDR_PORT: String(20_000 + Math.floor(Math.random() * 20_000)),
    DECO_CHAT_NO_PLUGIN_UPDATE: "1",
    // ↗ on macOS: Terminal starts with the HOME of the logged-in person, not this one.
    DECO_CHAT_HOME: join(home, ".deco-chat"),
  };
  mkdirSync(env.XDG_RUNTIME_DIR!, { recursive: true, mode: 0o700 });
  /** `watch` (or another command), with what it prints. */
  const start = (argv: string[], more: Record<string, string> = {}) => {
    let out = "", stdout = "";
    const p = Bun.spawn(argv, { cwd: home, env: { ...env, ...more }, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
    const read = async (s: ReadableStream<Uint8Array>, isOut: boolean) => {
      for await (const d of s) {
        const t = new TextDecoder().decode(d);
        out += t;
        if (isOut) stdout += t;
      }
    };
    void read(p.stdout, true);
    void read(p.stderr, false);
    return {
      p,
      out: () => out,
      stdout: () => stdout,
      /** Stopped the way the app stops it (its stdin ends), else a signal. */
      async stop() {
        if (argv.includes("--app")) p.stdin.end();
        else p.kill();
        await p.exited;
      },
    };
  };
  const hc = (...args: string[]) => Bun.spawnSync([join(own, `hc${exe}`), ...args], { env, cwd: home });
  return { home, deco, own, env, events, starts, start, hc, log: () => (existsSync(join(deco, "runner.log")) ? readFileSync(join(deco, "runner.log"), "utf8") : ""), registry: () => [...new Bun.Glob("pty-*.json").scanSync(join(deco, "terminals"))], end: () => void server.stop(true) };
}

// hc on Windows looks a program up in the PATH of the person's registry, not in its caller's. (This runs on CI only.)
if (win) Bun.spawnSync(["reg", "add", "HKCU\\Environment", "/v", "Path", "/t", "REG_EXPAND_SZ", "/d", bin, "/f"]);

const node = process.env.NODE_BIN || Bun.which("node")!;
const failed: string[] = [];
async function scenario(name: string, f: (use: (c: ReturnType<typeof computer>) => ReturnType<typeof computer>) => Promise<void>) {
  const t0 = Date.now();
  const used: ReturnType<typeof computer>[] = [];
  try {
    await f((c) => (used.push(c), c));
    console.info(`PASS ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    failed.push(name);
    console.error(`FAIL ${name}: ${(e as Error).message}`);
    for (const c of used) console.error(`--- runner.log\n${c.log().slice(-6000)}\n--- claude\n${JSON.stringify(c.events(), null, 1)}`);
  }
  for (const c of used) {
    if (existsSync(join(c.own, `hc${exe}`))) c.hc("server", "stop");
    try {
      process.kill((JSON.parse(readFileSync(join(c.deco, "hub.json"), "utf8")) as { pid: number }).pid);
    } catch {}
    for (const s of c.starts()) if (alive(s.pid)) process.kill(s.pid, "SIGKILL");
    c.end();
  }
}
const expect = (ok: unknown, what: string) => {
  if (!ok) throw new Error(what);
};

for (const [how, argv, bun] of [
  ["the app's compiled CLI", [compiled, "watch", "--app"], false],
  ["the npm CLI under Node, with a bun on PATH", [node, cli, "watch", "--verbose"], true],
] as const)
  await scenario(`native is the default: ${how}`, async (use) => {
    const c = use(computer(`native-${bun ? "npm" : "app"}`, { bun, shim: bun && win, hc: !!process.env.HC_BIN }));
    const w = c.start([...argv]);
    await until("the agent starts", () => c.starts().length || w.p.exitCode !== null);
    expect(w.p.exitCode === null, `watch ended: ${w.out()}`);
    const [s] = c.starts();
    expect(s!.tty && s!.room === ROOM && s!.token, `the agent's terminal and environment: ${JSON.stringify(s)}`);
    expect(w.out().includes("terminals: native"), `says native: ${w.out()}`);
    if (!bun) expect(w.stdout() === "", `--app prints nothing on stdout: ${w.stdout()}`);
    expect(c.registry().length === 1, "one registry file");
    // Attach, type, read the answer, leave it running. Many times, each at another size and typing at once: the PTY
    // resizes while the keys come.
    for (let i = 0; i < 25; i++) {
      const stdin = new PassThrough();
      const stdout = Object.assign(new PassThrough(), { columns: 80 + i, rows: 24 + (i % 9) });
      let shown = "";
      stdout.on("data", (d: Buffer) => (shown += d.toString("utf8")));
      const done = attach(attachPath(join(c.deco, "terminals")), { room: ROOM }, { stdin: stdin as unknown as NodeJS.ReadStream, stdout: stdout as unknown as NodeJS.WriteStream });
      await until(`attach ${i} shows the screen`, () => (i ? shown.length > 20 : shown.includes("fake claude")), 10_000);
      stdin.write(`hello-${i}\r`);
      await until(`the agent answers attach ${i}: ${JSON.stringify(shown.slice(-300))}`, () => shown.includes(`you said hello-${i}`), 10_000);
      stdin.write(Buffer.from([DETACH]));
      expect((await done).ok, "detached");
    }
    expect(alive(s!.pid), "the agent goes on after detach");
    // The room's ↗: a window of its own attaches (macOS, Windows); Linux answers with the command.
    const { origin } = JSON.parse(readFileSync(join(c.deco, "session.json"), "utf8")) as { origin: string };
    const click = async () => {
      const r = await fetch(`http://127.0.0.1:${c.env.DECO_CHAT_HERDR_PORT}/focus?room=${ROOM}`, { headers: { origin } });
      return { ok: r.ok, status: r.status, said: await r.text() };
    };
    // The runner knows the room's terminal from its next pass on (15 s).
    let focus = { ok: false, status: 0, said: "" };
    await until("↗ knows the terminal", async () => !(focus = await click()).said.includes("Nenhum agent"), 30_000);
    const { said } = focus;
    if (process.platform === "linux") expect(focus.status === 404 && said.includes(`deco-chat attach ${ROOM}`), `↗: ${said}`);
    else {
      expect(focus.ok, `↗: ${said}`);
      await until("↗ attaches", () => c.log().split("attached to terminal").length - c.log().split("detached from terminal").length === 1, 20_000);
    }
    // The runner ends: its agent ends too, and the next start resumes the conversation.
    await w.stop();
    await until("the agent ends with the runner", () => !alive(s!.pid), 20_000);
    const again = c.start([...argv]);
    await until("the agent opens again", () => c.starts().length === 2);
    expect(c.starts()[1]!.resumed && c.starts()[1]!.session === s!.session, "with its conversation");
    await again.stop();
  });

await scenario("neither Bun nor hc: watch says what to install and exits 1", async (use) => {
  const c = use(computer("nothing"));
  const w = c.start([node, cli, "watch"]);
  expect((await w.p.exited) === 1, "exit 1");
  await Bun.sleep(200);
  expect(w.out().includes("bun.sh/install"), `the notice: ${w.out()}`);
  const d = c.start([node, cli, "doctor", "--json"]);
  await d.p.exited;
  await Bun.sleep(200);
  expect(/"id":\s*"terminals",\s*"status":\s*"warn"/.test(d.out()), `doctor warns: ${d.out().slice(0, 3000)}`);
});

if (process.env.HC_BIN) {
  await scenario("--terminals hc uses hc, and going back to native moves only the runner's agents", async (use) => {
    const c = use(computer("hc", { hc: true }));
    c.hc("run", "--bg", "--name", "mine", "--", ...(win ? ["cmd", "/c", "pause"] : ["sleep", "600"]));
    const w = c.start([compiled, "watch", "--app", "--terminals", "hc"]);
    await until("the agent starts in hc", () => c.starts().length || w.p.exitCode !== null);
    expect(w.p.exitCode === null, `watch ended: ${w.out()}`);
    expect(w.out().includes("herdr-core (hc), as asked"), `says hc: ${w.out()}`);
    const [s] = c.starts();
    if (win) console.info(`hc gave its agent the profile ${s!.profile}; the runner's is ${c.home}`);
    expect(!existsSync(join(c.deco, "terminals")) || !c.registry().length, "no native terminal");
    await Bun.sleep(3_000); // hc finds which agent runs in it
    await w.stop();
    expect(alive(s!.pid), "an hc terminal outlives the runner");
    const n = c.start([compiled, "watch", "--app"]);
    await until("the agent opens in a native terminal", () => c.starts().length === 2);
    expect(!alive(s!.pid), "not twice: the one in hc ended before");
    expect(c.starts()[1]!.resumed && c.starts()[1]!.session === s!.session, "with its conversation");
    const ls = c.hc("ls").stdout.toString();
    expect(ls.includes('"name":"mine"') && !ls.includes('"name":"dc-'), `the person's own terminal stays in hc: ${ls}`);
    await n.stop();
  });

  // Windows has no way to read a process's environment, so there the runner cannot find that agent.
  if (win) console.info("SKIP an update took hc away: not covered on Windows");
  else await scenario("an update took hc away: the agent left in it ends before a native one opens", async (use) => {
    const c = use(computer("hc-gone", { hc: true }));
    const w = c.start([compiled, "watch", "--app", "--terminals", "hc"]);
    await until("the agent starts in hc", () => c.starts().length);
    const [s] = c.starts();
    await Bun.sleep(21_000); // the leftover check spares a process younger than 20 s
    await w.stop();
    expect(alive(s!.pid), "it outlives the runner");
    const hidden = join(c.home, `gone${exe}`);
    copyFileSync(join(c.own, `hc${exe}`), hidden);
    await Bun.file(join(c.own, `hc${exe}`)).delete();
    const n = c.start([compiled, "watch", "--app"]);
    await until("the agent opens in a native terminal", () => c.starts().length === 2);
    expect(!alive(s!.pid), "not twice");
    expect(c.starts()[1]!.resumed, "with its conversation");
    await n.stop();
    copyFileSync(hidden, join(c.own, `hc${exe}`)); // to stop its server
    if (!win) chmodSync(join(c.own, "hc"), 0o755);
  });

  await scenario("a watch from before the native default, under Node: the new runner stays in hc", async (use) => {
    const c = use(computer("old-watch", { hc: true, bun: true }));
    const w = c.start([node, cli, "herdr", "--core"], { DECO_CHAT_RUNNER: "1", DECO_CHAT_HC: join(c.own, `hc${exe}`) });
    await until("the agent starts", () => c.starts().length || w.p.exitCode !== null);
    expect(w.out().includes("herdr-core (hc), because"), `says why: ${w.out()}`);
    await w.stop();
  });
}

if (failed.length) {
  console.error(`${failed.length} failed: ${failed.join("; ")}`);
  process.exit(1);
}
process.exit(0);
