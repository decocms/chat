// Real loopback Worker/Book/DocRoom verification. No canonical/API/provider mocks.
import { receivedEvent, sentFrame } from "./room-frames";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { request as httpRequest } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import {
  documentMode,
  openRoomPane,
  localBrowserError,
} from "./browser-fixtures";
import {
  chromium,
  expect as baseExpect,
  type BrowserContext,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";
import * as z from "zod/mini";
import { AccessContext } from "../shared/schemas";
import { browserFixtures } from "./browser-fixtures";
import { testAgent } from "./test-mcp";
const expect = baseExpect.configure({ timeout: 90_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
const app = process.env.TEST_SOURCE_URL ?? base;
for (const value of [base, app])
  assert(
    /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(value),
    "Loopback only",
  );
assert.equal(
  new URL(app).hostname,
  new URL(base).hostname,
  "Worker/source must share cookie hostname",
);
const output =
  process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-documents-browser";
await mkdir(output, { recursive: true });
const results: Record<string, unknown> = {
  status: "running",
  servedRevisionSuppliedByRunner: process.env.TEST_APP_REVISION ?? null,
  harnessRevision: (await Bun.$`git rev-parse HEAD`.quiet()).text().trim(),
  phases: [],
  fixtures: [
    "font/local runner isolation",
    "Yjs transport disconnect only; server frames forwarded unchanged",
  ],
  gaps: [
    "Chromium only; mobile viewport is not Safari/iOS, hardware IME or touch-device acceptance",
    "DEV identities do not verify email/session issuance",
    "Mirror convergence is observable; crash durability/replication is not proven",
    "No backend database/KV seeding or fabricated canonical events",
    "Harness leaves uniquely named local rooms and its real OAuth grant for inspection; use disposable Worker persistence",
  ],
};
const phases: string[] = [];
results.phases = phases;
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const contexts: BrowserContext[] = [];
let phase = "setup";
let substep: string | null = null;
const pageErrors: {
  phase: string;
  substep: string | null;
  name: string;
  locations: string[];
}[] = [];
const ownershipSteps: { name: string; status: string; ms?: number }[] = [];
results.pageErrors = pageErrors;
results.ownershipSteps = ownershipSteps;
async function ownershipStep(name: string, run: () => Promise<void>) {
  substep = name;
  const item = { name, status: "running", ms: 0 };
  ownershipSteps.push(item);
  const start = Date.now();
  try {
    await run();
    item.status = "passed";
  } catch (error) {
    item.status = "failed";
    throw error;
  } finally {
    item.ms = Date.now() - start;
  }
}
const stopped = () => void browser.close();
process.once("SIGINT", stopped);
process.once("SIGTERM", stopped);
function relay(context: BrowserContext) {
  let offline = false;
  const pairs = new Set<{ client: WebSocketRoute; server: WebSocketRoute }>();
  const stats = {
    real4003: 0,
    connections: 0,
    stale: 0,
    fetched: 0,
    fullTextCommands: 0,
  };
  context.on("page", (page) =>
    page.on("websocket", (socket) => {
      if (!new URL(socket.url()).pathname.startsWith("/ws/")) return;
      socket.on("framesent", (event) => {
        if (sentFrame(event.payload)?.t === "doc") stats.fullTextCommands++;
      });
      socket.on("framereceived", (event) => {
        const frame = receivedEvent(event.payload);
        if (frame?.t === "doc") frame.stale ? stats.stale++ : stats.fetched++;
      });
    }),
  );
  return {
    stats,
    async install() {
      await context.routeWebSocket(
        (url) => url.pathname.startsWith("/yjs/"),
        (client) => {
          if (offline) {
            client.close({
              code: 1012,
              reason: "Declared test transport outage",
            });
            return;
          }
          const server = client.connectToServer(),
            pair = { client, server };
          pairs.add(pair);
          stats.connections++;
          client.onMessage((data) => server.send(data));
          server.onMessage((data) => client.send(data));
          const safeCode = (code: number | undefined) =>
            !code || code === 1006 || code === 1005 ? 1011 : code;
          client.onClose((code, reason) => {
            pairs.delete(pair);
            server.close({ code: safeCode(code), reason });
          });
          server.onClose((code, reason) => {
            pairs.delete(pair);
            if (code === 4003) stats.real4003++;
            client.close({ code: safeCode(code), reason });
          });
        },
      );
    },
    cut() {
      offline = true;
      for (const pair of [...pairs]) {
        pair.client.close({
          code: 1012,
          reason: "Declared test transport outage",
        });
        pair.server.close({ code: 1012 });
      }
      pairs.clear();
    },
    restore() {
      offline = false;
    },
  };
}
async function upgradeStatus(context: BrowserContext, path: string) {
  const cookie = (await context.cookies(base))
    .map((value) => value.name + "=" + value.value)
    .join("; ");
  return new Promise<number>((resolve, reject) => {
    const request = httpRequest(new URL(path, base), {
      headers: {
        cookie,
        origin: base,
        connection: "Upgrade",
        upgrade: "websocket",
        "sec-websocket-version": "13",
        "sec-websocket-key": randomBytes(16).toString("base64"),
      },
    });
    request.setTimeout(30_000, () =>
      request.destroy(new Error("Upgrade probe deadline")),
    );
    request.on("response", (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    request.on("upgrade", (_response, socket) => {
      socket.destroy();
      resolve(101);
    });
    request.on("error", reject);
    request.end();
  });
}
async function identity(context: BrowserContext, email: string) {
  const response = await context.request.get(
    `${base}/api/dev/as?email=${encodeURIComponent(email)}`,
  );
  assert(response.ok(), "DEV identity endpoint required");
  await context.addCookies([{ name: "vb_lang", value: "en", url: base }]);
  const me = await context.request.get(base + "/api/me");
  const value = z
    .object({ email: z.string(), v: z.string() })
    .parse(await me.json());
  assert.equal(value.email, email);
  return value;
}
const documentEditor = (page: Page) =>
  page.locator("[data-document-editor] .cm-content");
async function edit(page: Page) {
  await expect(page.locator(".book:not(.skel)")).toBeAttached();
  const welcome = page.locator("dialog.welcome[open]");
  if (await welcome.isVisible()) {
    await welcome.getByRole("button", { name: /^(Skip|Pular)$/ }).click();
    await expect(welcome).toHaveCount(0);
  }
  await documentMode(page, "edit");
  const editor = documentEditor(page);
  await expect(editor).toBeVisible();
  await expect(editor).toHaveAttribute("contenteditable", "true");
  return editor;
}
async function copiedEditorText(page: Page) {
  const editor = documentEditor(page);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+c");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  await page.keyboard.press("ArrowRight");
  return text;
}
async function append(page: Page, text: string) {
  const editor = documentEditor(page);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText(text);
}
try {
  const suffix = Date.now().toString(36);
  const ownerEmail = `doc-owner-${suffix}@example.test`,
    peerEmail = `doc-peer-${suffix}@example.test`,
    otherEmail = `doc-other-${suffix}@example.test`;
  const owner = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: "en-US",
  });
  const peer = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: "en-US",
  });
  contexts.push(owner, peer);
  for (const context of contexts) {
    context.on("page", (page) =>
      page.on("pageerror", (error) =>
        pageErrors.push({
          phase,
          substep,
          ...localBrowserError(error, [
            new URL(app).origin,
            new URL(base).origin,
          ]),
        }),
      ),
    );
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: base,
    });
    if (app !== base)
      await context.grantPermissions(["clipboard-read", "clipboard-write"], {
        origin: app,
      });
    context.setDefaultTimeout(90_000);
    context.setDefaultNavigationTimeout(120_000);
    await browserFixtures(context, base);
  }
  const aWire = relay(owner),
    bWire = relay(peer);
  await aWire.install();
  await bWire.install();
  const me = await identity(owner, ownerEmail);
  await identity(peer, peerEmail);
  results.version = me.v;
  const a = await owner.newPage(),
    b = await peer.newPage();
  const agent = await testAgent(a, base);
  const created = await owner.request.post(base + "/api/books", {
    headers: { origin: base },
    data: { title: `Document verification ${suffix}` },
  });
  assert(created.ok());
  const room = z.object({ id: z.string() }).parse(await created.json()).id;
  results.room = room;
  // Agents start off in a room (#658): the owner switches the fixture agent on.
  await agent.switchOn(room);
  async function invite(email: string) {
    const response = await owner.request.post(
      `${base}/api/books/${room}/members`,
      { headers: { origin: base }, data: { email } },
    );
    assert(response.ok(), `Invite status ${response.status()}`);
  }
  await invite(peerEmail);
  // Invites wait for a yes: the peer joins (otherEmail below stays invited).
  const joined = await peer.request.post(`${base}/api/books/${room}/invite`, {
    headers: { origin: base },
    data: { yes: true },
  });
  assert(joined.ok(), `Join status ${joined.status()}`);
  const epic = z.object({ epic_id: z.string() }).parse(
    await agent("start_thread", {
      room_id: room,
      title: "Document scope",
      why: "Real CRDT verification",
      tasks: ["Canonical task"],
      backlog: true,
    }),
  ).epic_id;
  async function setDoc(markdown: string, epicId?: string) {
    await agent("update_doc", {
      room_id: room,
      markdown,
      ...(epicId ? { epic_id: epicId } : {}),
    });
  }
  async function readDoc(epicId?: string) {
    const value = z
      .object({
        // A read of one thread has no room doc.
        doc: z.optional(z.string()),
        epics: z.array(
          z.object({ id: z.string(), doc: z.optional(z.string()) }),
        ),
      })
      .parse(
        await agent("read_room", {
          room_id: room,
          all: true,
          epic_id: epicId ?? "main",
        }),
      );
    return epicId
      ? (value.epics.find((item) => item.id === epicId)?.doc ?? "")
      : (value.doc ?? "");
  }
  const rootSeed = "# Real document\n\nRoot αβ 日本語 👩🏽‍💻\n";
  await setDoc(rootSeed);
  await a.goto(`${app}/b/${room}`);
  await b.goto(`${app}/b/${room}`);
  await expect(a.locator("[data-document]")).toBeAttached();
  await expect(b.locator("[data-document]")).toBeAttached();
  results.shellVersion = await a
    .locator('meta[name="vb-v"]')
    .evaluateAll((nodes) => nodes[0]?.getAttribute("content") ?? null);
  const scripts = await a
    .locator("script[src]")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("src") ?? ""),
    );
  const asset = scripts.find((src) => /app\.js/.test(src));
  if (asset) {
    const bytes = await owner.request.get(new URL(asset, app).href);
    assert(bytes.ok());
    results.asset = {
      path: new URL(asset, app).pathname,
      sha256: createHash("sha256")
        .update(await bytes.body())
        .digest("hex"),
    };
  } else
    assert(
      scripts.some((src) => src.includes("svelte/main")),
      "Recognizable compiled or source entry required",
    );
  phase = "unicode and collaborative undo";
  phase = "unicode: open owner editor";
  await edit(a);
  phase = "unicode: open peer editor";
  await edit(b);
  phase = "unicode: owner write reaches peer";
  await append(a, "\nUnicode café 日本語 🧪");
  await expect(documentEditor(b)).toContainText("Unicode café 日本語 🧪");
  phase = "unicode: peer write reaches owner";
  await append(b, "\nPeer Ω🚀");
  await expect(documentEditor(a)).toContainText("Peer Ω🚀");
  // Separate real editor undo capture groups; no fake timer or direct Y.Doc mutation.
  await a.waitForTimeout(650);
  await append(a, "\nUNDO_MARKER");
  await expect(documentEditor(b)).toContainText("UNDO_MARKER");
  await a.keyboard.press("ControlOrMeta+z");
  await expect(documentEditor(a)).not.toContainText("UNDO_MARKER");
  await expect(documentEditor(b)).not.toContainText("UNDO_MARKER");
  await expect.poll(() => readDoc()).toContain("Peer Ω🚀");
  await setDoc((await readDoc()) + "\nAGENT_CANONICAL_UPDATE\n");
  await expect(documentEditor(a)).toContainText("AGENT_CANONICAL_UPDATE");
  await expect(documentEditor(b)).toContainText("AGENT_CANONICAL_UPDATE");
  phase = "unicode and collaborative undo";
  phases.push(phase);
  phase = "scoped epic, crumbs and >8k offline reconnect";
  await a.goto(`${app}/b/${room}?t=${epic}`);
  await b.goto(`${app}/b/${room}?t=${epic}`);
  await edit(a);
  await edit(b);
  // The header's … menu switches between the room's doc and the thread's.
  const scope = async (name: "Room doc" | "Thread doc") => {
    await a
      .locator("[data-document-bar]")
      .getByRole("button", { name: "More options" })
      .click();
    await a.getByRole("menuitemradio", { name }).click();
  };
  await expect(
    a.locator("[data-document-bar]").getByRole("button", {
      name: "More options",
    }),
  ).toBeVisible();
  await scope("Room doc");
  await expect(documentEditor(a)).toContainText("AGENT_CANONICAL_UPDATE");
  await scope("Thread doc");
  await expect(documentEditor(a)).not.toContainText("AGENT_CANONICAL_UPDATE");
  const original = await documentEditor(a).elementHandle();
  assert(original);
  aWire.cut();
  const offline =
    "\n```text\n" +
    Array.from(
      { length: 160 },
      (_, i) => `offline-${i}-日本語-${"x".repeat(55)}`,
    ).join("\n") +
    "\n```\nOFFLINE_END\n";
  assert(offline.length > 8192);
  await append(a, offline);
  await append(b, "\nONLINE_PEER_MARKER\n");
  aWire.restore();
  await expect.poll(() => copiedEditorText(a)).toContain("ONLINE_PEER_MARKER");
  await expect.poll(() => copiedEditorText(b)).toContain("OFFLINE_END");
  assert(
    await original.evaluate((node) => node.isConnected),
    "Transient reconnect keeps same CM element/Y.Doc owner",
  );
  await expect.poll(() => readDoc(epic)).toContain("OFFLINE_END");
  await expect.poll(() => readDoc(epic)).toContain("ONLINE_PEER_MARKER");
  await expect
    .poll(() => aWire.stats.stale + bWire.stats.stale)
    .toBeGreaterThan(0);
  await expect
    .poll(() => aWire.stats.fetched + bWire.stats.fetched)
    .toBeGreaterThan(0);
  phases.push(phase);
  phase = "all-editor4003 authorized recovery";
  const beforeKickA = aWire.stats.real4003,
    beforeKickB = bWire.stats.real4003,
    beforeWrites = aWire.stats.fullTextCommands;
  await invite(otherEmail);
  await expect.poll(() => aWire.stats.real4003).toBeGreaterThan(beforeKickA);
  await expect.poll(() => bWire.stats.real4003).toBeGreaterThan(beforeKickB);
  await expect(documentEditor(a)).toHaveAttribute("contenteditable", "true");
  assert(
    await original.evaluate((node) => node.isConnected),
    "Authorized peer resumes original CM/Y.Doc",
  );
  await append(a, "\nAFTER_AUTHORIZED_KICK\n");
  await expect
    .poll(() => copiedEditorText(b))
    .toContain("AFTER_AUTHORIZED_KICK");
  assert.equal(
    aWire.stats.fullTextCommands,
    beforeWrites,
    "Recovery must not resend whole-text fallback doc command",
  );
  phases.push(phase);
  phase = "deleted open epic cannot retarget room document";
  const rootBeforeDelete = await readDoc();
  await agent("delete_thread", { room_id: room, epic_id: epic });
  await expect(
    a.locator("[data-document-bar]").getByRole("button", {
      name: "More options",
    }),
  ).toHaveCount(0);
  await expect.poll(() => readDoc()).toBe(rootBeforeDelete);
  assert.equal(
    await upgradeStatus(owner, `/yjs/${room}~${epic}`),
    404,
    "Fresh deleted scope upgrade must be refused",
  );
  phases.push(phase);
  phase = "task slot, real Mermaid and uploaded image";
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1kAAAAASUVORK5CYII=",
    "base64",
  );
  const upload = await owner.request.post(
    `${base}/api/books/${room}/files?name=pixel.png`,
    { headers: { origin: base, "content-type": "image/png" }, data: image },
  );
  assert(upload.ok());
  const uploaded = z.object({ id: z.string() }).parse(await upload.json());
  const imageUrl = `/api/books/${room}/files/${uploaded.id}`;
  await setDoc(
    `# Real preview\n\n![safe image](${imageUrl})\n\n\`\`\`mermaid\ngraph TD\nA-->B\n\`\`\`\n\n\`\`\`mermaid\ngraph TD\nA-->B\n\`\`\`\n\n## Tarefas\n- [ ] Canonical root task\n`,
  );
  await a.goto(`${app}/b/${room}`);
  await documentMode(a, "preview");
  await expect(a.locator("[data-document-tasks]")).toHaveCount(1);
  const preview = a.locator("[data-document-preview]");
  await expect(preview.locator("img")).toHaveCount(1);
  await expect
    .poll(() =>
      preview
        .locator("img")
        .evaluate(
          (node) =>
            node instanceof HTMLImageElement &&
            node.complete &&
            node.naturalWidth > 0,
        ),
    )
    .toBe(true);
  await expect(preview.locator("img")).toHaveAttribute(
    "referrerpolicy",
    "no-referrer",
  );
  await expect(preview.locator("figure svg")).toHaveCount(2, {
    timeout: 120_000,
  });
  const svgSafety = await preview.locator("figure svg").evaluateAll((nodes) => {
    const ids = nodes.flatMap((node) =>
      Array.from(node.querySelectorAll("[id]")).map((item) => item.id),
    );
    return {
      unique: new Set(ids).size === ids.length,
      active: nodes.some(
        (node) => !!node.querySelector("script,foreignObject,style,image"),
      ),
      unsafe: nodes.some((node) =>
        Array.from(node.querySelectorAll("*")).some((item) =>
          Array.from(item.attributes).some((attr) =>
            /^on|^style$/i.test(attr.name),
          ),
        ),
      ),
    };
  });
  assert(
    svgSafety.unique && !svgSafety.active && !svgSafety.unsafe,
    "Mermaid SVG must be inert with private diagram IDs",
  );
  await preview.screenshot({ path: `${output}/document-preview.png` });
  phases.push(phase);
  // A click on the doc's text only selects (Gui, deco.chat msg 8757); a selection goes to the reply as a quote.
  phase = "click selects, Citar na resposta quotes the selection";
  await setDoc(
    "# Seleção\n\nUm parágrafo para selecionar e citar na resposta.\n",
  );
  const passage = preview.locator("p", {
    hasText: "Um parágrafo para selecionar",
  });
  await expect(passage).toBeVisible();
  const line = await passage.boundingBox();
  assert(line);
  const middle = line.y + line.height / 2;
  await a.mouse.click(line.x + 20, middle);
  await a.waitForTimeout(500);
  await expect(a.locator("[data-document-editor]")).toBeHidden();
  await a.mouse.move(line.x + 1, middle);
  await a.mouse.down();
  await a.mouse.move(line.x + line.width - 1, middle, { steps: 8 });
  await a.mouse.up();
  await a.locator("[data-doc-quote] button").click();
  await expect(a.locator("[data-composer-quote]")).toContainText(
    "Um parágrafo para selecionar",
  );
  await expect(a.locator("[data-composer] #input")).toBeFocused();
  await a
    .locator("[data-composer-quote]")
    .getByRole("button", { name: /^(Remover trecho|Remove passage)$/ })
    .click();
  phases.push(phase);
  phase = "removed member privacy and authorized peer resume";
  await b.goto(`${app}/b/${room}`);
  await edit(a);
  await edit(b);
  const kicked = aWire.stats.real4003;
  const removal = await owner.request.delete(
    `${base}/api/books/${room}/members/${encodeURIComponent(peerEmail)}`,
    { headers: { origin: base } },
  );
  assert(removal.ok());
  await expect.poll(() => aWire.stats.real4003).toBeGreaterThan(kicked);
  await expect(documentEditor(a)).toHaveAttribute("contenteditable", "true");
  await expect
    .poll(async () =>
      b
        .locator('[data-document-editor] .cm-content[contenteditable="true"]')
        .count(),
    )
    .toBe(0);
  await expect
    .poll(async () => b.locator("[data-document-preview]").count())
    .toBe(0);
  await append(a, "\nPRIVATE_AFTER_REMOVAL\n");
  await expect.poll(() => readDoc()).toContain("PRIVATE_AFTER_REMOVAL");
  assert(
    !(await b.locator("body").innerText()).includes("PRIVATE_AFTER_REMOVAL"),
  );
  const deniedFile = await peer.request.get(base + imageUrl, {
    headers: { "cache-control": "no-cache" },
  });
  assert.equal(deniedFile.status(), 403);
  phases.push(phase);
  phase = "scope disposal, account replacement and mobile controls";
  await ownershipStep(
    "owner editor readiness, real Home readiness and prior editor disposal",
    async () => {
      await expect(documentEditor(a)).toBeVisible();
      await expect(documentEditor(a)).toHaveAttribute(
        "contenteditable",
        "true",
      );
      const staleEditor = await documentEditor(a).elementHandle();
      assert(staleEditor);
      await a.goto(`${app}/`, { waitUntil: "domcontentloaded" });
      await expect(a.locator('[data-view="home"]')).toBeVisible();
      await expect(a.locator(".book")).toHaveCount(0);
      assert(
        !(await staleEditor
          .evaluate((node) => node.isConnected)
          .catch(() => false)),
      );
      await expect(a.locator(".cm-editor")).toHaveCount(0);
    },
  );
  await ownershipStep(
    "foreign DEV identity, positive access UI and fresh matching AccessContext",
    async () => {
      const foreign = `doc-foreign-${suffix}@example.test`;
      await identity(owner, foreign);
      // Full navigation tests a real account boundary, not fabricated internal callbacks.
      await a.goto(`${app}/b/${room}`, {
        waitUntil: "domcontentloaded",
      });
      await expect(a.locator('[data-view="auth"]')).toBeVisible();
      await expect(
        a.getByRole("button", { name: "Ask to join", exact: true }),
      ).toBeVisible();
      const proof = await owner.request.get(`${base}/auth/room/${room}`);
      assert(proof.ok());
      const access = AccessContext.parse(await proof.json());
      assert.equal(access.email, foreign);
      assert.equal(access.state, "ask");
      await expect(
        a.getByText(
          `You're signed in as ${foreign}. People in the room see your request and let you in.`,
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        a.locator(
          "[data-document-preview], [data-document-editor], .cm-editor",
        ),
      ).toHaveCount(0);
      assert(
        !(await a.locator("body").innerText()).includes(
          "PRIVATE_AFTER_REMOVAL",
        ),
      );
    },
  );
  await ownershipStep(
    "restore owner identity before direct phone navigation",
    async () => {
      await identity(owner, ownerEmail);
    },
  );
  await ownershipStep(
    "direct 390px owner room app readiness without desktop restoration detour",
    async () => {
      await a.setViewportSize({ width: 390, height: 844 });
      await a.goto(`${app}/b/${room}`, {
        waitUntil: "domcontentloaded",
      });
      await expect(a.locator(".book:not(.skel)")).toBeAttached();
      await expect(a.locator("[data-composer]")).toBeVisible();
      await expect(a.locator("#documentPeek")).toBeVisible();
    },
  );
  await ownershipStep(
    "open actual phone Doc sheet and prove visible document",
    async () => {
      await openRoomPane(a, "doc");
      await expect(a.locator(".book")).toHaveAttribute("data-sheet", "doc");
      await expect(a.locator("[data-document]")).toBeVisible();
      await a.screenshot({ path: `${output}/owner-phone-document.png` });
    },
  );
  await ownershipStep(
    "phone Doc toolbar keyboard activation retains focus",
    async () => {
      const tab = a.locator('#documentPeek button[data-document-pane="doc"]');
      await expect(tab).toBeVisible();
      await tab.focus();
      await a.keyboard.press("ArrowRight");
      await expect(a.locator(".book")).toHaveAttribute("data-pane", "files");
      assert.equal(
        await a.evaluate(() =>
          document.activeElement?.getAttribute("data-document-pane"),
        ),
        "files",
      );
      await expect(a.locator(".book")).toHaveAttribute("data-sheet", "doc");
    },
  );
  phases.push(phase);
  results.transport = { owner: aWire.stats, peer: bWire.stats };
  results.additionalGaps = [
    "Account replacement is navigation-bound; same-document queued private callback protection needs its separate source/DOM evidence",
    "No hardware touch drag/Back, IME or multi-process browser crash acceptance",
  ];
  assert.deepEqual(
    pageErrors,
    [],
    "Browser errors invalidate the document cohort",
  );
  results.status = "passed";
} catch {
  // Never serialize provider errors, URLs, DOM, cookies, codes, tokens or handles.
  results.status = "failed";
  results.failedPhase = phase;
  results.failedSubstep = substep;
  results.failure =
    "An assertion or live operation failed; inspect the named phase interactively against disposable local persistence.";
  for (const [index, context] of contexts.entries()) {
    const page = context
      .pages()
      .find((page) => new URL(page.url()).pathname.startsWith("/b/"));
    if (page)
      await page
        .screenshot({ path: `${output}/failure-room-${index}.png` })
        .catch(() => {});
  }
  process.exitCode = 1;
} finally {
  await browser.close();
  process.removeListener("SIGINT", stopped);
  process.removeListener("SIGTERM", stopped);
  await writeFile(
    output + "/results.json",
    JSON.stringify(results, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({ status: results.status, phase, phases, output }),
  );
}
