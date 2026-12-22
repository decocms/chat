// The local preview: "hoje" and "novo" over the same chosen conversations. It listens on 127.0.0.1 only (but see --lan).
//
//   bun scripts/thread-sync/preview/serve.ts --fake     invented messages; no credential, no network
//   bun scripts/thread-sync/preview/serve.ts            a real account: only with the owner's approval of that run
//   bun scripts/thread-sync/preview/serve.ts wipe       deletes what the preview saved in the browser, then ends
//   … --port 4790 --origin https://chat.decocms.com --same-window join --confirm-ms 60000
//
// With a real account it asks on standard input, in this order: the access token (not shown), then one link of a
// conversation on each line (/b/<room> or /b/<room>?t=<thread>), then an empty line. Nothing of it goes in the
// command, the environment, a file or a log. (A random key that only names the saved copies is kept in
// ~/.local/state/deco-chat-thread-sync-preview, so a restart finds them; `wipe` deletes it.) The token stays in this process, and ends with it (Ctrl+C).
// Take the token from a separate `deco-chat login` (DECO_CHAT_HOME), never from the login that you use. That grant can
// only read on POST /api/rpc, but it can also post on /mcp: revoke it after the test.
//
// The browser on another machine: an SSH tunnel to the same port number, never the local network. On that machine:
//   ssh -N -L 127.0.0.1:4790:127.0.0.1:4790 <user>@<this machine>
// With invented messages only, a browser on the local network can open it with no tunnel:
//   … --fake --lan <this machine>.local          (and to delete the copies: … wipe --fake --lan <this machine>.local)
// Without --fake it does not start. That address is not a secure context: the browser gives no lock between tabs.
// The database belongs to the address in the browser, so keep the same port, also for `wipe`.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createLabels, labelKeyOf } from "../adapter/labels";
import {
  createReadOnlyFetch,
  createThreadSource,
  type Link,
} from "../adapter/read-only";
import { createPageHandler } from "../adapter/page-handler";
import { createTodaySource } from "../adapter/today-reads";
import { BEARER, fakeServer, OTHER, ROOM } from "../adapter/fake";

type Options = {
  origin: string;
  bearer: string;
  labelKey: Uint8Array;
  links: Link[];
  port: number;
  sameWindow: "join" | "own";
  confirmMs: number;
  fake: boolean;
  /** Listen on the local network, for this host name only. Only with invented messages. */
  lan?: string;
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
};
/** A link of a conversation, on this origin only: the token goes there. */
export function linkOf(text: string, origin: string): Link | null {
  try {
    const url = new URL(text.trim());
    const room = /^\/b\/([a-z0-9]{6,40})\/?$/.exec(url.pathname)?.[1];
    if (url.origin !== new URL(origin).origin || !room) return null;
    const thread =
      url.searchParams.get("t") ??
      /^#e([\w-]{1,64})$/.exec(url.hash)?.[1] ??
      "main";
    return thread.length <= 64 ? { room, thread } : null;
  } catch {
    return null;
  }
}
async function assetsOf() {
  const here = import.meta.dir;
  const built = await Bun.build({
    entrypoints: [`${here}/page.ts`],
    target: "browser",
  });
  if (!built.success) throw new Error("The page did not build.");
  return {
    "/": {
      type: "text/html",
      body: await Bun.file(`${here}/page.html`).text(),
    },
    "/wipe": {
      type: "text/html",
      body: await Bun.file(`${here}/page.html`).text(),
    },
    "/page.css": {
      type: "text/css",
      body: await Bun.file(`${here}/page.css`).text(),
    },
    "/page.js": {
      type: "text/javascript",
      body: await built.outputs[0]!.text(),
    },
  };
}
/** <user>:<grant>:<secret>: the user part stays the same after a new login. */
export const accountOf = (bearer: string) => bearer.split(":", 1)[0]!;
const STATE = join(
  process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"),
  "deco-chat-thread-sync-preview",
);
/** A random key, only to name the saved copies: with it a restart finds them again. It opens nothing, and it is not
 *  the credential. `wipe` deletes it. */
export async function labelKey(dir = STATE): Promise<Uint8Array> {
  const file = join(dir, "label-key");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const fresh = crypto.getRandomValues(new Uint8Array(32));
  try {
    await writeFile(file, fresh, { flag: "wx", mode: 0o600 });
    return fresh;
  } catch {
    const kept = new Uint8Array(await readFile(file));
    if (kept.length === 32) return kept;
    // It was cut: the copies with the old names are only not found.
    await writeFile(file, fresh, { mode: 0o600 });
    return fresh;
  }
}
export const forgetLabelKey = (dir = STATE) =>
  rm(join(dir, "label-key"), { force: true });
/** Where to listen, and the only host name that a request can have. The local network is not encrypted and anyone on
 *  it can connect: never for a real account. */
export function addressOf(
  port: number,
  lan: string | undefined,
  fake: boolean,
) {
  if (lan === undefined)
    return { hostname: "127.0.0.1", host: `127.0.0.1:${port}` };
  if (!fake) throw new Error("--lan is only for --fake.");
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(lan))
    throw new Error("--lan needs the host name of this machine.");
  return { hostname: "0.0.0.0", host: `${lan}:${port}` };
}
export async function startPreview(options: Options) {
  const { hostname, host } = addressOf(options.port, options.lan, options.fake);
  const pageKey = Buffer.from(
    crypto.getRandomValues(new Uint8Array(32)),
  ).toString("base64url");
  // One of each for each mode: a mode does not get the other one's answers, and the counts are apart.
  const upstream = () =>
    createReadOnlyFetch({
      origin: options.origin,
      bearer: () => options.bearer,
      rooms: options.links.map((l) => l.room),
      fetch: options.fetch,
    });
  const hoje = upstream(),
    novo = upstream();
  const labels = createLabels(options.labelKey, {
    origin: options.origin,
    account: accountOf(options.bearer),
  });
  const source = createThreadSource(novo, options.links, labels);
  await source.start();
  const server = Bun.serve({
    hostname,
    port: options.port,
    development: false,
    fetch: createPageHandler({
      host,
      pageKey,
      novo: {
        source,
        upstream: novo,
      },
      hoje: {
        source: createTodaySource(hoje, options.links, labels),
        upstream: hoje,
      },
      config: {
        keys: [...new Set(options.links.map((l) => labelKeyOf(labels, l)))],
        replica: labels.replica(options.links),
        sameWindow: options.sameWindow,
        confirmMs: options.confirmMs,
        fake: options.fake,
      },
      assets: await assetsOf(),
    }),
    // The error can have a link or an answer in it.
    error: () => new Response("error", { status: 500 }),
  });
  return {
    url: `http://${host}/#key=${pageKey}`,
    pageKey,
    server,
    stop: () => server.stop(true),
  };
}
/** Serves only the page that deletes the browser's copies, until it says that it did. */
export async function serveWipe(port: number, lan?: string, fake = false) {
  const { hostname, host } = addressOf(port, lan, fake);
  const assets = await assetsOf();
  let end = () => {};
  const done = new Promise<void>((resolve) => (end = resolve));
  const server = Bun.serve({
    hostname,
    port,
    development: false,
    fetch(request) {
      const url = new URL(request.url);
      if (request.headers.get("host") !== host)
        return new Response("host", { status: 403 });
      if (url.pathname === "/favicon.ico")
        return new Response(null, { status: 204 });
      if (
        url.pathname === "/wiped" &&
        request.method === "POST" &&
        request.headers.get("origin") === `http://${host}`
      ) {
        setTimeout(end, 50);
        return new Response("ok");
      }
      const asset = Object.hasOwn(assets, url.pathname)
        ? assets[url.pathname as keyof typeof assets]
        : null;
      return asset
        ? new Response(asset.body, {
            headers: {
              "content-type": `${asset.type}; charset=utf-8`,
              "cache-control": "no-store",
            },
          })
        : new Response("not found", { status: 404 });
    },
  });
  return {
    url: `http://${host}/wipe`,
    done: done.then(() => server.stop(true)),
  };
}

/** Invented conversations, with an answer time like a real one. */
export function fakeAccount(latencyMs = 120) {
  const fake = fakeServer();
  const words = "uma mensagem inventada para o teste da prévia ";
  let place = 0;
  const fill = (room: string, thread: string, n: number) => {
    // Each text says its conversation: a wrong one on the screen can be seen.
    place++;
    for (let i = 0; i < n; i++)
      fake.post(
        room,
        thread,
        `${i + 1}. [conversa ${place}] ${words.repeat(1 + (i % 7))}`,
      );
  };
  fill(ROOM, "main", 240);
  fill(ROOM, "abc123", 45);
  fill(OTHER, "main", 90);
  fake.slow(latencyMs);
  const links: Link[] = [
    { room: ROOM, thread: "main" },
    { room: ROOM, thread: "abc123" },
    { room: OTHER, thread: "main" },
  ];
  return { fake, links };
}

/** One line at a time from standard input. The secret is not shown on a terminal. */
function createPrompt() {
  const input = process.stdin;
  let text = "",
    ended = false,
    wake = () => {};
  input.setEncoding("utf8");
  input.on("data", (chunk: string) => ((text += chunk), wake()));
  input.on("end", () => ((ended = true), wake()));
  return {
    async line(label: string, secret = false): Promise<string> {
      process.stderr.write(label);
      if (secret && input.isTTY) input.setRawMode(true);
      try {
        for (;;) {
          if (secret && text.includes("\u0003")) process.exit(130);
          const at = text.search(/[\r\n]/);
          if (at >= 0) {
            const line = text.slice(0, at);
            text = text.slice(at + (text.startsWith("\r\n", at) ? 2 : 1));
            // Backspace, on a terminal that does not edit the line.
            return line.replace(/[^\u007f]\u007f/g, "").trim();
          }
          if (ended) {
            const line = text;
            text = "";
            return line.trim();
          }
          await new Promise<void>((resolve) => (wake = resolve));
        }
      } finally {
        if (secret && input.isTTY) {
          input.setRawMode(false);
          process.stderr.write("\n");
        }
      }
    },
    close: () => input.pause(),
  };
}

async function main() {
  const arg = (name: string) => {
    const at = process.argv.indexOf(`--${name}`);
    return at < 0 ? undefined : process.argv[at + 1];
  };
  const port = Number(arg("port") ?? 4790);
  const fakeRun = process.argv.includes("--fake");
  const asked = process.argv.some((a) => /^--lan(=|$)/.test(a));
  const lan = asked ? (arg("lan") ?? "") : undefined;
  // Before anything else, and before a token is asked for.
  addressOf(port, lan, fakeRun);
  if (process.argv[2] === "wipe") {
    const wipe = await serveWipe(port, lan, fakeRun);
    console.info(
      `Open this address in the browser that you used for the test:\n${wipe.url}`,
    );
    await wipe.done;
    // The run with invented messages has no key of its own.
    if (!fakeRun) await forgetLabelKey();
    console.info("The browser deleted the local copies.");
    return;
  }
  const settings = {
    port,
    sameWindow:
      arg("same-window") === "join" ? ("join" as const) : ("own" as const),
    confirmMs: Number(arg("confirm-ms") ?? 60_000),
  };
  if (fakeRun) {
    const { fake, links } = fakeAccount();
    const preview = await startPreview({
      ...settings,
      origin: "http://localhost:9",
      bearer: BEARER,
      // Invented messages: the names do not have to hide anything.
      labelKey: new Uint8Array(32),
      links,
      fake: true,
      ...(lan === undefined ? {} : { lan }),
      fetch: fake.fetch,
    });
    console.info(`Invented messages, no account. Open:\n${preview.url}`);
    return;
  }
  const origin = arg("origin") ?? "https://chat.decocms.com";
  const prompt = createPrompt();
  const bearer = await prompt.line("Access token (not shown): ", true);
  if (!/^\S{20,}$/.test(bearer)) throw new Error("That is not a token.");
  const links: Link[] = [];
  for (;;) {
    const line = await prompt.line(
      `Link ${links.length + 1} (empty to start): `,
    );
    if (!line) break;
    const link = linkOf(line, origin);
    if (link) links.push(link);
    else
      process.stderr.write(
        "Not a link of a conversation on this origin. Not used.\n",
      );
  }
  prompt.close();
  if (!links.length) throw new Error("No conversation was chosen.");
  const preview = await startPreview({
    ...settings,
    origin,
    bearer,
    labelKey: await labelKey(),
    links,
    fake: false,
    fetch: (input, init) => fetch(input, init),
  });
  console.info(
    `${links.length} conversations. Open this address (it has the key of this run):\n${preview.url}`,
  );
}
if (import.meta.main)
  await main().catch((error: unknown) => {
    // Only this file's own messages: another error can have a link in it.
    const said =
      error instanceof Error &&
      /^(That is|No conv|The page|--lan)/.test(error.message);
    console.error(
      said ? (error as Error).message : "The preview did not start.",
    );
    process.exit(1);
  });
