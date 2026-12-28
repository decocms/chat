// Integrated Application/RoomScope against a real disposable loopback
// Worker. Fixtures enter through public HTTP/MCP, never SQL or fabricated WS.
import { receivedFrame, sentFrame } from "./room-frames";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  chromium,
  expect as baseExpect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import * as z from "zod/mini";
import {
  AttachmentSchema,
  CreateRoomResult,
  MeResult,
  OkResult,
  PostMessageResult,
} from "../shared/schemas";
import { parseRoomEvent, record, toRoomEvent } from "../shared/validation";
import { createRoomStore } from "../web/app/roomStore";
import { parsePersonEvent } from "../shared/person";
import { batchEvents } from "../shared/replica/sync";
import { createRoomApi } from "../web/app/transport";
import type { FetchLike } from "../web/app/transport";
import type { DocumentPane } from "../web/features/documents/types";
import {
  browserFixtures,
  openRoomPane,
  localBrowserError,
} from "./browser-fixtures";
import { testAgent } from "./test-mcp";
import type {
  ApplicationProfile,
  ApplicationAuditFixture,
} from "./application-browser-types";

type SocketCloseObservation = {
  path: string;
  invokedMs: number;
  readyBefore: number;
  readyAfter?: number;
  codePassed: number | null;
  closedMs?: number;
  lifetimeAfterInvocationMs?: number;
  closedCode?: number;
  wasClean?: boolean;
  threw?: string;
};
declare global {
  interface Window {
    __socketCloseObservations?: SocketCloseObservation[];
  }
}
import { auditDirectMcp } from "./direct-mcp-browser";
import { auditInlineAppOpen } from "./inline-app-open-browser";
import { settleAnimations } from "./studio-browser";
import { auditDocumentAnswers } from "./doc-answer-browser";
import { auditApplicationProfiles } from "./application-profiles";
import {
  auditDictation,
  dictationBrowserArgs,
  writeDictationTone,
} from "./dictation-browser";
import { auditAppNavigation } from "./app-navigation-probe";
import {
  auditApplicationLifecycle,
  type ApplicationSockets,
} from "./application-lifecycle";

const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Disposable loopback Worker only",
);
const output =
  process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-application-browser";
await mkdir(output, { recursive: true });
const expect = baseExpect.configure({ timeout: 60_000 }),
  token = randomBytes(6).toString("hex");
const ownerEmail = `root-owner-${token}@example.test`,
  peerEmail = `root-peer-${token}@example.test`;
const phases: {
  name: string;
  status: "running" | "passed" | "failed";
  ms: number;
}[] = [];
const errors: ReturnType<typeof localBrowserError>[] = [];
const report: Record<string, unknown> = {
  status: "running",
  suppliedRevision: process.env.TEST_APP_REVISION ?? null,
  phases,
  pageErrors: errors,
  scope:
    "Actual Application/RoomScope with real Worker/D1/Book/R2/DocRoom, public HTTP/MCP fixture setup and real browser events",
  gaps: [
    "DEV example.test identities do not verify email/login provider issuance",
    "No hosted provider, external MCP app, production deployment or crash durability acceptance",
    "Chromium viewport/keyboard is not Safari/iOS/hardware touch/IME/AT acceptance",
    "Fixture rooms, messages and real local OAuth grant remain in disposable Worker persistence",
    "This functional gate is not a timing/performance benchmark",
    "No canonical/API/WebSocket responses are mocked; Google CSS/local-runner discovery isolation is explicitly listed",
  ],
};
let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null,
  closing: Promise<void> | null = null,
  interrupted = false;
const contexts = new Set<BrowserContext>();
async function closeBrowser() {
  if (browser) {
    const owned = browser;
    browser = null;
    closing = owned.close();
  }
  await closing;
}
async function closeInvocationEvidence() {
  return Promise.all(
    [...contexts]
      .flatMap((context) => context.pages())
      .map(async (page) => {
        try {
          return await page.evaluate(
            () => window.__socketCloseObservations ?? [],
          );
        } catch {
          return [];
        }
      }),
  );
}
function sourceLocations(error: unknown): string[] {
  return error instanceof Error
    ? [
        ...new Set(
          [
            ...(error.stack ?? "").matchAll(
              /\bat [^\n]*?\b(scripts\/application-(?:browser|lifecycle|profiles)\.ts:\d+:\d+)\)?(?:\n|$)/g,
            ),
          ].map((match) => match[1]!),
        ),
      ]
    : [];
}
const signal = () => {
  interrupted = true;
  process.exitCode = 130;
  void closeBrowser().catch(() => {});
};
process.on("SIGINT", signal);
process.on("SIGTERM", signal);
async function step(name: string, run: () => Promise<void>) {
  const item: (typeof phases)[number] = { name, status: "running", ms: 0 };
  phases.push(item);
  console.info(`[application] ${name}`);
  const started = Date.now();
  try {
    if (interrupted) throw Error("Interrupted");
    await run();
    item.status = "passed";
  } catch (error) {
    item.status = "failed";
    throw error;
  } finally {
    item.ms = Date.now() - started;
  }
}
async function phoneThemes(page: Page, name: string, surface: Locator) {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    await settleAnimations(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(surface).toBeVisible();
    await page.screenshot({ path: `${output}/${name}-${theme}-390.png` });
  }
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "light";
  });
}
async function identity(
  email: string,
  profile: ApplicationProfile = {
    lang: "en",
    theme: "light",
    width: 1440,
  },
) {
  assert(email.endsWith("@example.test") && browser);
  const context = await browser.newContext({
    locale: profile.lang === "en" ? "en-US" : "pt-BR",
    viewport: { width: profile.width, height: 1000 },
    reducedMotion: "reduce",
  });
  contexts.add(context);
  context.on("close", () => contexts.delete(context));
  context.setDefaultTimeout(60_000);
  context.setDefaultNavigationTimeout(90_000);
  await browserFixtures(context, base);
  await context.addInitScript((origin) => {
    const began = Date.now(),
      original = WebSocket.prototype.close;
    const observations: SocketCloseObservation[] = [];
    window.__socketCloseObservations = observations;
    WebSocket.prototype.close = function (
      this: WebSocket,
      ...args: Parameters<WebSocket["close"]>
    ) {
      const url = new URL(this.url);
      const local = url.host === new URL(origin).host;
      const path = url.pathname;
      if (
        !local ||
        !/^\/(?:ws\/[a-f0-9]{6,40}|yjs\/[a-f0-9]{6,40}(?:~[\w-]+)?|ws-me|realtime)$/.test(
          path,
        )
      )
        return original.apply(this, args);
      const observation: SocketCloseObservation = {
        path,
        invokedMs: Date.now() - began,
        readyBefore: this.readyState,
        codePassed: args[0] ?? null,
      };
      if (observations.length === 128) observations.shift();
      observations.push(observation);
      this.addEventListener(
        "close",
        (event) => {
          observation.closedMs = Date.now() - began;
          observation.lifetimeAfterInvocationMs =
            observation.closedMs - observation.invokedMs;
          observation.closedCode = event.code;
          observation.wasClean = event.wasClean;
        },
        { once: true },
      );
      try {
        return original.apply(this, args);
      } catch (error) {
        observation.threw =
          error instanceof Error ? error.name : "UnknownError";
        throw error;
      } finally {
        observation.readyAfter = this.readyState;
      }
    };
  }, base);
  await context.addCookies([
    { name: "dev_as", value: email, url: base },
    { name: "vb_lang", value: profile.lang, url: base },
  ]);
  await context.addInitScript((theme) => {
    // Context init scripts also run in opaque App frames. Theme is an
    // application-document fixture, not a write into untrusted child realms.
    if (window !== window.top) return;
    localStorage.setItem("vb.theme", theme);
  }, profile.theme);
  const response = await context.request.get(`${base}/api/me`);
  assert(response.ok(), "Local DEV identity must be enabled");
  const me = MeResult.parse(await response.json());
  assert.equal(
    me.email,
    email,
    "Worker must resolve distinct real test identities",
  );
  return { context, me };
}
function observe(page: Page, roomId: string) {
  const store = createRoomStore(),
    sent: Record<string, number> = {},
    received: Record<string, number> = {};
  page.on("pageerror", (error) => errors.push(localBrowserError(error, base)));
  // A light socket sends `hello`, and the app reads the room's `state` over HTTP (GET /api/books/:id/room): the
  // store takes that state too, as the app does.
  page.on("response", async (response) => {
    if (new URL(response.url()).pathname !== `/api/books/${roomId}/room`)
      return;
    if (!response.ok()) return;
    try {
      const event = toRoomEvent(await response.json());
      received[event.t] = (received[event.t] ?? 0) + 1;
      store.apply(event, roomId);
    } catch {
      errors.push({ name: "InvalidRealBookSnapshot", locations: [] });
    }
  });
  // The realtime data flow (docs/content-rpc.md, on for everyone since #764): the open room has no /ws/:id socket.
  // Its state comes from room.get, its messages from messages.getMany, the answers to its commands from room.command
  // (all POST /api/rpc), and its live events over /realtime. The store takes those too, as the app does.
  page.on("response", async (response) => {
    const request = response.request();
    if (
      request.method() !== "POST" ||
      new URL(response.url()).pathname !== "/api/rpc" ||
      response.status() !== 200
    )
      return;
    try {
      const sentBody: unknown = request.postDataJSON(),
        answerBody: unknown = await response.json();
      const calls = Array.isArray(sentBody) ? sentBody : [sentBody],
        answers = Array.isArray(answerBody) ? answerBody : [answerBody];
      for (const call of calls) {
        if (!record(call) || !record(call.params)) continue;
        if (call.params.room !== roomId) continue;
        const answer = answers.find(
          (item) =>
            record(item) && call.id !== undefined && item.id === call.id,
        );
        if (call.method === "room.command" && record(call.params.command)) {
          const t = call.params.command.t;
          if (typeof t === "string") sent[t] = (sent[t] ?? 0) + 1;
        }
        if (!record(answer) || !("result" in answer)) continue;
        const result = answer.result;
        const events =
          call.method === "room.get"
            ? [toRoomEvent(result)]
            : call.method === "messages.getMany" && record(result)
              ? batchEvents({
                  messages: Array.isArray(result.items) ? result.items : [],
                  acks: Array.isArray(result.acks) ? result.acks : [],
                  missing: [],
                }).map(toRoomEvent)
              : call.method === "room.command" &&
                  record(result) &&
                  Array.isArray(result.events)
                ? result.events.map(toRoomEvent)
                : [];
        for (const event of events) {
          received[event.t] = (received[event.t] ?? 0) + 1;
          store.apply(event, roomId);
        }
      }
    } catch {
      errors.push({ name: "InvalidRealContentRpc", locations: [] });
    }
  });
  const active = new Map<object, keyof ApplicationSockets>();
  const activeCounts: ApplicationSockets = { book: 0, personal: 0, yjs: 0 };
  const observedAt = Date.now();
  const socketEvents: {
    kind: keyof ApplicationSockets;
    path: string;
    createdMs: number;
    closedMs?: number;
    lifetimeMs?: number;
  }[] = [];
  page.on("websocket", (socket) => {
    const path = new URL(socket.url()).pathname;
    const kind =
      path === "/realtime" || path === "/ws-me"
        ? "personal"
        : path.startsWith("/ws/")
          ? "book"
          : path.startsWith("/yjs/")
            ? "yjs"
            : null;
    if (kind) {
      active.set(socket, kind);
      activeCounts[kind]++;
      // Only these known local route shapes are retained; never URL queries,
      // cookies, access codes, frames, userinfo or arbitrary remote paths.
      const safePath =
        /^\/(?:ws\/[a-f0-9]{6,40}|yjs\/[a-f0-9]{6,40}(?:~[\w-]+)?|ws-me|realtime)$/.test(
          path,
        )
          ? path
          : "/" + kind;
      const event: (typeof socketEvents)[number] = {
        kind,
        path: safePath,
        createdMs: Date.now() - observedAt,
      };
      if (socketEvents.length === 128) socketEvents.shift();
      socketEvents.push(event);
      socket.on("close", () => {
        if (!active.delete(socket)) return;
        activeCounts[kind]--;
        event.closedMs = Date.now() - observedAt;
        event.lifetimeMs = event.closedMs - event.createdMs;
      });
    }
    if (path === "/realtime") {
      socket.on("framereceived", ({ payload }) => {
        const notice = parsePersonEvent(payload.toString());
        if (notice?.t !== "live" || notice.book !== roomId) return;
        try {
          const event = toRoomEvent(notice.event);
          received[event.t] = (received[event.t] ?? 0) + 1;
          store.apply(event, roomId);
        } catch {
          errors.push({ name: "InvalidRealLiveEvent", locations: [] });
        }
      });
      return;
    }
    if (path !== `/ws/${roomId}`) return;
    socket.on("framesent", ({ payload }) => {
      const value = sentFrame(payload.toString());
      if (value) sent[value.t] = (sent[value.t] ?? 0) + 1;
    });
    socket.on("framereceived", ({ payload }) => {
      // Responses to the app's requests are not events.
      if (receivedFrame(payload.toString())?.kind === "response") return;
      try {
        const event = parseRoomEvent(payload.toString());
        received[event.t] = (received[event.t] ?? 0) + 1;
        store.apply(event, roomId);
      } catch {
        errors.push({ name: "InvalidRealBookFrame", locations: [] });
      }
    });
  });
  return {
    store,
    sent,
    received,
    activeCounts,
    socketEvents,
    activeSockets(): ApplicationSockets {
      const counts = { book: 0, personal: 0, yjs: 0 };
      for (const kind of active.values()) counts[kind]++;
      return counts;
    },
  };
}
function roomApi(context: BrowserContext, id: string) {
  const fetcher: FetchLike = async (input, init) => {
    const request =
      input instanceof Request
        ? new Request(input, init)
        : new Request(new URL(String(input), base), init);
    const response = await context.request.fetch(request.url, {
      method: request.method,
      headers: { ...Object.fromEntries(request.headers), origin: base },
      data: ["GET", "HEAD"].includes(request.method)
        ? undefined
        : Buffer.from(await request.arrayBuffer()),
    });
    return new Response(new Uint8Array(await response.body()), {
      status: response.status(),
      headers: response.headers(),
    });
  };
  return createRoomApi(id, fetcher);
}
async function post(
  context: BrowserContext,
  id: string,
  text: string,
  thread = "main",
) {
  const response = await context.request.post(`${base}/api/books/${id}/post`, {
    headers: { origin: base },
    data: { text, thread },
  });
  assert(response.ok(), `Real message POST status ${response.status()}`);
  const result = PostMessageResult.parse(await response.json());
  assert(result.ok, "Actual message refused");
  return result.id;
}
/** A thread's row in the room sidebar's inbox (InboxList, GA in #863; the old EpicTree's [data-epic-thread] is gone).
 *  "Pra você" may hide a thread that does not wait on you: then "Todas" shows every thread. Phones have no room
 *  sidebar (msg 3135): the app goes to the thread as a link in the room does (a history entry, no reload). */
export async function openSidebarThread(page: Page, thread: string) {
  if ((page.viewportSize()?.width ?? 1440) <= 900) {
    await page.evaluate((thread) => {
      const url = new URL(location.href);
      url.searchParams.set("t", thread);
      url.hash = "";
      history.pushState(null, "", url);
      dispatchEvent(new PopStateEvent("popstate", { state: null }));
    }, thread);
    return;
  }
  const row = page.locator(`[data-inbox-row="${thread}"]`).first();
  if (!(await row.isVisible()))
    await page
      .locator("[data-sidebar-inbox]")
      .getByRole("tab", { name: /^(All|Todas)$/ })
      .click();
  await row.click();
}
export async function openIntegratedSidebar(page: Page) {
  const layout = page.locator("[data-room-layout]");
  await expect(layout).toBeVisible();
  if ((page.viewportSize()?.width ?? 1440) <= 900) {
    // A room opened by itself lands on its threads list. Its pinned Chat row opens the main chat in place.
    const list = page.locator("[data-room-threads-panel]");
    if (await list.isVisible()) {
      await list.locator("[data-room-main-row]").click();
      await expect(list).toHaveCount(0);
    }
    await expect(page.locator("[data-phone-thread-bar]")).toHaveCount(0);
    await expect(page.locator("[data-room-sidebar]")).toHaveCount(0);
  } else {
    // The threads bar closed (◧, B): ◧ pins it open again.
    const expand = page.locator("[data-threads-toggle][data-closed]");
    if (await expand.isVisible()) await expand.click();
  }
}
export async function openIntegratedPane(
  page: Page,
  pane: Exclude<DocumentPane, "view">,
) {
  await openRoomPane(page, pane);
}
async function expectThread(page: Page, roomId: string, thread = "main") {
  await expect
    .poll(() => {
      const url = new URL(page.url());
      return {
        path: url.pathname,
        thread: url.searchParams.get("t") ?? "main",
      };
    })
    .toEqual({ path: "/b/" + roomId, thread });
}
async function documentEdit(page: Page) {
  await openIntegratedPane(page, "doc");
  const editor = page.locator("[data-document-editor] .cm-content");
  if (!(await editor.isVisible()))
    await page
      .locator("[data-document-bar]")
      .getByRole("button", { name: /^(Edit|Editar)$/ })
      .click();
  await expect(editor).toBeVisible();
  await expect(page.locator("[data-document]")).toContainText(
    "Live connection synchronized. Server persistence is asynchronous.",
  );
  return editor;
}
async function anchor(page: Page) {
  return page.locator("[data-room-chat]").evaluate((node) => {
    const bounds = node.getBoundingClientRect(),
      candidates = [...node.querySelectorAll<HTMLElement>('[id^="m"]')].filter(
        (row) =>
          /^m\d+$/.test(row.id) &&
          row.getBoundingClientRect().top >= bounds.top + 8 &&
          row.getBoundingClientRect().bottom < bounds.bottom - 8,
      );
    const first = candidates[0];
    if (!first) throw Error("No fully visible actual message anchor");
    return {
      id: first.id,
      y: first.getBoundingClientRect().top - bounds.top,
      top: node.scrollTop,
      height: node.scrollHeight,
      client: node.clientHeight,
    };
  });
}

let dictationMediaDirectory: string | undefined;
try {
  dictationMediaDirectory = await mkdtemp(
    join(tmpdir(), "deco-chat-dictation-"),
  );
  const dictationTone = await writeDictationTone(dictationMediaDirectory);
  browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-gpu",
      ...dictationBrowserArgs(dictationTone),
    ],
  });
  if (interrupted) throw Error("Interrupted startup");
  report.browserVersion = browser.version();
  const owner = await identity(ownerEmail),
    peer = await identity(peerEmail);
  report.meVersion = owner.me.v;
  const a = await owner.context.newPage(),
    b = await peer.context.newPage();
  let roomA = "",
    roomB = "",
    epic = "",
    roomTitle = "",
    fileId = "",
    codeMessageId = 0;
  const docSeed = `# Integrated document\n\nCanonical Unicode café 日本語 ${token}\n`,
    fileText = `Real R2 integrated viewer ${token}\n`;
  const agent = await testAgent(a, base);
  await step(
    "real HTTP/MCP Book/D1/R2 setup and variant/build identity",
    async () => {
      roomTitle = `Integrated room ${token}`;
      for (const title of [roomTitle, `Second room ${token}`]) {
        const response = await owner.context.request.post(`${base}/api/books`, {
          headers: { origin: base },
          data: { title },
        });
        assert(response.ok());
        const created = CreateRoomResult.parse(await response.json());
        if (!roomA) roomA = created.id;
        else roomB = created.id;
      }
      const invite = await owner.context.request.post(
        `${base}/api/books/${roomA}/members`,
        { headers: { origin: base }, data: { email: peerEmail } },
      );
      assert(invite.ok());
      OkResult.parse(await invite.json());
      // Invites wait for a yes: the peer joins.
      const joined = await peer.context.request.post(
        `${base}/api/books/${roomA}/invite`,
        { headers: { origin: base }, data: { yes: true } },
      );
      assert(joined.ok(), `Join status ${joined.status()}`);
      // Agents start off in a room (#658): the owner switches the fixture agent on.
      await agent.switchOn(roomA);
      // The rail draws only the rooms where your agent is on, starred, unread or open (#1592, railActivity.ts); the
      // rest fold into "Outras salas (N)". The second room needs its own tile on the rail for the navigation below.
      await agent.switchOn(roomB);
      epic = z.object({ epic_id: z.string() }).parse(
        await agent("start_thread", {
          room_id: roomA,
          title: `Integrated thread ${token}`,
          why: "Real RootScope browser verification",
          tasks: ["Canonical fixture task"],
          backlog: true,
        }),
      ).epic_id;
      await agent("update_doc", { room_id: roomA, markdown: docSeed });
      await agent("update_doc", {
        room_id: roomA,
        epic_id: epic,
        markdown: `# Real lifecycle epic document\n\n${token} café 日本語\n`,
      });
      for (let index = 0; index < 96; index++)
        await post(
          owner.context,
          roomA,
          `Real fixture ${token} row ${String(index).padStart(3, "0")} — neutral reproducible message text for reading-anchor coverage.`,
        );
      // Human posts intentionally render literally. Use a real agent post for
      // the existing Markdown path, never change product rendering for a test.
      // MCP agentPost returns ok/id; HTTP humanPost additionally returns thread.
      const codeMessage = z
        .object({ ok: z.literal(true), id: z.number() })
        .parse(
          await agent("post", {
            room_id: roomA,
            thread: "main",
            model: "browser-fixture",
            text: "```ts\nconst rootFixture = 'real Book message';\n```\nCanonical code block for the actual CommitMono role.",
          }),
        );
      assert(codeMessage.ok);
      codeMessageId = codeMessage.id;
      await post(owner.context, roomA, `Real epic message ${token}`, epic);
      const file = AttachmentSchema.parse(
        await roomApi(owner.context, roomA).uploadFile({
          name: `integrated-${token}.txt`,
          type: "text/plain",
          body: fileText,
        }),
      );
      fileId = file.id;
      // A plain room URL serves the built app.
      const selected = await owner.context.request.get(`${base}/b/${roomA}`),
        html = await selected.text();
      assert(selected.ok(), `Room page status ${selected.status()}`);
      const entry = html.match(
          /<script\b[^>]*\bsrc=["'](\/assets\/main-[^"']+\.js)["']/,
        )?.[1],
        css = html.match(/\bhref=["'](\/assets\/[^"']+\.css)["']/)?.[1];
      assert(entry && css);
      const entryResponse = await owner.context.request.get(
          new URL(entry, base).href,
        ),
        cssResponse = await owner.context.request.get(new URL(css, base).href);
      assert(entryResponse.ok() && cssResponse.ok());
      report.application = {
        roomA,
        roomB,
        epic,
        fileId,
        codeMessageId,
        svelteDefault: true,
        entrySha256: createHash("sha256")
          .update(await entryResponse.body())
          .digest("hex"),
        cssSha256: createHash("sha256")
          .update(await cssResponse.body())
          .digest("hex"),
        shellVersion:
          html.match(/name=["']vb-v["'][^>]*content=["']([^"']+)/)?.[1] ?? null,
      };
      await expect
        .poll(async () =>
          MeResult.parse(
            await (await owner.context.request.get(`${base}/api/me`)).json(),
          ).books.some((book) => book.id === roomA),
        )
        .toBe(true);
    },
  );
  const aWire = observe(a, roomA),
    bWire = observe(b, roomA);
  report.wire = {
    owner: {
      sent: aWire.sent,
      received: aWire.received,
      active: aWire.activeCounts,
      sockets: aWire.socketEvents,
    },
    peer: {
      sent: bWire.sent,
      received: bWire.received,
      active: bWire.activeCounts,
      sockets: bWire.socketEvents,
    },
  };
  await step(
    "Home → room/thread/Back with app-owned room and thread drafts",
    async () => {
      // A computer's `/` lands in the smart Inbox's room, in place of `/` in the history (#1352, Pamela 2026-12-17).
      const smartInbox = /\/b\/si[0-9a-f]{20}(?:[?#]|$)/;
      await a.goto(`${base}/`);
      await a.waitForURL(smartInbox);
      await expect(
        a.locator("[data-home-sidebar] [data-list-pills]"),
      ).toBeVisible();
      const freshVersion = MeResult.parse(
        await (await owner.context.request.get(`${base}/api/me`)).json(),
      ).v;
      assert.equal(
        await a.locator('meta[name="vb-v"]').getAttribute("content"),
        freshVersion,
        "Worker shell metadata must use the Me version domain",
      );
      await expect(a.locator('[data-view="update"]')).toHaveCount(0);
      await a
        .locator(`[data-view="room-navigation"] [data-room-id="${roomA}"] a`)
        .click();
      await expect(
        a.locator("[data-app-shell] [data-room-layout]"),
      ).toBeVisible();
      await expect.poll(() => aWire.store.get()?.me).toBe(ownerEmail);
      const composer = a.locator("[data-composer] #input");
      await composer.fill(`Root draft ${token}`);
      await openIntegratedSidebar(a);
      await openSidebarThread(a, epic);
      await expectThread(a, roomA, epic);
      await expect(composer).toHaveValue("");
      await composer.fill(`Thread draft ${token}`);
      await a.goBack();
      await expectThread(a, roomA);
      await expect(composer).toHaveValue(`Root draft ${token}`);
      // The rail's cube is your smart Inbox (everyone since 2026-12-15): "Inbox", or "Inbox · an agent is working"
      // while a room's agent is busy (#502). It opens your own room, made on the first open, beside its pills (Pra você, DMs, ...).
      await a
        .locator('[data-view="room-navigation"]')
        .getByRole("button", { name: /^Inbox(?: · an agent is working)?$/ })
        .click();
      await a.waitForURL(smartInbox);
      await expect(
        a.locator("[data-home-sidebar] [data-list-pills]"),
      ).toBeVisible();
      await a
        .locator(`[data-view="room-navigation"] [data-room-id="${roomB}"] a`)
        .click();
      await expect(composer).toBeVisible();
      await expect(composer).toHaveValue("");
      await composer.fill(`Second room draft ${token}`);
      await a.goBack();
      await a.waitForURL(smartInbox);
      await a.goBack();
      await expect(a.locator("[data-room-layout]")).toBeVisible();
      await expect(composer).toHaveValue(`Root draft ${token}`);
      await openIntegratedSidebar(a);
      await openSidebarThread(a, epic);
      await expectThread(a, roomA, epic);
      await expect(composer).toHaveValue(`Thread draft ${token}`);
      await a.goBack();
      await expectThread(a, roomA);
      await expect(composer).toHaveValue(`Root draft ${token}`);
      await b.goto(`${base}/b/${roomA}`);
      await expect.poll(() => bWire.store.get()?.me).toBe(peerEmail);
      await expect(b.locator("[data-composer] #input")).toBeVisible();
    },
  );
  await step(
    "actual compose → Worker ACK/canonical Book WS → second client",
    async () => {
      const text = `UI send ${token}`,
        composer = a.locator("[data-composer] #input");
      await composer.fill(text);
      await a.locator("[data-composer-send]").click();
      await expect
        .poll(
          () =>
            aWire.store.get()?.messages.find((message) => message.text === text)
              ?.id,
        )
        .toBeGreaterThan(0);
      const id = aWire.store
        .get()!
        .messages.find((message) => message.text === text)!.id;
      await expect(a.locator(`[data-room-chat] #m${id}`)).toContainText(text);
      await expect(b.locator(`[data-room-chat] #m${id}`)).toContainText(text);
      await expect(composer).toHaveValue("");
      report.sentMessage = id;
    },
  );
  await step(
    "unpinned reading anchor → full Board → real hidden peer WS update → restore",
    async () => {
      const reading: {
        checkpoint: string;
        before?: Awaited<ReturnType<typeof anchor>>;
        peerMessage?: number;
        windowBefore?: string[];
        windowAfterRestore?: string[];
        snapshots: unknown[];
      } = { checkpoint: "fonts-ready", snapshots: [] };
      report.reading = reading;
      const capture = async () => {
        const geometry = await a.evaluate((prior) => {
          const node = document.querySelector<HTMLElement>("[data-room-chat]"),
            layout = document.querySelector("[data-room-layout]");
          if (!node) return { missingScroller: true };
          const rect = node.getBoundingClientRect(),
            rows = [...node.querySelectorAll<HTMLElement>('[id^="m"]')].filter(
              (row) => /^m\d+$/.test(row.id),
            );
          const row = prior
            ? node.querySelector<HTMLElement>("#" + prior.id)
            : null;
          return {
            top: node.scrollTop,
            height: node.scrollHeight,
            client: node.clientHeight,
            rect: {
              x: rect.x,
              y: rect.y,
              width: rect.width,
              height: rect.height,
            },
            visible: node.getClientRects().length > 0,
            pane: layout?.getAttribute("data-pane"),
            sheet: layout?.getAttribute("data-sheet"),
            mountedRows: rows.length,
            rowIds: rows.map((row) => row.id),
            firstId: rows[0]?.id,
            lastId: rows.at(-1)?.id,
            anchor: row
              ? { id: row.id, y: row.getBoundingClientRect().top - rect.top }
              : null,
          };
        }, reading.before ?? null);
        reading.snapshots.push({ checkpoint: reading.checkpoint, geometry });
      };
      const checkpoint = async (name: string) => {
        reading.checkpoint = name;
        console.info("[application:reading] " + name);
        await capture();
      };
      try {
        await a.evaluate(() => document.fonts.ready);
        const scroller = a.locator("[data-room-chat]");
        await checkpoint("wheel-unpin");
        await scroller.hover();
        await a.mouse.wheel(0, -800);
        await expect
          .poll(() =>
            scroller.evaluate(
              (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
            ),
          )
          .toBeGreaterThan(200);
        const before = await anchor(a);
        const windowIds = () =>
          scroller.evaluate((node) =>
            [...node.querySelectorAll<HTMLElement>('[id^="m"]')]
              .filter((row) => /^m\d+$/.test(row.id))
              .map((row) => row.id),
          );
        const windowBefore = await windowIds();
        reading.windowBefore = windowBefore;
        assert(
          windowBefore.length > 0 && windowBefore.length <= 60,
          "Reading fixture must use the bounded initial message window",
        );
        reading.before = before;
        assert(before.top > 150);
        await checkpoint("peer-post-while-unpinned");
        const id = await post(
          peer.context,
          roomA,
          `Peer hidden update ${token}`,
        );
        reading.peerMessage = id;
        await checkpoint("actual-canonical-peer-message");
        await expect
          .poll(() =>
            aWire.store.get()?.messages.some((message) => message.id === id),
          )
          .toBe(true);
        await checkpoint("unpinned-canonical-update-keeps-reading-window");
        // Give the actual application its DOM flush before checking that the
        // new canonical tail remains deferred while this reader is unpinned.
        await a.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            ),
        );
        assert.deepEqual(
          await windowIds(),
          windowBefore,
          "Canonical append must not roll the unpinned DOM window",
        );
        await expect(a.locator(`[data-room-chat] #m${id}`)).toHaveCount(0);
        await checkpoint("restore-visible-anchor-y");
        await expect
          .poll(() =>
            scroller.evaluate((node, prior) => {
              const row = node.querySelector<HTMLElement>(`#${prior.id}`);
              return row
                ? Math.abs(
                    row.getBoundingClientRect().top -
                      node.getBoundingClientRect().top -
                      prior.y,
                  )
                : Infinity;
            }, before),
          )
          .toBeLessThan(2);
        await checkpoint("restore-scroll-top");
        await expect
          .poll(() =>
            scroller.evaluate(
              (node, prior) => Math.abs(node.scrollTop - prior),
              before.top,
            ),
          )
          .toBeLessThan(2);
        const after = await scroller.evaluate((node, id) => {
          const row = node.querySelector<HTMLElement>(`#${id}`);
          if (!row) throw Error("Reading anchor left mounted window");
          return {
            top: node.scrollTop,
            y:
              row.getBoundingClientRect().top -
              node.getBoundingClientRect().top,
          };
        }, before.id);
        assert(
          Math.abs(after.top - before.top) < 2,
          "Reading scrollTop must survive Board hide",
        );
        assert(
          Math.abs(after.y - before.y) < 2,
          "Visible message anchor must survive the real hidden update",
        );
        const windowAfterRestore = await windowIds();
        reading.windowAfterRestore = windowAfterRestore;
        assert.deepEqual(
          windowAfterRestore,
          windowBefore,
          "Restoring chat must retain every mounted reading row",
        );
        await expect(a.locator(`[data-room-chat] #m${id}`)).toHaveCount(0);
        Object.assign(reading, { before, after, peerMessage: id });
        await checkpoint("real-wheel-repin-shows-deferred-canonical-tail");
        await scroller.hover();
        await a.mouse.wheel(0, 40_000);
        await expect(a.locator(`[data-room-chat] #m${id}`)).toBeVisible();
        await expect
          .poll(() =>
            scroller.evaluate(
              (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
            ),
          )
          .toBeLessThan(2);
        const repinnedWindow = await windowIds();
        assert(
          repinnedWindow.length <= 60,
          "Repin retains a bounded message window",
        );
        assert.equal(
          repinnedWindow.at(-1),
          "m" + id,
          "Real repin must reveal the actual canonical peer tail",
        );
        Object.assign(reading, { repinnedWindow });
        await checkpoint("real-wheel-unpin-before-own-ui-send");
        await scroller.hover();
        await a.mouse.wheel(0, -800);
        await expect
          .poll(() =>
            scroller.evaluate(
              (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
            ),
          )
          .toBeGreaterThan(200);
        assert(
          (await scroller.evaluate((node) => node.scrollTop)) > 150,
          "Own-send reading fixture must not trigger older-history loading",
        );
        const ownSendBefore = await anchor(a),
          ownText = "Own send while unpinned " + token;
        Object.assign(reading, { ownSendBefore });
        await checkpoint("own-ui-send-while-unpinned");
        const composer = a.locator("[data-composer] #input");
        await composer.fill(ownText);
        await a.locator("[data-composer-send]").click();
        await expect
          .poll(
            () =>
              aWire.store
                .get()
                ?.messages.find((message) => message.text === ownText)?.id,
          )
          .toBeGreaterThan(0);
        const ownId = aWire.store
          .get()
          ?.messages.find((message) => message.text === ownText)?.id;
        assert(ownId, "Real own-send canonical message must be observed");
        Object.assign(reading, { ownMessage: ownId });
        await checkpoint("own-canonical-message-forces-latest-bottom");
        await expect(a.locator("[data-room-chat] #m" + ownId)).toBeVisible();
        await expect(b.locator("[data-room-chat] #m" + ownId)).toContainText(
          ownText,
        );
        await expect(composer).toHaveValue("");
        await expect
          .poll(() =>
            scroller.evaluate(
              (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
            ),
          )
          .toBeLessThan(2);
        const ownSendWindow = await windowIds();
        assert(
          ownSendWindow.length <= 60,
          "Own send must retain a bounded latest window",
        );
        assert.equal(
          ownSendWindow.at(-1),
          "m" + ownId,
          "Own send must reveal its actual canonical latest message",
        );
        Object.assign(reading, { ownSendWindow });
        await checkpoint("passed");
      } finally {
        try {
          await capture();
        } catch (error) {
          reading.snapshots.push({
            checkpoint: reading.checkpoint,
            diagnosticError:
              error instanceof Error ? error.name : "UnknownError",
          });
        }
      }
    },
  );
  await step("real R2 Viewer and actual browser Back/Forward", async () => {
    await openIntegratedPane(a, "files");
    const file = a.locator(`[data-view="files"] [data-file-id="${fileId}"]`);
    await expect(file).toBeVisible();
    await file.getByRole("button").first().click();
    await expect(
      a.locator(`[data-file-viewer][data-file-id="${fileId}"]`),
    ).toContainText(fileText.trim());
    await a.goBack();
    await expect(a.locator("[data-file-viewer]")).toHaveCount(0);
    await a.goForward();
    await expect(
      a.locator(`[data-file-viewer][data-file-id="${fileId}"]`),
    ).toBeVisible();
    await a.getByRole("button", { name: "Close file", exact: true }).click();
    await expect(a.locator("[data-file-viewer]")).toHaveCount(0);
  });
  await step("two live Documents through actual Yjs/DocRoom", async () => {
    const documentEvidence: { checkpoint: string; completed: string[] } = {
      checkpoint: "create-peer",
      completed: [],
    };
    report.document = documentEvidence;
    const documentCheckpoint = (name: string) => {
      documentEvidence.completed.push(documentEvidence.checkpoint);
      documentEvidence.checkpoint = name;
      console.info("[application:document] " + name);
    };
    const other = await peer.context.newPage();
    other.on("pageerror", (error) =>
      errors.push(localBrowserError(error, base)),
    );
    await other.goto(`${base}/b/${roomA}`);
    documentCheckpoint("peer-live-editor-synchronized");
    const peerEditor = await documentEdit(other);
    documentCheckpoint("live-editor-synchronized");
    const editor = await documentEdit(a);
    documentCheckpoint("canonical-document-seed");
    await expect(editor).toContainText(docSeed.split("\n")[2]!);
    await expect(peerEditor).toContainText(docSeed.split("\n")[2]!);
    documentCheckpoint("insert-unicode");
    await editor.click();
    await a.keyboard.press("ControlOrMeta+End");
    await a.keyboard.insertText(`\nIntegrated edit ${token}`);
    documentCheckpoint("edit-arrives-at-peer");
    await expect(peerEditor).toContainText(`Integrated edit ${token}`);
    documentCheckpoint("peer-insert-unicode");
    await peerEditor.click();
    await other.keyboard.press("ControlOrMeta+End");
    await other.keyboard.insertText(`\nPeer integrated edit ${token} café`);
    documentCheckpoint("peer-edit-arrives-at-owner");
    await expect(editor).toContainText(`Peer integrated edit ${token} café`);
    documentCheckpoint("real-mcp-read-confirms-mirror");
    await expect
      .poll(
        async () =>
          z.object({ doc: z.string() }).parse(
            await agent("read_room", {
              room_id: roomA,
              epic_id: "main",
              all: true,
            }),
          ).doc,
      )
      .toContain(`Peer integrated edit ${token} café`);
    documentCheckpoint("close-peer");
    await other.close();
    documentCheckpoint("passed");
  });
  await step("mobile home and full-screen conversation launcher", async () => {
    const phone = await a.context().newPage();
    try {
      await phone.setViewportSize({ width: 390, height: 844 });
      await phone.goto(`${base}/`);
      const tabs = phone.locator("[data-phone-tabs]");
      await expect
        .poll(() =>
          tabs
            .locator("[data-phone-tab]")
            .evaluateAll((items) =>
              items.map((item) => item.getAttribute("data-phone-tab")),
            ),
        )
        .toEqual(["inbox", "rooms", "profile"]);
      await tabs.locator('[data-phone-tab="rooms"]').click();
      const home = phone.locator("[data-home-layout=chats]");
      await expect(home.getByRole("heading", { level: 1 })).toBeVisible();
      await phoneThemes(phone, "mobile-conversations", home);
      const dms = home.locator('[data-list-pill="dms"]');
      await dms.click();
      await expect(dms).toHaveAttribute("aria-selected", "true");
      await home.locator("[data-home-new]").click();
      const launcher = phone.locator("[data-new-message-sheet]");
      await expect(launcher).toBeVisible();
      await expect(launcher.locator("[data-new-thread-row]")).toBeVisible();
      await expect(launcher.locator("[data-new-room]")).toBeVisible();
      await expect(launcher.locator("[data-new-broadcast]")).toBeVisible();
      await phoneThemes(phone, "mobile-new-conversation", launcher);
      const saved = launcher.locator(`[data-saved-conversation="${roomA}"]`);
      if (!(await saved.isVisible())) {
        await launcher.getByRole("textbox").first().fill(roomTitle);
      }
      await saved.click();
      await expect(phone).toHaveURL(new RegExp(`/b/${roomA}.*threads=1`));
      const roomThreads = phone.locator("[data-room-threads-panel]");
      await expect(roomThreads).toBeVisible();
      const roomNewThread = phone.locator(
        "[data-room-bar] [data-room-new-thread-open]",
      );
      await expect(roomNewThread).toBeVisible();
      await expect(roomNewThread).toHaveCSS("width", "44px");
      await expect(roomNewThread).toHaveCSS("height", "44px");
      await phoneThemes(phone, "mobile-room-threads", roomThreads);
      await phone.goBack();
      await expect(tabs.locator('[data-phone-tab="rooms"]')).toHaveAttribute(
        "aria-current",
        "page",
      );
    } finally {
      await phone.close();
    }
  });
  await step(
    "mobile real sidebar thread entry and Viewer/sheet navigation baseline",
    async () => {
      await a.setViewportSize({ width: 390, height: 900 });
      await openIntegratedSidebar(a);
      await openSidebarThread(a, epic);
      await expectThread(a, roomA, epic);
      await expect(a.locator("[data-composer] #input")).toHaveValue(
        `Thread draft ${token}`,
      );
      const docButton = a.locator(
        '[data-room-bar] [data-room-pane-button="doc"]',
      );
      await expect(docButton).toBeVisible();
      await expect(docButton).toHaveCSS("width", "44px");
      await expect(docButton).toHaveCSS("height", "44px");
      await expect(
        a.locator("[data-room-bar] [data-phone-back]"),
      ).toHaveAccessibleName(/^(Back|Voltar)($| · )/);
      await expect(a.locator("[data-phone-thread-bar]")).toHaveCount(0);
      await phoneThemes(a, "mobile-thread", a.locator("[data-composer]"));
      const detailsTrigger = a.locator("[data-phone-thread-details]");
      await expect(detailsTrigger).toHaveAccessibleName(/Integrated thread/);
      await detailsTrigger.click();
      const details = a.locator("[data-phone-thread-details-sheet]");
      await expect(details).toBeVisible();
      await phoneThemes(a, "mobile-thread-details", details);
      await a.keyboard.press("Escape");
      await expect(a.locator("[data-phone-thread-details-sheet]")).toHaveCount(
        0,
      );
      await a.goBack();
      await expect(a.locator("[data-room-layout]")).toBeVisible();
      await expectThread(a, roomA);
      await openIntegratedPane(a, "files");
      await a
        .locator(`[data-view="files"] [data-file-id="${fileId}"]`)
        .getByRole("button")
        .first()
        .click();
      await expect(a.locator("[data-file-viewer]")).toBeVisible();
      await a.goBack();
      await expect(a.locator("[data-file-viewer]")).toHaveCount(0);
      await expect(a.locator("[data-room-layout]")).toHaveAttribute(
        "data-sheet",
        "doc",
      );
      await a.goBack();
      await expect
        .poll(() => a.locator("[data-room-layout]").getAttribute("data-sheet"))
        .toBeNull();
      await a.goForward();
      await expect(a.locator("[data-room-layout]")).toHaveAttribute(
        "data-sheet",
        "doc",
      );
      await a.goForward();
      await expect(
        a.locator(`[data-file-viewer][data-file-id="${fileId}"]`),
      ).toBeVisible();
      await a.goBack();
      await expect(a.locator("[data-file-viewer]")).toHaveCount(0);
      await a.goBack();
      await expect
        .poll(() => a.locator("[data-room-layout]").getAttribute("data-sheet"))
        .toBeNull();
    },
  );
  await a.setViewportSize({ width: 1440, height: 1000 });
  // All seven dependent core phases above must pass before any of these
  // independent audits starts. Each later audit uses its own fresh contexts.
  const independentAudits: {
    name: string;
    status: "running" | "passed" | "failed";
    failure?: { name: string; phase: string; sourceLocations: string[] };
    closeInvocations?: Awaited<ReturnType<typeof closeInvocationEvidence>>;
  }[] = [];
  const independentFailures: Error[] = [];
  report.independentAudits = independentAudits;
  const independentAudit = async (name: string, run: () => Promise<void>) => {
    const result: (typeof independentAudits)[number] = {
      name,
      status: "running",
    };
    independentAudits.push(result);
    try {
      if (interrupted) throw Error("Interrupted");
      await run();
      result.status = "passed";
    } catch (error) {
      result.status = "failed";
      result.failure = {
        name: error instanceof Error ? error.name : "UnknownError",
        phase: phases.at(-1)?.name ?? name,
        sourceLocations: sourceLocations(error),
      };
      // Snapshot at this failure, before fresh audits or final teardown can
      // let closing transports disappear and obscure the lifecycle evidence.
      result.closeInvocations = await closeInvocationEvidence();
      if (interrupted) throw error;
      independentFailures.push(
        error instanceof Error ? error : new Error("Independent audit failed"),
      );
    }
  };
  await independentAudit("lifecycle", async () => {
    await auditApplicationLifecycle({
      page: a,
      roomId: roomA,
      secondRoomId: roomB,
      epicId: epic,
      bookSockets: owner.me.flags?.dataflow === "wsme" ? 0 : 1,
      async openRoom(id, thread) {
        // Preserve this document and application heap across real router cycles.
        await a
          .locator(
            '[data-view="room-navigation"] [data-room-id="' + id + '"] a',
          )
          .click();
        await expect.poll(() => new URL(a.url()).pathname).toBe("/b/" + id);
        await expect(a.locator("[data-room-layout]")).toBeVisible();
        // A room opened from the rail opens on its threads list (`?threads=1`, Gimenes msg 4096): on a computer the main
        // chat with the list beside it. An older build reopened the thread you left (#473): the room's name goes to main.
        if (!thread && new URL(a.url()).searchParams.has("t")) {
          // Phones: ← in a thread goes to the room's main (no room sidebar there, msg 3135).
          if ((a.viewportSize()?.width ?? 1440) <= 900)
            await a.locator("[data-room-bar] [data-phone-back]").click();
          else {
            await openIntegratedSidebar(a);
            await a.locator("[data-room-home]").first().click();
          }
        }
        await expectThread(a, id);
        await expect(a.locator("[data-composer] #input")).toBeVisible();
        if (thread) {
          await openIntegratedSidebar(a);
          await openSidebarThread(a, thread);
          await expectThread(a, id, thread);
        }
      },
      async openEditor() {
        await documentEdit(a);
      },
      async closeEditor() {
        await a
          .locator("[data-document-bar]")
          .getByRole("button", { name: "Done", exact: true })
          .click();
        await expect(
          a.locator("[data-document-editor] .cm-editor"),
        ).toHaveCount(0);
      },
      activeSockets: aWire.activeSockets,
      step,
      onEvidence: (evidence) => {
        report.lifecycle = evidence;
      },
    });
  });
  const profileFixture: ApplicationAuditFixture = {
    base,
    roomId: roomA,
    ownerEmail,
    codeMessageId,
    output,
    openPane: openIntegratedPane,
    openSidebar: openIntegratedSidebar,
    step,
    async createProfile(profile) {
      const value = await identity(ownerEmail, profile);
      const page = await value.context.newPage();
      page.on("pageerror", (error) =>
        errors.push(localBrowserError(error, base)),
      );
      return { context: value.context, page };
    },
  };
  report.profileAuditArtifact = "root-profiles.json";
  await independentAudit("fire-gesture", async () => {
    report.dictation = await auditDictation(profileFixture);
  });
  await independentAudit("profiles", async () => {
    report.profileAudit = await auditApplicationProfiles(profileFixture);
  });
  await independentAudit("app-navigation-authority", async () => {
    const appNavigation = await auditAppNavigation(profileFixture);
    report.appNavigation = appNavigation;
    // A controlled replacement document inheriting the original App's room read
    // capability is a security finding, not a passing functional receipt.
    await step(
      "replacement App authority requires an explicit refusal",
      async () => {
        assert.equal(
          appNavigation.verdict,
          "explicit-denial",
          "Replacement App read authority must be explicitly refused; inherited or inconclusive evidence cannot pass",
        );
      },
    );
  });
  await independentAudit("inline-app-reader-approval", async () => {
    const result = await auditInlineAppOpen(profileFixture);
    report.inlineAppOpen = result;
    assert.equal(
      result.status,
      "passed",
      "Inline App reader-approval audit must pass",
    );
  });
  await independentAudit("direct-mcp-browser", async () => {
    const result = await auditDirectMcp(profileFixture);
    report.directMcp = result;
    assert.equal(
      result.status,
      "passed",
      "Both frontends must pass real direct MCP identity and no-replay checks",
    );
  });
  await independentAudit("document-answer-consistency", async () => {
    const result = await auditDocumentAnswers(profileFixture);
    report.documentAnswers = result;
    assert.equal(
      result.status,
      "passed",
      "Document answer consistency audit must pass",
    );
  });
  await independentAudit("refused-room", async () => {
    // Its screens are in Portuguese, the app's first language.
    await peer.context.addCookies([
      { name: "vb_lang", value: "pt", url: base },
    ]);
    const page = await peer.context.newPage();
    page.on("pageerror", (error) =>
      errors.push(localBrowserError(error, base)),
    );
    // As a link in the app does: no reload, so the server's page for people outside the room does not answer.
    const go = (path: string) =>
      page.evaluate((path) => {
        history.pushState(null, "", path);
        dispatchEvent(new PopStateEvent("popstate", { state: null }));
      }, path);
    const status = (phase: string) =>
      page.locator(`[data-room-status="${phase}"]`);
    /** The page of this status, on a computer and a phone, light and dark. */
    const screens = async (phase: string) => {
      for (const width of [1440, 390])
        for (const theme of ["light", "dark"]) {
          await page.setViewportSize({ width, height: 1000 });
          await page.evaluate((theme) => {
            document.documentElement.dataset.theme = theme;
          }, theme);
          await expect(status(phase)).toBeVisible();
          await settleAnimations(page);
          await page.screenshot({
            path: `${output}/room-${phase}-${theme}-${width}.png`,
          });
        }
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = "light";
      });
    };
    const newRoom = async () =>
      CreateRoomResult.parse(
        await (
          await owner.context.request.post(`${base}/api/books`, {
            headers: { origin: base },
            data: { title: `Refused room ${token}` },
          })
        ).json(),
      ).id;
    const letIn = async (id: string) => {
      for (const [context, path, data] of [
        [owner.context, "members", { email: peerEmail }],
        [peer.context, "invite", { yes: true }],
      ] as const)
        assert(
          (
            await context.request.post(`${base}/api/books/${id}/${path}`, {
              headers: { origin: base },
              data,
            })
          ).ok(),
        );
    };
    const room = await newRoom();
    await step("a room that refuses you says so, and asks once", async () => {
      await page.goto(base);
      await expect(page.locator("[data-app-shell]")).toBeVisible();
      let asked = 0;
      page.on("request", (request) => {
        if (request.postData()?.includes('"room.get"')) asked++;
      });
      await go(`/b/${room}?t=main`);
      await expect(status("unavailable")).toBeVisible();
      await expect(status("unavailable")).toContainText(
        /You do not have access to this room\.|Você não tem acesso a esta sala\./,
      );
      const before = asked;
      await page.waitForTimeout(2_500);
      assert.equal(asked, before, "A refused room is not asked again");
      await screens("unavailable");
    });
    await step("invited, Try again opens it", async () => {
      await letIn(room);
      await status("unavailable")
        .getByRole("button", { name: /^(Try again|Tentar de novo)$/ })
        .click();
      await expect(page.locator("[data-room-layout]")).toBeVisible();
    });
    await step(
      "no network is not a refusal: it loads, then opens",
      async () => {
        // Never opened here: a room with a saved copy shows it without the network.
        const other = await newRoom();
        await letIn(other);
        await page.route("**/api/rpc", (route) => route.abort());
        await go(`/b/${other}?t=main`);
        await expect(status("loading")).toBeVisible();
        await page.waitForTimeout(2_500);
        await expect(status("loading")).toBeVisible();
        await page.unroute("**/api/rpc");
        await expect(page.locator("[data-room-layout]")).toBeVisible();
      },
    );
    await step(
      "a thread newer than the saved room opens, and is never called gone",
      async () => {
        const id = token.slice(0, 8);
        const gone = page.getByText(
          /This thread no longer exists\.|Esta thread não existe mais\./,
        );
        await go(`/b/${room}?t=main`);
        await expect(page.locator("[data-room-layout]")).toBeVisible();
        await page.waitForTimeout(1_500); // The saved copy is written.
        await go("/");
        await expect(page.locator("[data-room-layout]")).toHaveCount(0);
        const made = await owner.context.request.post(`${base}/api/rpc`, {
          headers: { origin: base },
          data: {
            jsonrpc: "2.0",
            id: 1,
            method: "room.command",
            params: {
              room,
              command: { t: "epic", id, title: `New thread ${token}` },
            },
          },
        });
        assert(made.ok());
        assert(!("error" in ((await made.json()) as object)));
        await page.route("**/api/rpc", (route) => route.abort());
        await go(`/b/${room}?t=${id}&inbox=1`);
        await expect(status("loading")).toBeVisible();
        await expect(gone).toHaveCount(0);
        await expect(status("stalled")).toBeVisible({ timeout: 15_000 });
        await expect(gone).toHaveCount(0);
        await screens("stalled");
        await page.unroute("**/api/rpc");
        await status("stalled")
          .getByRole("button", { name: /^(Try again|Tentar de novo)$/ })
          .click();
        await expect(page.locator("[data-room-layout]")).toContainText(
          `New thread ${token}`,
        );
        await expect(gone).toHaveCount(0);
        await go(`/b/${room}?t=00000000`);
        await expect(gone.first()).toBeVisible();
      },
    );
    await page.close();
  });
  await independentAudit("page-errors", async () => {
    assert.deepEqual(errors, []);
  });
  if (independentFailures.length)
    throw new AggregateError(
      independentFailures,
      "Independent application audits failed; see each retained audit result",
    );
  report.status = "passed";
} catch (error) {
  report.status = interrupted ? "interrupted" : "failed";
  report.failure = {
    name: error instanceof Error ? error.name : "UnknownError",
    phase:
      error instanceof AggregateError
        ? "post-core independent audits"
        : (phases.at(-1)?.name ?? "setup"),
    // Only repository-owned source locations, never exception text, URLs,
    // document content or authorization material from the first stack line.
    sourceLocations: sourceLocations(error),
  };
  process.exitCode = interrupted ? 130 : 1;
} finally {
  // Collect before closing the browser: teardown must not masquerade as an
  // application's earlier close invocation. The hook stores no socket refs.
  report.browserCloseInvocations = await closeInvocationEvidence();
  await closeBrowser();
  if (dictationMediaDirectory)
    await rm(dictationMediaDirectory, { recursive: true, force: true });
  contexts.clear();
  process.off("SIGINT", signal);
  process.off("SIGTERM", signal);
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
}
