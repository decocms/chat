// `deco-chat attach <room>`: look at and type into the terminal of a room's agent that the runner hosts itself
// (cli/nativeTerminals.ts), from any terminal; Ctrl-] leaves it running. The runner serves a local socket
// (~/.deco-chat/terminals/attach.sock, only this user; on Windows a named pipe whose random name is in attach.pipe): the
// client sends one JSON line with the room (or a terminal
// address) and its size, gets one JSON line back, then the screen so far and every new byte. Its keys go as JSON lines
// ({d: base64} or {resize: [cols, rows]}).
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";
import type { NativeTerminals } from "./nativeTerminals";

/** The key that leaves an attached terminal (Ctrl-]), as telnet does. */
export const DETACH = 0x1d;

export type AttachHello = { room?: string; address?: string; cols?: number; rows?: number };
export type AttachReply = { ok: true; address: string; name?: string | null } | { error: string };

/** Where the runner listens, given the registry folder. Windows has no socket files that Node can use: a named pipe, and
 *  its name is random and new at each start, in a file of this user's folder. So no other user of the computer can take
 *  the name first and get what a person types. */
export function newAttachPath(dir: string): string {
  if (process.platform !== "win32") return join(dir, "attach.sock");
  const pipe = `\\\\.\\pipe\\deco-chat-${randomBytes(16).toString("hex")}`;
  writeFileSync(join(dir, "attach.pipe"), pipe);
  return pipe;
}
/** Where the running runner listens. */
export function attachPath(dir: string): string {
  if (process.platform !== "win32") return join(dir, "attach.sock");
  try {
    return readFileSync(join(dir, "attach.pipe"), "utf8").trim();
  } catch {
    return "\\\\.\\pipe\\deco-chat-none";
  }
}

/** The live terminal of a room (its label `deco-chat.room`), or of an address. */
export function findTerminal(t: NativeTerminals, hello: AttachHello): string | null {
  const rows = t.ls();
  if (hello.address) return rows.some((r) => r.address === hello.address) ? hello.address : null;
  for (const r of rows)
    try {
      if (hello.room && t.get(r.address).labels?.["deco-chat.room"] === hello.room) return r.address;
    } catch {}
  return null;
}

/** Splits a stream into lines (JSON frames). */
function lines(sock: Socket, f: (line: string) => void) {
  let buf = "";
  sock.setEncoding("utf8");
  sock.on("data", (chunk: string) => {
    buf += chunk;
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (line) f(line);
    }
    if (buf.length > 1 << 20) sock.destroy(); // no frame is this long
  });
}

/** The runner's side: serve `path` for `deco-chat attach`. The PTY takes the size of the last attached terminal, and
 *  goes back to `size` when nobody is attached. */
export function serveAttach(
  t: NativeTerminals,
  path: string,
  size: { cols: number; rows: number },
  log?: (msg: string) => void,
): Server {
  const pipe = process.platform === "win32";
  if (!pipe) rmSync(path, { force: true });
  const attached = new Map<string, number>();
  const server = createServer((sock) => {
    let address: string | null = null;
    let off: (() => void) | null = null;
    const end = () => {
      off?.();
      off = null;
      if (!address) return;
      const n = (attached.get(address) ?? 1) - 1;
      if (n > 0) attached.set(address, n);
      else {
        attached.delete(address);
        try {
          t.resize(address, size.cols, size.rows);
        } catch {}
      }
      log?.(`detached from terminal ${address}`);
      address = null;
    };
    sock.on("close", end);
    sock.on("error", () => sock.destroy());
    lines(sock, (line) => {
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(line) as Record<string, unknown>;
      } catch {
        return void sock.destroy();
      }
      if (!address) {
        const hello = m as AttachHello;
        const found = findTerminal(t, hello);
        if (!found) {
          sock.end(`${JSON.stringify({ error: hello.room ? `no agent terminal of room ${hello.room} here` : "no such terminal" } satisfies AttachReply)}\n`);
          return;
        }
        address = found;
        attached.set(found, (attached.get(found) ?? 0) + 1);
        const tap = t.tap(found, (d) => sock.write(d), () => sock.end());
        off = tap.off;
        sock.write(`${JSON.stringify({ ok: true, address: found, name: t.ls().find((r) => r.address === found)?.name ?? null } satisfies AttachReply)}\n`);
        sock.write(`\x1b[2J\x1b[H${tap.screen}`);
        for (const d of tap.undrawn) sock.write(d);
        // Its program draws again for the attached terminal's size.
        if (typeof hello.cols === "number" && typeof hello.rows === "number") t.resize(found, hello.cols, hello.rows);
        log?.(`attached to terminal ${found}`);
        return;
      }
      try {
        if (typeof m.d === "string") t.write(address, Buffer.from(m.d, "base64"));
        else if (Array.isArray(m.resize)) t.resize(address, Number(m.resize[0]), Number(m.resize[1]));
      } catch {
        sock.end(); // the terminal ended
      }
    });
  });
  // Attach is an extra: without it the agents still run.
  server.on("error", (e) => log?.(`deco-chat attach is off: ${e.message}`));
  server.listen(path, () => {
    if (pipe) return;
    try {
      chmodSync(path, 0o600);
    } catch {}
  });
  return server;
}

/** The person's side: attach this terminal (stdin/stdout) to `hello`'s terminal until Ctrl-] or its end. Resolves with
 *  why it ended. */
export function attach(path: string, hello: AttachHello, io: {
  stdin: NodeJS.ReadStream;
  stdout: NodeJS.WriteStream;
}): Promise<{ ok: boolean; why: string }> {
  return new Promise((resolve) => {
    const sock = createConnection(path);
    let started = false;
    let done = false;
    let head = "";
    const raw = (on: boolean) => {
      if (io.stdin.isTTY) io.stdin.setRawMode(on);
    };
    const finish = (ok: boolean, why: string) => {
      if (done) return;
      done = true;
      raw(false);
      io.stdin.pause();
      io.stdin.removeListener("data", onKey);
      io.stdout.removeListener("resize", onResize);
      sock.destroy();
      resolve({ ok, why });
    };
    const send = (m: unknown) => sock.write(`${JSON.stringify(m)}\n`);
    const onKey = (d: Buffer) => {
      const i = d.indexOf(DETACH);
      if (i >= 0) {
        if (i > 0) send({ d: d.subarray(0, i).toString("base64") });
        return finish(true, "detached (the agent goes on running)");
      }
      send({ d: d.toString("base64") });
    };
    const onResize = () => send({ resize: [io.stdout.columns, io.stdout.rows] });
    sock.on("connect", () => send({ ...hello, cols: io.stdout.columns, rows: io.stdout.rows }));
    sock.on("data", (chunk: Buffer) => {
      if (started) return void io.stdout.write(chunk);
      head += chunk.toString("latin1");
      const i = head.indexOf("\n");
      if (i < 0) return;
      let reply: AttachReply;
      try {
        reply = JSON.parse(Buffer.from(head.slice(0, i), "latin1").toString("utf8")) as AttachReply;
      } catch {
        return finish(false, "the runner answered something else");
      }
      if ("error" in reply) return finish(false, reply.error);
      started = true;
      const rest = Buffer.from(head.slice(i + 1), "latin1");
      if (rest.length) io.stdout.write(rest);
      raw(true);
      io.stdin.resume();
      io.stdin.on("data", onKey);
      io.stdout.on("resize", onResize);
    });
    sock.on("error", (e: NodeJS.ErrnoException) =>
      finish(
        false,
        e.code === "ENOENT" || e.code === "ECONNREFUSED"
          ? "no runner with native terminals here: is `deco-chat watch` running? (with --terminals hc, use hc attach)"
          : e.message,
      ),
    );
    sock.on("end", () => finish(started, started ? "the terminal ended" : "the runner closed the connection"));
  });
}

/** The room's ↗ on macOS: one new window of Terminal that runs `argv` (`deco-chat attach <room>`). Terminal opens a
 *  `.command` file, so there is one window whether it was running or not: AppleScript's `do script` on a closed Terminal
 *  gave two (the empty one that Terminal opens at its start, and ours). It needs no Automation permission either. The
 *  file stays in `dir` (one per room, replaced at each click): Terminal reads it after `open` returns. */
export function openAttachWindow(
  o: { dir: string; room: string; argv: string[]; env?: Record<string, string | undefined> },
  open: (file: string, args: string[]) => unknown = (file, args) => execFileSync(file, args),
): string {
  const quote = (a: string) => `'${a.replace(/'/g, `'\\''`)}'`;
  const file = join(o.dir, `attach-${o.room}.command`);
  const env = Object.entries(o.env ?? {}).flatMap(([k, v]) => (v ? [`export ${k}=${quote(v)}`] : []));
  mkdirSync(o.dir, { recursive: true, mode: 0o700 });
  rmSync(file, { force: true }); // writeFileSync keeps the mode of a file that exists
  writeFileSync(file, ["#!/bin/sh", ...env, `exec ${o.argv.map(quote).join(" ")}`, ""].join("\n"), { mode: 0o700 });
  open("open", ["-a", "Terminal", file]);
  return file;
}

/** The room's ↗ on Windows: a new console window that runs `argv`. `start` gives it a console of its own (the runner has
 *  none). Its line is one string for cmd.exe: the program and its folder come from this install, the room id is checked. */
export function openAttachConsole(argv: string[], title = "deco.chat"): void {
  const bad = argv.find((a) => /["%!\r\n]/.test(a));
  if (bad !== undefined) throw new Error(`cannot start ${bad} from cmd.exe`);
  const line = `"start "${title}" ${argv.map((a) => `"${a}"`).join(" ")}"`;
  spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", line], { stdio: "ignore", windowsHide: true, windowsVerbatimArguments: true })
    .on("error", () => {})
    .unref();
}
