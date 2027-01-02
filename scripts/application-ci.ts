// Dedicated disposable GitHub-runner orchestration. Never deploys, reuses a
// developer secret file, seeds SQL, or starts Vite beside the real Worker.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { openSync, closeSync } from "node:fs";
import { mkdir, writeFile, unlink, readFile, open } from "node:fs/promises";
import { resolve } from "node:path";
import { MeResult } from "../shared/schemas";
import { record } from "../shared/validation";
import { awaitOwnedBrowserPhase } from "./managed-browser-phase";
import {
  startReviewModelFixture,
  REVIEW_FIXTURE_MODEL,
} from "./review-model-fixture";

async function runtimeDiagnostic() {
  const packages: Record<string, string | null> = {};
  for (const name of ["wrangler", "miniflare", "workerd"]) {
    try {
      const value: unknown = JSON.parse(
        await readFile(
          resolve(root, "node_modules", name, "package.json"),
          "utf8",
        ),
      );
      packages[name] =
        record(value) &&
        typeof value.version === "string" &&
        /^[\w.+-]{1,80}$/.test(value.version)
          ? value.version
          : null;
    } catch {
      packages[name] = null;
    }
  }
  const config = await readFile(resolve(root, "wrangler.jsonc"), "utf8");
  const requestedDate =
    /"compatibility_date"\s*:\s*"(\d{4}-\d{2}-\d{2})"/.exec(config)?.[1] ??
    null;
  const file = await open(resolve(privateDirectory, "worker.log"), "r");
  try {
    const bytes = Buffer.alloc(64 * 1024),
      result = await file.read(bytes, 0, bytes.length, 0),
      size = (await file.stat()).size;
    const warnings = bytes
      .subarray(0, result.bytesRead)
      .toString("utf8")
      .split(/\r?\n/)
      .filter(
        (line) =>
          /compatibility/i.test(line) &&
          /supported|unsupported|falling back|requested|specified/i.test(line),
      )
      .slice(0, 8)
      .map((line) => ({
        dates: [...line.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)]
          .map((match) => match[0])
          .slice(0, 8),
        fallback: /falling back|fallback/i.test(line),
      }));
    return {
      packages,
      requestedDate,
      workerLogHeadBytes: result.bytesRead,
      workerLogHeadTruncated: size > result.bytesRead,
      compatibilityWarnings: warnings,
    };
  } finally {
    await file.close();
  }
}

const args = process.argv.slice(2);
assert(
  args.length === 0 ||
    (args.length === 2 &&
      args[0] === "--suite" &&
      (args[1] === "application" ||
        args[1] === "design-system" ||
        args[1] === "composer-paste")),
  "Usage: bun scripts/application-ci.ts [--suite application|design-system|composer-paste]",
);
const suite = args[1] ?? "application";

assert(
  process.env.CI === "true",
  "Managed Worker runner is CI-only; run the browser harness against an existing disposable Worker locally",
);
assert(process.platform === "linux", "Dedicated Ubuntu job required");
const root = resolve(import.meta.dirname, ".."),
  reportDirectory = resolve(
    process.env.TEST_OUTPUT_DIR ??
      resolve(
        root,
        suite === "application"
          ? ".artifacts/application-browser/report"
          : `.artifacts/${suite}-browser/report`,
      ),
  );
const privateDirectory = resolve(
    root,
    suite === "application"
      ? ".artifacts/application-browser/private"
      : `.artifacts/${suite}-browser/private`,
  ),
  devVars = resolve(root, ".dev.vars"),
  base = "http://127.0.0.1:8797";
const devEmail = `ci-default-${randomBytes(6).toString("hex")}@example.test`,
  cleanupErrors: string[] = [];
const children = new Set<{
    pid: number;
    exited: Promise<number>;
    stop(signal?: NodeJS.Signals): void;
  }>(),
  abort = new AbortController();
let stopped = false,
  ownedVars = false,
  failure: unknown = null;
const stop = () => {
  stopped = true;
  abort.abort();
  for (const child of children) child.stop();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
const phases: { name: string; status: string; ms: number }[] = [];
function spawn(
  command: string[],
  log: string,
  env: Record<string, string | undefined> = process.env,
) {
  if (stopped) throw Error("Runner stopped before spawn");
  const actual = (() => {
    const fd = openSync(log, "w");
    try {
      return Bun.spawn(command, {
        cwd: root,
        env,
        stdin: "ignore",
        stdout: fd,
        stderr: fd,
        detached: true,
      });
    } finally {
      closeSync(fd);
    }
  })();
  const owned = {
    pid: actual.pid,
    exited: actual.exited,
    stop(signal: NodeJS.Signals = "SIGTERM") {
      if (!children.has(owned)) return;
      try {
        process.kill(-owned.pid, signal);
      } catch (error) {
        const code =
          error instanceof Error &&
          "code" in error &&
          typeof error.code === "string"
            ? error.code
            : "UnknownCleanupError";
        if (code !== "ESRCH") cleanupErrors.push(code);
      }
    },
  };
  children.add(owned);
  // Reap descendants while this group is still owned, then release the PGID.
  void actual.exited.then(() => {
    owned.stop();
    children.delete(owned);
  });
  return owned;
}
async function phase(name: string, run: () => Promise<void>) {
  const item = { name, status: "running", ms: 0 };
  phases.push(item);
  const started = Date.now();
  try {
    await run();
    item.status = "passed";
  } catch (error) {
    item.status = "failed";
    throw error;
  } finally {
    item.ms = Date.now() - started;
  }
}
async function pause() {
  await new Promise<void>((resolve) => {
    const timer = setTimeout(done, 500);
    function done() {
      clearTimeout(timer);
      abort.signal.removeEventListener("abort", done);
      resolve();
    }
    abort.signal.addEventListener("abort", done, { once: true });
    if (abort.signal.aborted) done();
  });
}
let reviewModel: Awaited<ReturnType<typeof startReviewModelFixture>> | null =
  null;
try {
  if (suite === "design-system") {
    const expected = process.env.TEST_APP_REVISION;
    assert(
      expected && /^[a-f0-9]{40}$/.test(expected),
      "Design-system suite requires exact TEST_APP_REVISION",
    );
    const revision = Bun.spawnSync(["git", "rev-parse", "HEAD"], {
      cwd: root,
      stdout: "pipe",
      stderr: "ignore",
    });
    assert.equal(revision.exitCode, 0);
    assert.equal(
      revision.stdout.toString().trim(),
      expected,
      "Checked-out source differs from requested evidence revision",
    );
  }
  await mkdir(reportDirectory, { recursive: true });
  await mkdir(privateDirectory, { recursive: true });
  if (suite === "application")
    reviewModel = await startReviewModelFixture(base);
  await writeFile(
    devVars,
    `DEV_EMAIL=${devEmail}\nSESSION_SECRET=${randomBytes(32).toString("hex")}\nMODEL_ROUTE=off\nMODEL_CLASSIFY=off\nMODEL_FAST=off\nMODEL_JUDGE=${reviewModel ? REVIEW_FIXTURE_MODEL : "off"}\n${reviewModel ? `DECISION_API=${reviewModel.url}\n` : ""}`,
    { flag: "wx", mode: 0o600 },
  );
  ownedVars = true;
  const worker = spawn(
    [
      process.execPath,
      "x",
      "--no-install",
      "wrangler",
      "dev",
      "--local",
      "--ip",
      "127.0.0.1",
      "--port",
      "8797",
      "--persist-to",
      resolve(privateDirectory, "worker-state"),
    ],
    resolve(privateDirectory, "worker.log"),
  );
  let workerExit: number | null = null;
  void worker.exited.then((code) => {
    workerExit = code;
  });
  await phase("real Worker readiness and ensureSchema", async () => {
    const until = Date.now() + 180_000;
    while (!stopped && Date.now() < until) {
      if (workerExit !== null)
        throw Error("Owned Worker exited before readiness");
      try {
        const response = await fetch(`${base}/api/me`, {
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(2000)]),
        });
        if (response.ok) {
          const me = MeResult.parse(await response.json());
          assert.equal(me.email, devEmail);
          return;
        }
        await response.body?.cancel();
      } catch {
        if (stopped) throw Error("Readiness interrupted");
      }
      await pause();
    }
    throw Error("Real Worker readiness deadline");
  });
  const checks =
    suite === "composer-paste"
      ? [
          {
            name: "composer paste and drop",
            script: "scripts/composer-paste-browser.ts",
            args: [],
            output: reportDirectory,
          },
          // Agent chips from ids (refs plan, item 10): after a rename, and for a message without refs.
          {
            name: "agent chips from refs",
            script: "scripts/refs-chips-browser.ts",
            args: [],
            output: resolve(reportDirectory, "refs-chips"),
          },
          // Presence moves nothing: faces, statuses and reactions on the last message and in a run.
          {
            name: "presence line",
            script: "scripts/presence-line-browser.ts",
            args: [],
            output: resolve(reportDirectory, "presence-line"),
          },
          // One thing at a time over the field: each state, two at once, a request while the connection drops.
          {
            name: "composer slot",
            script: "scripts/composer-slot-browser.ts",
            args: [],
            output: resolve(reportDirectory, "composer-slot"),
          },
          // A row that leaves Lembretes gives the focus to its neighbor, also when it leaves after the question closed.
          {
            name: "focus in the reminders",
            script: "scripts/reminder-focus-browser.ts",
            args: [],
            output: resolve(reportDirectory, "reminder-focus"),
          },
        ]
      : suite === "application"
        ? [
            {
              name: "integrated Application browser",
              script: "scripts/application-browser.ts",
              args: [],
              output: reportDirectory,
            },
            // How long a phone waits before a page moves (CI numbers, to compare two runs).
            {
              name: "phone page slide timing",
              script: "scripts/phone-slide-browser.ts",
              args: [],
              output: resolve(reportDirectory, "phone-slide"),
            },
            // An address that opens an app with the person's deco Studio account asks first.
            {
              name: "question before the deco Studio account",
              script: "scripts/studio-session-browser.ts",
              args: [],
              output: resolve(reportDirectory, "studio-session"),
            },
            // The phone's one bar in a room (flag phone_bar): its map, the composer in its place, Back, and the flag off.
            {
              name: "phone bottom bar",
              script: "scripts/phone-bottom-bar-browser.ts",
              args: [],
              output: resolve(reportDirectory, "phone-bottom-bar"),
            },
            // With the same flag: a done thread, a message's editor and sheet, and the @ list.
            {
              name: "phone conversation",
              script: "scripts/phone-conversation-browser.ts",
              args: [],
              output: resolve(reportDirectory, "phone-conversation"),
            },
          ]
        : [
            {
              name: "atomic gallery and Studio verification",
              script: "scripts/design-system-browser.ts",
              args: ["--gallery-only"],
              output: resolve(reportDirectory, "gallery"),
            },
            {
              name: "Inbox threads verification",
              script: "scripts/design-system-browser.ts",
              args: ["--inbox-only"],
              output: resolve(reportDirectory, "inbox"),
            },
            // A thread with new messages: its first frame already has them, and nothing moves after it.
            // It is here because this suite's job has the most time left of its 20 minutes.
            {
              name: "thread first frame",
              script: "scripts/thread-first-frame-browser.ts",
              args: [],
              output: resolve(reportDirectory, "thread-first-frame"),
            },
            // The rooms saved before version 3 of the device's database go once, and nothing else goes.
            {
              name: "saved rooms start clean",
              script: "scripts/room-cache-upgrade-browser.ts",
              args: [],
              output: resolve(reportDirectory, "room-cache-upgrade"),
            },
            // A link to a message ends at the message, also when the server's answer comes on the way.
            {
              name: "link to a message",
              script: "scripts/message-link-browser.ts",
              args: [],
              output: resolve(reportDirectory, "message-link"),
            },
            // Voice messages with a fake microphone: record, hold, listen, send, failures, leave, and the dictation.
            {
              name: "voice messages",
              script: "scripts/voice-message-browser.ts",
              args: [],
              output: resolve(reportDirectory, "voice-message"),
            },
            // "Programar envio": the times, the list, the alarm with the page closed, and someone who lost the room.
            {
              name: "scheduled messages",
              script: "scripts/schedule-browser.ts",
              args: [],
              output: resolve(reportDirectory, "schedule"),
            },
          ];
  let failed = false;
  for (const check of checks) {
    if (stopped) throw Error("Runner interrupted between browser phases");
    await mkdir(check.output, { recursive: true });
    try {
      await phase(check.name, async () => {
        const test = spawn(
          [process.execPath, check.script, ...check.args],
          resolve(check.output, "browser.log"),
          {
            ...process.env,
            TEST_BASE_URL: base,
            TEST_OUTPUT_DIR: check.output,
            // The Worker's local state: a check may seed its D1 (scripts/refs-chips-browser.ts).
            TEST_WORKER_STATE: resolve(privateDirectory, "worker-state"),
          },
        );
        const result = await awaitOwnedBrowserPhase({
          childExited: test.exited,
          workerExited: worker.exited,
          stop,
          deadlineMs: 12 * 60_000,
        });
        assert.equal(result, 0, "Browser gate failed");
      });
    } catch (error) {
      if (suite !== "design-system" || stopped) throw error;
      failed = true;
    }
  }
  assert(!failed, "One or more design-system phases failed");
} catch (error) {
  failure = {
    name: error instanceof Error ? error.name : "UnknownError",
    phase: phases.at(-1)?.name ?? "startup",
  };
  process.exitCode = stopped ? 130 : 1;
} finally {
  stop();
  const active = [...children];
  const timer = setTimeout(() => {
    for (const child of children) child.stop("SIGKILL");
  }, 5000);
  await Promise.allSettled(active.map((child) => child.exited));
  clearTimeout(timer);
  if (reviewModel)
    await reviewModel.close().catch(() => {
      cleanupErrors.push("review-model-fixture-close");
    });
  if (ownedVars) await unlink(devVars);
  process.off("SIGINT", stop);
  process.off("SIGTERM", stop);
  if (cleanupErrors.length) process.exitCode = 1;
  await mkdir(reportDirectory, { recursive: true });
  let runtime: unknown;
  try {
    runtime = await runtimeDiagnostic();
  } catch (error) {
    runtime = {
      diagnosticError: error instanceof Error ? error.name : "UnknownError",
    };
  }
  await writeFile(
    resolve(reportDirectory, "runner.json"),
    JSON.stringify(
      {
        suite,
        sourceRevision: process.env.TEST_APP_REVISION ?? null,
        status: failure || cleanupErrors.length ? "failed" : "passed",
        phases,
        failure,
        cleanupErrors,
        remainingOwnedGroups: children.size,
        reviewModelFixture: reviewModel?.evidence ?? null,
        runtime,
        scope:
          "Disposable loopback local Worker; private raw Worker log and storage are intentionally excluded from artifact upload",
      },
      null,
      2,
    ),
  );
}
