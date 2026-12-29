// The runner's terminals end to end (deco.chat thread 44271470): the real `deco-chat watch` against a fake deco.chat
// server on loopback, with a fake `claude` in a real terminal, and the real herdr-core (`hc`) that HC_BIN names.
//   HC_BIN=<herdr-core> CI=true bun scripts/terminals-e2e/run.ts [part of a scenario's name]
// ONLY where no agent of a person runs (CI, or a container with another user): the runner's failsafe ends each process of
// the user that carries an agent's launch token outside its own terminals, whatever HOME it runs with. The person's own
// runner does the same to the ones here, also from outside a process namespace. So it refuses to run without CI=true.
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";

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
function computer(name: string, o: { /** On PATH; `shell`: only on the login shell's PATH; `app`: only beside the app's CLI. */ hc?: "path" | "shell" | "app"; bun?: boolean; shim?: boolean } = {}) {
  const home = join(work, name);
  const deco = join(home, ".deco-chat");
  mkdirSync(deco, { recursive: true });
  const own = join(home, "tools");
  mkdirSync(own);
  const hcDir = o.hc === "path" ? own : join(home, "herdr");
  const hcFile = join(hcDir, `hc${exe}`);
  mkdirSync(hcDir, { recursive: true });
  if (o.hc) {
    copyFileSync(process.env.HC_BIN!, hcFile);
    chmodSync(hcFile, 0o755);
    if (win) cpSync(join(dirname(process.env.HC_BIN!), "conpty"), join(hcDir, "conpty"), { recursive: true });
  }
  if (o.bun) copyFileSync(process.execPath, join(own, `bun${exe}`));
  if (o.bun && !win) chmodSync(join(own, "bun"), 0o755);
  const log = join(home, "claude.ndjson");
  writeFileSync(log, "");
  const machine = `m_${"2".repeat(32)}`;
  writeFileSync(join(deco, "machine.json"), JSON.stringify({ id: machine }));
  const events = () => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Start);
  const starts = () => events().filter((e) => e.event === "start");
  /** The calls that the server got. */
  const calls: Record<string, unknown>[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      if (new URL(req.url).pathname !== "/mcp" || req.method !== "POST") return new Response("no", { status: 404 });
      const m = (await req.json()) as { id?: number; method: string; params?: { name?: string; arguments?: Record<string, unknown> } };
      if (m.method === "tools/call") calls.push({ tool: m.params?.name ?? "", ...m.params?.arguments });
      const desired = [
        { agent_id: AGENT, room_id: ROOM, title: "Teste", name: "teste", kind: "claude", machine, token: `${AGENT}:${"3".repeat(32)}`, epoch: 1, session: starts().at(-1)?.session ?? null },
      ];
      const result =
        m.method === "tools/list"
          ? { tools: ["claude_rooms", "ack"].map((name) => ({ name, description: "", inputSchema: { type: "object", properties: {} } })) }
          : m.method === "tools/call"
            ? { content: [{ type: "text", text: m.params?.name === "claude_rooms" ? JSON.stringify({ desired, kill: [] }) : m.params?.name === "ack" ? '{"ok":true}' : "{}" }] }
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
  if (!win) for (const f of [".bash_profile", ".bashrc"]) writeFileSync(join(home, f), `export PATH='${path}${o.hc === "shell" ? `${delimiter}${hcDir}` : ""}'\n`);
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
    ...(o.hc === "app" ? { DECO_CHAT_HERDR_DIR: hcDir } : {}),
  };
  mkdirSync(env.XDG_RUNTIME_DIR!, { recursive: true, mode: 0o700 });
  const running: Bun.Subprocess[] = [];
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
    running.push(p);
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
  const hc = (...args: string[]) => Bun.spawnSync([hcFile, ...args], { env, cwd: home });
  /** Replace hc with a script (macOS, Linux), or put it back (null). */
  const real = join(hcDir, "real");
  const fakeHc = (body: string | null) => {
    if (!existsSync(real)) renameSync(hcFile, real);
    if (body === null) return renameSync(real, hcFile);
    writeFileSync(hcFile, `#!/bin/sh\nREAL='${real}'\n${body}\n`);
    chmodSync(hcFile, 0o755);
  };
  return { home, deco, env, calls, hcFile, fakeHc, events, starts, start, hc, log: () => (existsSync(join(deco, "runner.log")) ? readFileSync(join(deco, "runner.log"), "utf8") : ""), registry: () => (existsSync(join(deco, "terminals")) ? [...new Bun.Glob("pty-*.json").scanSync(join(deco, "terminals"))] : []), running, end: () => void server.stop(true) };
}

// hc on Windows looks a program up in the PATH of the person's registry, not in its caller's. (This runs on CI only.)
if (win) Bun.spawnSync(["reg", "add", "HKCU\\Environment", "/v", "Path", "/t", "REG_EXPAND_SZ", "/d", bin, "/f"]);

const node = process.env.NODE_BIN || Bun.which("node")!;
const failed: string[] = [];
async function scenario(name: string, f: (use: (c: ReturnType<typeof computer>) => ReturnType<typeof computer>) => Promise<void>) {
  if (!name.includes(process.argv[2] ?? "")) return;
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
    // A runner left by a failed scenario would end the next one's agent.
    for (const p of c.running) p.kill();
    await Promise.all(c.running.map((p) => p.exited));
    if (existsSync(c.hcFile)) c.hc("server", "stop");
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

type Computer = ReturnType<typeof computer>;
type Watch = ReturnType<Computer["start"]>;
/** The agent's nth start (1: the first). */
const started = async (c: Computer, w: Watch, n: number, ms?: number) => {
  await until(`start ${n} of the agent`, () => c.starts().length >= n || w.p.exitCode !== null, ms);
  expect(w.p.exitCode === null, `watch ended: ${w.out()}`);
  expect(c.starts().length === n, `one start more, not ${c.starts().length}`);
  return c.starts()[n - 1]!;
};
const inHc = (c: Computer) => c.hc("ls", "--json").stdout.toString().includes('"name":"dc-');
const resumed = (c: Computer) => c.starts().at(-1)!.resumed && c.starts().at(-1)!.session === c.starts()[0]!.session;
/** Long enough for a runner that starts again (15 s) and its next pass. */
const passes = () => Bun.sleep(35_000);
const app = [compiled, "watch", "--app"];

for (const [how, argv, bun] of [
  ["the app's compiled CLI", app, false],
  ["the npm CLI under Node, with a bun on PATH", [node, cli, "watch", "--verbose"], true],
] as const)
  await scenario(`no hc: native, ${how}`, async (use) => {
    const c = use(computer(`native-${bun ? "npm" : "app"}`, { bun, shim: bun && win }));
    const w = c.start([...argv]);
    const s = await started(c, w, 1);
    expect(s.tty && s.room === ROOM && s.token, `the agent's terminal and environment: ${JSON.stringify(s)}`);
    expect(w.out().includes("terminals: native"), `says native: ${w.out()}`);
    if (!bun) expect(w.stdout() === "", `--app prints nothing on stdout: ${w.stdout()}`);
    expect(c.registry().length === 1, "one registry file");
    // The runner ends: its agent ends too, and the next start resumes the conversation.
    await w.stop();
    await until("the agent ends with the runner", () => !alive(s.pid), 20_000);
    const again = c.start([...argv]);
    await started(c, again, 2);
    expect(resumed(c), "with its conversation");
    // The runner before may have told the room that the agent needs its person: that screen is gone.
    await until("the notice of the runner before is taken back", () => c.calls.some((x) => x.tool === "ack" && x.unblock === true));
    await again.stop();
  });

await scenario("neither Bun nor hc: watch says what to install and exits 1", async (use) => {
  const c = use(computer("nothing"));
  const w = c.start([node, cli, "watch"]);
  expect((await w.p.exited) === 1, "exit 1");
  await Bun.sleep(200);
  expect(w.out().includes("herdr.dev") && w.out().includes("bun.sh/install"), `the notice: ${w.out()}`);
  const d = c.start([node, cli, "doctor", "--json"]);
  await d.p.exited;
  await Bun.sleep(200);
  expect(/"id":\s*"terminals",\s*"title":\s*"[^"]*",\s*"status":\s*"warn"|"id":\s*"terminals",\s*"status":\s*"warn"/.test(d.out()), `doctor warns: ${d.out().slice(0, 3000)}`);
  for (const [value, says] of [["hc", "is not on this computer"], ["screen", 'terminals "screen"']] as const) {
    const x = c.start([compiled, "watch", "--terminals", value]);
    expect((await x.p.exited) === 1, `--terminals ${value} exits 1: a choice is not replaced`);
    await Bun.sleep(200);
    expect(x.out().includes(says), `says why: ${x.out()}`);
  }
});

if (process.env.HC_BIN) {
  await scenario("hc on PATH: new sessions use it, and a restart keeps them", async (use) => {
    const c = use(computer("path", { hc: "path" }));
    c.hc("run", "--bg", "--name", "mine", "--", ...(win ? ["cmd", "/c", "pause"] : ["sleep", "600"]));
    const w = c.start(app);
    const s = await started(c, w, 1);
    expect(w.out().includes("terminals: herdr (hc)"), `says hc: ${w.out()}`);
    expect(inHc(c) && !c.registry().length, "the agent is in hc");
    await w.stop();
    expect(alive(s.pid), "it outlives the runner");
    const again = c.start(app);
    await passes();
    await started(c, again, 1);
    expect(alive(s.pid), "the same process goes on");
    await again.stop();
    // The person's choice wins over PATH: the session in hc stays there, and the next one is native.
    const n = c.start([...app, "--terminals", "native"]);
    await passes();
    await started(c, n, 1);
    expect(alive(s.pid) && inHc(c), "a running session keeps its host");
    c.hc("kill", "t2");
    if (alive(s.pid)) process.kill(s.pid, "SIGKILL");
    await started(c, n, 2);
    expect(!inHc(c) && c.registry().length === 1, "the new one is native");
    expect(c.hc("ls", "--json").stdout.toString().includes('"name":"mine"'), "the person's own terminal stays");
    await n.stop();
    // Back to hc (also an older CLI): the native session ended with its runner, and opens in hc.
    const back = c.start(app);
    await started(c, back, 3);
    expect(inHc(c) && resumed(c), "in hc, with its conversation");
    await back.stop();
  });

  await scenario("only the app's hc: native, and the sessions already in it stay", async (use) => {
    const c = use(computer("shipped", { hc: "app" }));
    const old = c.start([...app, "--terminals", "hc"]); // what the app did before this rule
    const s = await started(c, old, 1);
    expect(inHc(c), "in the app's hc");
    await old.stop();
    const w = c.start(app);
    await passes();
    await started(c, w, 1);
    expect(w.out().includes("terminals: native"), `says native: ${w.out()}`);
    expect(alive(s.pid) && inHc(c), "the session stays in hc, once");
    process.kill(s.pid, "SIGKILL");
    await started(c, w, 2);
    expect(!inHc(c) && c.registry().length === 1 && resumed(c), "then native, with its conversation");
    await w.stop();
  });

  await scenario("only the app's hc, nothing in it: the native runner does not start herdr-core", async (use) => {
    const c = use(computer("unused", { hc: "app" }));
    const w = c.start(app);
    await started(c, w, 1);
    if (!win) {
      const ps = Bun.spawnSync(["ps", "-A", "-ww", "-o", "command="]).stdout.toString();
      expect(!ps.includes(`${c.hcFile} serve`), "no herdr-core process");
    }
    await w.stop();
  });

  if (!win) {
    await scenario("a short PATH (an app opened from Finder): hc of the login shell's PATH", async (use) => {
      const c = use(computer("finder", { hc: "shell" }));
      const w = c.start(app, { PATH: "/usr/bin:/bin:/usr/sbin:/sbin" });
      await started(c, w, 1);
      expect(w.out().includes("terminals: herdr (hc)") && inHc(c), `hc: ${w.out()}`);
      await w.stop();
    });

    await scenario("hc is broken or too old: native, with the reason", async (use) => {
      for (const [name, body, says] of [
        ["broken", "echo 'unknown command' >&2; exit 2", "does not answer"],
        ["old", 'if [ "$1 $2" = "run --help" ]; then "$REAL" run --help | grep -v outlive-parent; else exec "$REAL" "$@"; fi', "too old"],
      ] as const) {
        const c = use(computer(name, { hc: "path" }));
        c.fakeHc(body);
        const w = c.start(app);
        await started(c, w, 1);
        expect(w.out().includes("terminals: native") && w.out().includes(says), `says why: ${w.out()}`);
        const d = c.start([compiled, "doctor", "--json"]);
        await d.p.exited;
        await Bun.sleep(200);
        expect(d.out().includes(says), `doctor says why: ${d.out().slice(0, 3000)}`);
        await w.stop();
        c.fakeHc(null);
      }
    });

    await scenario("hc stops answering while an agent runs in it: never twice, and it is found again", async (use) => {
      const c = use(computer("silent", { hc: "path" }));
      const w = c.start(app);
      const s = await started(c, w, 1);
      await w.stop();
      c.fakeHc("exit 1");
      const refused = c.start(app);
      expect((await refused.p.exited) === 1, "watch does not start");
      await Bun.sleep(200);
      expect(refused.out().includes("agents run in it"), `says why: ${refused.out()}`);
      const n = c.start([...app, "--terminals", "native"]);
      await passes();
      await started(c, n, 1);
      expect(alive(s.pid), "the runner waits");
      c.fakeHc(null);
      await passes();
      await started(c, n, 1);
      expect(alive(s.pid) && c.log().includes("sessions in herdr (hc) stay there"), "adopted when hc answers");
      await n.stop();
    });
  }

  if (!win)
    await scenario("hc does not answer and ps fails: never twice", async (use) => {
      const c = use(computer("blind", { hc: "path" }));
      const first = c.start(app);
      const s = await started(c, first, 1);
      await first.stop();
      c.fakeHc("exit 1");
      const ps = join(c.home, "tools", "ps");
      const linux = process.platform === "linux";
      for (const [body, says] of [
        ["exit 1", linux ? "agents run in it" : "could not be read"], // Linux: /proc says it
        ["echo '1 0 S 00:01 init'", "could not be read"], // a list that is not complete
      ] as const) {
        writeFileSync(ps, `#!/bin/sh\n${body}\n`);
        chmodSync(ps, 0o755);
        const w = c.start(app);
        await until(`watch refuses, or a second start (${body})`, () => w.p.exitCode !== null || c.starts().length > 1);
        expect(c.starts().length === 1, `one start, not ${c.starts().length}: ${w.out()}`);
        expect(w.p.exitCode === 1 && w.out().includes(says), `says why: ${w.out()}`);
      }
      const n = c.start([...app, "--terminals", "native"]);
      await passes();
      await started(c, n, 1);
      expect(alive(s.pid) && c.log().includes("could not be read"), "the runner opens nothing and tries again");
      Bun.spawnSync(["rm", ps]);
      c.fakeHc(null);
      await passes();
      await started(c, n, 1);
      expect(alive(s.pid) && c.log().includes("sessions in herdr (hc) stay there"), "adopted when hc answers");
      await n.stop();
    });

  await scenario("a watch from before this rule, under Node: the new runner stays in hc", async (use) => {
    const c = use(computer("old-watch", { hc: "app", bun: true }));
    const w = c.start([node, cli, "herdr", "--core"], { DECO_CHAT_RUNNER: "1", DECO_CHAT_HC: c.hcFile });
    await started(c, w, 1);
    expect(inHc(c), "in hc");
    await w.stop();
  });
}

if (failed.length) {
  console.error(`${failed.length} failed: ${failed.join("; ")}`);
  process.exit(1);
}
process.exit(0);
