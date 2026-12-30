// The rooms saved before version 3 of the device's database go once, in real Chromium with a real IndexedDB, against a
// real loopback Worker (web/features/room-cache/store.ts). CI runs it with the Inbox suite. A device of the version
// before has a room with one old message alone: the messages after it could not be read. The app starts: the room
// is read again and all its messages are there; the account's copy, a draft and an unsent message stay; a second
// start deletes nothing. Then the same with an old tab open: one that lets go, and one that does not.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  chromium,
  expect as baseExpect,
  type Page,
  type Route,
} from "@playwright/test";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-room-cache";
await mkdir(output, { recursive: true });

const ANA = "ana-saved@example.test",
  BRUNO = "bruno-saved@example.test",
  DRAFT = "Rascunho que fica aqui",
  UNSENT = "Mensagem que ainda não saiu";
const post = async (path: string, body: unknown, email = ANA) => {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: JSON.stringify(body),
    });
    if (response.status === 429 && attempt < 8) {
      await Bun.sleep(8_000);
      continue;
    }
    const answer = await response.text();
    assert(response.ok, `${path}: ${response.status} ${answer}`);
    return answer ? JSON.parse(answer) : null;
  }
};

type Row = {
  id: string;
  mark?: string;
  room?: { messages: { id: number; thread: string }[]; full?: string[] };
};
type Saved = { version: number; rooms: Row[]; account: Row[] };
/** The database as it is, read with no version and closed at once. */
const read = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Saved>((resolve, reject) => {
        const request = indexedDB.open("deco-room-cache");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result,
            names = [...db.objectStoreNames],
            out: Saved = { version: db.version, rooms: [], account: [] };
          if (!names.length) {
            db.close();
            return resolve(out);
          }
          const tx = db.transaction(names);
          for (const name of names as ("rooms" | "account")[]) {
            const all = tx.objectStore(name).getAll();
            all.onsuccess = () => void (out[name] = all.result as Row[]);
          }
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
        };
      }),
  );
/** Makes the database again as an app of `version` left it. */
const write = (page: Page, version: number, saved: Omit<Saved, "version">) =>
  page.evaluate(
    ({ version, saved }) =>
      new Promise<void>((resolve, reject) => {
        const gone = indexedDB.deleteDatabase("deco-room-cache");
        gone.onerror = gone.onblocked = () => reject(new Error("not deleted"));
        gone.onsuccess = () => {
          const request = indexedDB.open("deco-room-cache", version);
          request.onerror = () => reject(request.error);
          request.onupgradeneeded = () => {
            const db = request.result,
              rooms = db.createObjectStore("rooms", { keyPath: "id" });
            for (const row of saved.rooms) rooms.put(row);
            if (version < 2) return;
            const account = db.createObjectStore("account", { keyPath: "id" });
            for (const row of saved.account) account.put(row);
          };
          request.onsuccess = () => {
            request.result.close();
            resolve();
          };
        };
      }),
    { version, saved },
  );
/** An open tab of an old app. Version 2 lets go for a newer version, version 1 does not. */
const hold = (page: Page, version: number) =>
  page.evaluate(
    (version) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("deco-room-cache", version);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          (window as unknown as { held: IDBDatabase }).held = db;
          if (version > 1) db.onversionchange = () => db.close();
          resolve();
        };
      }),
    version,
  );

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const errors: string[] = [],
  report: Record<string, unknown> = {};
let step = "start";
try {
  for (const [email, name] of [
    [ANA, "Ana Souza"],
    [BRUNO, "Bruno Lima"],
  ])
    await post("/api/me", { name }, email);
  const { id: room } = await post("/api/books", { title: "Projeto Aurora" });
  await post(`/api/books/${room}/members`, { email: BRUNO });
  await post(`/api/books/${room}/invite`, { yes: true }, BRUNO);
  const thread = crypto.randomUUID().slice(0, 8);
  await post("/api/rpc", [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "room.command",
      params: {
        room,
        command: { t: "epic", id: thread, title: "Textos da página" },
      },
    },
  ]);
  const say = (text: string) =>
    post(`/api/books/${room}/post`, { text, thread }, BRUNO);
  for (let index = 1; index <= 30; index++) await say(`Item ${index} fechado.`);

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  context.setDefaultTimeout(30_000);
  await context.addCookies([
    { name: "dev_as", value: encodeURIComponent(ANA), url: base },
    { name: "vb_lang", value: "pt", url: base },
  ]);
  await context.addInitScript(() => {
    try {
      localStorage.setItem("vb:preview-welcome", "0");
      localStorage.setItem("vb:welcome-done", "1");
    } catch {
      /* about:blank has no storage. */
    }
  });
  // A page of the same origin without the app: it reads and writes the device's database.
  await context.route(`${base}/saved-rooms-tool`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>tool</title>" }),
  );
  // While `held`, the server does not answer: what is on the device is only what the start of the app left there.
  let held: Route[] | null = null;
  const letGo = async () => {
    const routes = held ?? [];
    held = null;
    for (const route of routes) await route.continue().catch(() => {});
  };
  await context.route(/\/api\//, async (route) => {
    if (held) held.push(route);
    else await route.continue().catch(() => {});
  });
  await context.routeWebSocket(/\/(realtime|mcp|api)/, (socket) => {
    if (held) void socket.close();
    else socket.connectToServer();
  });
  const tool = await context.newPage();
  await tool.goto(`${base}/saved-rooms-tool`);
  const start = async () => {
    const page = await context.newPage();
    page.on("pageerror", (error) =>
      errors.push(`${step}: ${error.stack || error.message}`),
    );
    await page.goto(`${base}/b/${room}?t=${thread}`);
    return page;
  };
  const rowOf = (page: Page, text: string) =>
    page.locator("[data-room-chat] [data-chat-row]", { hasText: text }).first();
  const inThread = (saved: Saved) =>
    (saved.rooms.find((row) => row.id === room)?.room?.messages ?? [])
      .filter((message) => message.thread === thread)
      .map((message) => message.id);

  step = "a device of the version before";
  let page = await start();
  await expect(rowOf(page, "Item 30 fechado.")).toBeVisible();
  await page.locator("[data-composer] #input").fill(DRAFT);
  await expect
    .poll(async () => inThread(await read(tool)).length)
    .toBeGreaterThan(20);
  await expect
    .poll(async () => (await read(tool)).account.length)
    .toBeGreaterThan(0);
  await expect
    .poll(() =>
      tool.evaluate(
        (text) =>
          Object.entries(localStorage).some(
            ([key, value]) =>
              key.startsWith("vb:draft:") && String(value).includes(text),
          ),
        DRAFT,
      ),
    )
    .toBe(true);
  await page.close();
  const good = await read(tool),
    ids = inThread(good);
  // One old message alone, then the last ones.
  const lost = new Set(ids.slice(1, -5));
  const old = {
    rooms: good.rooms.map((row) => ({
      ...row,
      mark: "old",
      room: {
        ...row.room!,
        messages: row.room!.messages.filter((message) => !lost.has(message.id)),
      },
    })),
    account: good.account.map((row) => ({ ...row, mark: "old" })),
  };
  await tool.evaluate(
    ({ key, item }) => localStorage.setItem(key, JSON.stringify([item])),
    {
      key: `vb:outbox:${JSON.stringify([ANA, room, thread])}`,
      item: {
        clientId: "unsent-1",
        thread,
        text: UNSENT,
        files: [],
        ts: Date.now(),
        baseline: ids.at(-1)!,
        status: "failed",
        error: "too long",
      },
    },
  );
  const marks = async () => {
    const saved = await read(tool);
    return {
      version: saved.version,
      rooms: saved.rooms.map((row) => row.mark ?? "new"),
      account: saved.account.map((row) => row.mark ?? "new"),
    };
  };

  step = "the first start";
  await write(tool, 2, old);
  held = [];
  page = await start();
  await expect.poll(async () => (await read(tool)).version).toBe(3);
  const after = await marks();
  report.first = after;
  assert.deepEqual(after, { version: 3, rooms: [], account: ["old"] });
  await letGo();
  await page.reload();
  // Every message of the thread is there, the ones that the old copy did not have too.
  await expect(rowOf(page, "Item 30 fechado.")).toBeVisible();
  for (const index of [15, 2, 1]) {
    await rowOf(page, `Item ${index} fechado.`).scrollIntoViewIfNeeded();
    await expect(rowOf(page, `Item ${index} fechado.`)).toBeVisible();
  }
  await expect(page.locator("[data-composer] #input")).toHaveValue(DRAFT);
  await expect(rowOf(page, UNSENT)).toBeAttached();
  await page.screenshot({ path: `${output}/first-start.png` });
  await expect
    .poll(async () => inThread(await read(tool)).length)
    .toBeGreaterThan(20);
  await page.close();

  step = "the second start";
  const next = await read(tool);
  await tool.evaluate(
    (rows) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("deco-room-cache");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result,
            tx = db.transaction("rooms", "readwrite");
          for (const row of rows) tx.objectStore("rooms").put(row);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      }),
    next.rooms.map((row) => ({ ...row, mark: "kept" })),
  );
  held = [];
  page = await start();
  // The server does not answer: the lists come from the account's copy.
  await expect(page.getByText("Projeto Aurora").first()).toBeVisible();
  report.second = await marks();
  assert.deepEqual(
    (await marks()).rooms,
    next.rooms.map(() => "kept"),
  );
  await page.close();
  held = null;

  step = "an old tab that lets go";
  await write(tool, 2, old);
  const tab = await context.newPage();
  await tab.goto(`${base}/saved-rooms-tool`);
  await hold(tab, 2);
  held = [];
  page = await start();
  await expect.poll(async () => (await read(tool)).version).toBe(3);
  report.letsGo = await marks();
  assert.deepEqual(await marks(), {
    version: 3,
    rooms: [],
    account: ["old"],
  });
  // The old tab cannot write its rooms again: not with what it has open, and not with a new open.
  const refused = await tab.evaluate(async () => {
    const out: string[] = [];
    try {
      (window as unknown as { held: IDBDatabase }).held.transaction("rooms");
      out.push("open");
    } catch (error) {
      out.push((error as Error).name);
    }
    out.push(
      await new Promise<string>((resolve) => {
        const request = indexedDB.open("deco-room-cache", 2);
        request.onsuccess = () => resolve("open");
        request.onerror = () => resolve(request.error!.name);
      }),
    );
    return out;
  });
  assert.deepEqual(refused, ["InvalidStateError", "VersionError"]);
  await page.close();
  await letGo();

  step = "an old tab that does not let go";
  await write(tool, 1, old);
  await hold(tab, 1);
  page = await start();
  await expect(rowOf(page, "Item 30 fechado.")).toBeVisible();
  await tab.close();
  // The app is still open: it gets the database now, and the next message is saved.
  await expect.poll(async () => (await read(tool)).version).toBe(3);
  await say("Agora sim.");
  await expect(rowOf(page, "Agora sim.")).toBeVisible();
  await expect
    .poll(async () => inThread(await read(tool)).length)
    .toBeGreaterThan(20);
  report.holds = await marks();
  assert.deepEqual((await marks()).rooms, ["new"]);
  await context.close();
  assert.deepEqual(errors, []);
  console.log("saved rooms start clean: ok");
} catch (error) {
  console.log(
    `${step}: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
  for (const [index, context] of browser.contexts().entries())
    for (const [at, page] of context.pages().entries())
      await page
        .screenshot({ path: `${output}/failure-${index}-${at}.png` })
        .catch(() => {});
} finally {
  await writeFile(
    `${output}/results.json`,
    JSON.stringify({ step, errors, report }, null, 2),
  );
  await browser.close();
}
