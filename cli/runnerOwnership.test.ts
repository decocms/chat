import { afterEach, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { RUNNER_PID_NAME } from "./runnerOwnership";

const fixture =
  process.env.DECO_OWNERSHIP_TEST_SCRIPT ??
  join(import.meta.dir, "test-fixtures/runnerOwnershipProcess.ts");
const runtime = process.env.DECO_OWNERSHIP_TEST_RUNTIME ?? process.execPath;
const dirs: string[] = [];
const children: ReturnType<typeof actor>[] = [];
afterEach(async () => {
  for (const child of children.splice(0)) await child.close();
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function profile(cooperative = true) {
  const dir = mkdtempSync(join(tmpdir(), "deco-reconcile-fixture-"));
  dirs.push(dir);
  for (const name of ["legacy", "hub"])
    writeFileSync(join(dir, `${name}.generation`), "one");
  if (cooperative) writeFileSync(join(dir, "cooperative"), "");
  return dir;
}

type Event = { event: string; value?: unknown };
function actor(
  dir: string,
  role: "legacy" | "hub" | "old" | "manual",
  gen = "one",
) {
  const child = spawn(runtime, [fixture, dir, role, gen], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  child.stdin.on("error", () => {});
  const reader = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  const closed = new Promise<void>((done) => child.once("close", () => done()));
  const send = (command: string) => child.stdin.write(`${command}\n`);
  const next = async (name: string) => {
    const { value: line } = await reader.next();
    const event = line ? (JSON.parse(line) as Event) : null;
    expect(event?.event).toBe(name);
    return event?.value;
  };
  const a = {
    send,
    next,
    async ask(command: string, event = command) {
      send(command);
      return next(event);
    },
    async close() {
      child.stdin.end();
      await closed;
    },
  };
  children.push(a);
  return a;
}

test("two processes contend for one claim and an exiting owner cannot have a successor before drain", async () => {
  const dir = profile();
  const legacy = actor(dir, "legacy");
  const hub = actor(dir, "hub");
  await Promise.all([legacy.next("ready"), hub.next("ready")]);
  const claims = await Promise.all([legacy.ask("claim"), hub.ask("claim")]);
  expect(claims.filter(Boolean)).toHaveLength(1);
  const [owner, standby] = claims[0] ? [legacy, hub] : [hub, legacy];
  expect(await owner.ask("hold", "held")).toBe(true);
  await owner.ask("drain", "draining");
  expect(await standby.ask("claim")).toBe(false);
  expect(await owner.ask("run")).toBeNull();
  owner.send("finish");
  expect(await owner.next("finished")).toBe(false);
  expect(await owner.next("released")).toBe(true);
  await owner.close();
  expect(await standby.ask("claim")).toBe(true);
});

test("cooperating legacy hands authority to the current hub and preserves a manual session", async () => {
  const dir = profile();
  const legacy = actor(dir, "legacy");
  const hub = actor(dir, "hub");
  const manual = actor(dir, "manual");
  await Promise.all([
    legacy.next("ready"),
    hub.next("ready"),
    manual.next("ready"),
  ]);
  const manualPid = await manual.ask("ping", "pong");

  expect(await legacy.ask("claim")).toBe(true);
  expect(await legacy.ask("run")).toEqual({
    previous: false,
    mayReconcile: true,
    actions: [],
  });
  expect(await hub.ask("claim")).toBe(false);
  await legacy.ask("drain", "draining");
  expect(await legacy.next("released")).toBe(true);
  await legacy.close();

  expect(await hub.ask("claim")).toBe(true);
  const authorized = { previous: false, mayReconcile: true, actions: ["open"] };
  expect(await hub.ask("run")).toEqual(authorized);
  expect(await hub.ask("run")).toEqual(authorized); // the first pass's permit is invalid
  expect(await hub.ask("hold", "held")).toBe(true);
  writeFileSync(join(dir, "hub.generation"), "two");
  expect(await hub.ask("run")).toBeNull();
  const successor = actor(dir, "hub", "two");
  await successor.next("ready");
  expect(await successor.ask("claim")).toBe(false);
  hub.send("finish");
  expect(await hub.next("finished")).toBe(false);
  expect(await hub.ask("run")).toBeNull();
  await hub.ask("drain", "draining");
  expect(await hub.next("released")).toBe(true);
  expect(await hub.ask("claim")).toBe(false);
  expect(await successor.ask("claim")).toBe(true);
  expect(await successor.ask("run")).toEqual(authorized);
  expect(await manual.ask("ping", "pong")).toBe(manualPid);
});

test("older writer, uncertain PID, and owner loss never authorize supervised work", async () => {
  const dir = profile(false);
  const old = actor(dir, "old");
  const legacy = actor(dir, "legacy");
  const hub = actor(dir, "hub");
  await Promise.all([
    old.next("ready"),
    legacy.next("ready"),
    hub.next("ready"),
  ]);
  expect(await old.ask("old-check")).toBe(true);
  expect(await hub.ask("claim")).toBe(false); // before the old writer publishes its PID
  await old.ask("old-write");
  writeFileSync(join(dir, "cooperative"), "");
  expect(await hub.ask("claim")).toBe(false); // independent PID barrier
  expect(await legacy.ask("claim")).toBe(false);
  await old.ask("old-done");
  writeFileSync(join(dir, RUNNER_PID_NAME), "invalid");
  expect(await hub.ask("claim")).toBe(false);
  await old.ask("old-done");

  expect(await hub.ask("claim")).toBe(true);
  hub.send("exit"); // controlled process loss, without the drain/release protocol
  await hub.close();
  const successor = actor(dir, "hub");
  await successor.next("ready");
  expect(await successor.ask("claim")).toBe(false);
  expect(await successor.ask("run")).toBeNull();

  const separate = actor(profile(), "hub");
  await separate.next("ready");
  expect(await separate.ask("claim")).toBe(true);
  expect(await separate.ask("run")).toEqual({
    previous: false,
    mayReconcile: true,
    actions: ["open"],
  });
});

test("dynamic uncertainty revokes a claim and release preserves a different record", async () => {
  const dir = profile();
  const hub = actor(dir, "hub");
  await hub.next("ready");
  expect(await hub.ask("claim")).toBe(true);
  expect(await hub.ask("hold", "held")).toBe(true);
  unlinkSync(join(dir, "cooperative"));
  hub.send("finish");
  expect(await hub.next("finished")).toBe(false);
  writeFileSync(join(dir, "cooperative"), "");
  expect(await hub.ask("run")).toBeNull();

  const mark = join(dir, `${RUNNER_PID_NAME}.reconcile`);
  writeFileSync(mark, "record from another owner");
  await hub.ask("drain", "draining");
  expect(await hub.next("released")).toBe(false);
  expect(readFileSync(mark, "utf8")).toBe("record from another owner");
});
