// One disposable Worker for an evidence run: the bundle that prepare.ts wrote, on its own port, over its own copy of
// the seeded state. It listens on the loopback only.
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** The one origin that both builds see. The browser maps it to the Worker's real port (browser.ts), so no address in
 *  the page tells one build from the other. */
export const ORIGIN = "http://127.0.0.1:8797";
/** Whom the seeded data belongs to: nobody real. */
export const VIEWER = "ana@example.test";

/** Signs only fixture sessions of a Worker that listens on the loopback. */
const SECRET = "evidence-run-fixture-data-only-not-a-secret";

/** The cookie that a sign-in at Studio gives (src/auth.ts startSession). */
export function sessionCookie(email: string, at: number) {
  const payload = Buffer.from(JSON.stringify({ email, iat: at })).toString(
    "base64url",
  );
  const signature = new Bun.CryptoHasher("sha256", SECRET)
    .update(payload)
    .digest("base64url");
  return { name: "vb_session", value: `${payload}.${signature}`, url: ORIGIN };
}

export type EvidenceServer = {
  port: number;
  state: string;
  /** Sets the Worker's clock: time counts from `at`. */
  clock(at: number): Promise<void>;
  stop(): Promise<void>;
};

let nextPort = 18100 + (process.pid % 400) * 10;

type StartOptions = {
  /** The folder that prepare.ts wrote for one build. */
  build: string;
  /** Copied, never changed. */
  state?: string;
  /** Worker variables of one scenario, such as a flag. */
  variables?: Record<string, string>;
  /** Written here in place of a temporary copy (the seed). */
  keep?: string;
};

// wrangler looks for free ports of its own and takes them a moment later: two that start at once can pick the same.
let turn: Promise<unknown> = Promise.resolve();
export function startServer(options: StartOptions): Promise<EvidenceServer> {
  const mine = turn.then(async () => {
    for (let left = 3; ; left--)
      try {
        return await startOnce(options);
      } catch (error) {
        if (!left || !String(error).includes("Address already in use"))
          throw error;
      }
  });
  turn = mine.catch(() => {});
  return mine;
}

async function startOnce(options: StartOptions): Promise<EvidenceServer> {
  const state =
    options.keep ?? (await mkdtemp(join(tmpdir(), "deco-evidence-")));
  if (options.state) await cp(options.state, state, { recursive: true });
  const port = nextPort++;
  const variables = {
    DEV_EMAIL: VIEWER,
    SESSION_SECRET: SECRET,
    MODEL_ROUTE: "off",
    MODEL_CLASSIFY: "off",
    MODEL_FAST: "off",
    MODEL_JUDGE: "off",
    // On for DEV_EMAIL without this. A scenario that wants the bar says so.
    PHONE_BOTTOM_BAR: "off",
    ...options.variables,
  };
  const child = Bun.spawn(
    [
      "node",
      resolve(
        import.meta.dirname,
        "../../node_modules/wrangler/bin/wrangler.js",
      ),
      "dev",
      "--local",
      "--config",
      resolve(options.build, "worker/wrangler.jsonc"),
      "--ip",
      "127.0.0.1",
      "--port",
      String(port),
      "--inspector-port",
      String(port + 4000),
      "--persist-to",
      state,
      ...Object.entries(variables).flatMap(([key, value]) => [
        "--var",
        `${key}:${value}`,
      ]),
    ],
    {
      stdin: "ignore",
      stdout: Bun.file(`${state}.log`),
      stderr: Bun.file(`${state}.err`),
      env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "true" },
    },
  );
  const base = `http://127.0.0.1:${port}`;
  const stop = async () => {
    child.kill("SIGTERM");
    const forced = setTimeout(() => child.kill("SIGKILL"), 5000);
    await child.exited;
    clearTimeout(forced);
    if (!options.keep) await rm(state, { recursive: true, force: true });
    await rm(`${state}.log`, { force: true });
    await rm(`${state}.err`, { force: true });
  };
  const until = Date.now() + 120_000;
  for (;;) {
    if (child.exitCode !== null || Date.now() > until) {
      const log = await Bun.file(`${state}.err`).text();
      await stop();
      throw new Error(`The evidence Worker did not start: ${log.slice(-2000)}`);
    }
    // The first answer also makes the database's tables.
    const ready = await fetch(`${base}/api/me`, {
      signal: AbortSignal.timeout(20_000),
    }).then(
      // 401: a scenario with `signedIn` has no DEV_EMAIL.
      (response) => response.ok || response.status === 401,
      () => false,
    );
    if (ready) break;
    await Bun.sleep(150);
  }
  return {
    port,
    state,
    async clock(at) {
      const response = await fetch(`${base}/__evidence/clock?at=${at}`);
      if (!response.ok) throw new Error("The evidence clock did not answer");
    },
    stop,
  };
}
