// What a thread with new messages draws first, frame by frame, in real Chromium against a real loopback Worker. CI runs
// it with the design-system suite. Every way into a thread, on a phone (390) and a computer (1440), with 1 unread
// message, 12, and more than a room's first window (90), while the API answers 700 ms late. The first frame that has
// messages must already have the unread ones that this device got, with the unread line in its place. The messages that
// it lacks join them later, and what is on screen does not move.
// TEST_FIRST_FRAME_MEASURE=1 only writes the frames (to measure a commit before the change), and TEST_FIRST_FRAME_LATE is
// how late the API answers, in ms.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  chromium,
  expect as baseExpect,
  type BrowserContext,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";
import { encodeCall } from "../shared/jsonRpc";
import type { ReplicaRow } from "../shared/replica/storage";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-first-frame";
const measureOnly = process.env.TEST_FIRST_FRAME_MEASURE === "1";
await mkdir(output, { recursive: true });

const ANA = "ana-first@example.test",
  BRUNO = "bruno-first@example.test",
  /** How late the API answers once the thread is asked for. */
  LATE = Number(process.env.TEST_FIRST_FRAME_LATE ?? 700),
  /** The unread line's place, from the chat's top (chat-viewport UNREAD_TOP). */
  LINE = 48;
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
    assert(response.ok, `${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  }
};

/** What is on screen in one frame. */
type Frame = {
  ms: number;
  /** The page itself, its sliding picture, or no chat yet. */
  from: "page" | "picture" | "none";
  /** The first message in view, the last one drawn, and how many rows. */
  first: number | null;
  last: number | null;
  rows: number;
  /** The unread line: its number and its top from the chat's visible top. */
  unread: number | null;
  line: number | null;
  /** The messages do not fill the chat: they are at its foot, and a new one goes under them. */
  short: boolean;
  /** The foot of each message in view, from the chat's visible top. */
  feet: Record<string, number>;
  /** The ↓ button. */
  down: boolean;
};
declare global {
  interface Window {
    __frames: Frame[];
    __from: number;
  }
}
const recorder = () => {
  try {
    localStorage.setItem("vb:preview-welcome", "0");
    localStorage.setItem("vb:welcome-done", "1");
  } catch {
    /* about:blank has no storage. */
  }
  window.__frames = [];
  window.__from = 0;
  const read = (): Frame => {
    const picture = document.querySelector("[data-page-preview]"),
      chat = picture
        ? (picture
            .querySelector("[data-chat-timeline]")
            ?.closest<HTMLElement>(".overflow-y-auto, [data-room-chat]") ??
          picture.querySelector("[data-chat-timeline]")?.parentElement ??
          null)
        : document.querySelector<HTMLElement>("[data-room-chat]");
    const none: Frame = {
      ms: Math.round(performance.now() - window.__from),
      from: "none",
      first: null,
      last: null,
      rows: 0,
      unread: null,
      line: null,
      short: false,
      feet: {},
      down: false,
    };
    if (!chat) return none;
    // A page that slides moves as a whole: every place is from the chat's own top.
    // On a computer the glass top bar covers the chat's top (`scroll-padding-top`, RoomLayoutFrame): the places are from
    // the bar's foot, where the messages start to be seen. A move on the screen still changes them.
    const { top, bottom } = chat.getBoundingClientRect(),
      box = {
        top: top + (parseFloat(getComputedStyle(chat).scrollPaddingTop) || 0),
        bottom,
      },
      rows = [...chat.querySelectorAll<HTMLElement>("[data-chat-row]")],
      first = rows.find(
        (row) => row.getBoundingClientRect().bottom > box.top + 1,
      ),
      line = chat.querySelector<HTMLElement>("[data-unread-divider]");
    return {
      ...none,
      from: picture ? "picture" : "page",
      first: first ? Number(first.dataset.chatRow) : null,
      last: rows.length ? Number(rows.at(-1)!.dataset.chatRow) : null,
      rows: rows.length,
      unread: line ? Number(line.dataset.unreadCount) : null,
      line: line
        ? Math.round(line.getBoundingClientRect().top - box.top)
        : null,
      short: chat.scrollHeight - chat.clientHeight <= 1,
      feet: Object.fromEntries(
        rows
          .map(
            (row) =>
              [row.dataset.chatRow!, row.getBoundingClientRect()] as const,
          )
          .filter(([, rect]) => rect.bottom > box.top && rect.top < box.bottom)
          .map(([id, rect]) => [id, Math.round(rect.bottom - box.top)]),
      ),
      down: !!chat.querySelector("[data-chat-latest]"),
    };
  };
  const frame = () => {
    const now = read(),
      before = window.__frames.at(-1);
    if (
      !before ||
      JSON.stringify({ ...before, ms: 0 }) !== JSON.stringify({ ...now, ms: 0 })
    )
      window.__frames.push(now);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const report: Record<string, unknown>[] = [],
  problems: string[] = [],
  errors: string[] = [];
let step = "start",
  late = false;

const text = (index: number) =>
  [
    `Item ${index} fechado.`,
    `Revisei o texto ${index} e deixei dois comentários na página, veja quando puder antes de publicar.`,
    `Combinado, olho o ponto ${index} depois do almoço.`,
  ][index % 3]!;

try {
  for (const [email, name] of [
    [ANA, "Ana Souza"],
    [BRUNO, "Bruno Lima"],
  ])
    await post("/api/me", { name }, email);
  const { id: room } = await post("/api/books", { title: "Projeto Aurora" });
  assert(room, "the test room was created");
  await post(`/api/books/${room}/members`, { email: BRUNO });
  await post(`/api/books/${room}/invite`, { yes: true }, BRUNO);
  const say = async (
    thread: string,
    count: number,
    email = BRUNO,
    from = 0,
  ) => {
    for (let index = from + 1; index <= from + count; index++)
      await post(
        `/api/books/${room}/post`,
        { text: text(index), thread },
        email,
      );
  };
  const newThread = async (title: string, email = ANA) => {
    const id = crypto.randomUUID().slice(0, 8);
    await post(
      "/api/rpc",
      [
        {
          jsonrpc: "2.0",
          id: 1,
          method: "room.command",
          params: { room, command: { t: "epic", id, title } },
        },
      ],
      email,
    );
    return id;
  };
  await say("main", 14, ANA);

  for (const width of [390, 1440]) {
    const phone = width === 390;
    const context: BrowserContext = await browser.newContext({
      viewport: { width, height: phone ? 844 : 900 },
      locale: "pt-BR",
      ...(phone ? { isMobile: true, hasTouch: true } : {}),
    });
    context.setDefaultTimeout(30_000);
    await context.addCookies([
      { name: "dev_as", value: encodeURIComponent(ANA), url: base },
      { name: "vb_lang", value: "pt", url: base },
    ]);
    await context.addInitScript(recorder);
    await context.route(/\/api\/(rpc|books\/\w+\/messages)/, async (route) => {
      if (late) await Bun.sleep(LATE);
      await route.continue().catch(() => {});
    });
    // The account (/api/me): the server answers at once, and the answer comes to the page when this lets it.
    let accountComes: Promise<void> | null = null,
      // ...or the request goes to the server only then, after the open.
      accountGoes: Promise<void> | null = null;
    await context.route(/\/api\/me$/, async (route) => {
      if (accountGoes && route.request().method() === "GET") {
        await accountGoes;
        return route.continue().catch(() => {});
      }
      if (!accountComes || route.request().method() !== "GET")
        return route.continue().catch(() => {});
      const response = await route.fetch().catch(() => null);
      await accountComes;
      if (response) await route.fulfill({ response }).catch(() => {});
    });
    // The app's socket, to cut it.
    const sockets = new Set<WebSocketRoute>();
    let cut = false,
      lost = false;
    await context.routeWebSocket(/\/realtime/, async (socket) => {
      if (cut) return socket.close();
      const server = socket.connectToServer();
      sockets.add(socket);
      if (!lost) return;
      // The server's log does not have what this socket missed: it says `resync`, not the events (src/person.ts).
      lost = false;
      let seq: number | null = 0;
      server.onMessage((frame) => {
        const at = (JSON.parse(String(frame)) as { params?: { seq?: number } })
          .params?.seq;
        if (seq === null || at === undefined) socket.send(frame);
        else seq = Math.max(seq, at);
      });
      setTimeout(() => {
        socket.send(encodeCall({ t: "resync", seq: seq ?? 0 }));
        seq = null;
      }, 500);
    });
    const page: Page = await context.newPage();
    page.on("pageerror", (error) =>
      errors.push(`${step}: ${error.stack || error.message}`),
    );
    const cdp = await context.newCDPSession(page);
    let shots: { at: number; data: string }[] = [];
    cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      shots.push({ at: (metadata.timestamp ?? 0) * 1000, data });
      void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    /** Goes to an address in the app, with no new page load. */
    const visit = (to: string) =>
      page.evaluate((to) => {
        history.pushState(null, "", to);
        dispatchEvent(new PopStateEvent("popstate", { state: null }));
      }, to);
    const chatted = () =>
      expect(
        page.locator("[data-room-chat] [data-chat-row]").first(),
      ).toBeVisible();
    const inbox = async () => {
      await visit(phone ? "/" : "/?inbox");
      if (phone) await page.locator("[data-phone-tab=inbox]").tap();
    };
    const cases: {
      entry: string;
      unread: number;
      /** Where Ana is while the messages come, and how she goes in. */
      away: (id: string) => Promise<unknown>;
      enter: (id: string) => Promise<unknown>;
      ready?: (id: string, newest: number) => Promise<unknown>;
      /** More came than the room's first answer has. */
      gap?: boolean;
      /** This device never had the thread open. */
      never?: boolean;
      /** This device lacks the messages: it draws what it has, and they join it. */
      lacks?: boolean;
      /** The thread is made while Ana is away. */
      newborn?: boolean;
      /** Ana goes in before this device could read the messages. */
      soon?: boolean;
      /** The account's answer comes when the thread is on screen: the line comes then, and no message moves. */
      lateAccount?: boolean;
    }[] = [];
    const row = (id: string) =>
      page.locator(`[data-thread-inbox-row="${room}/${id}"]:visible`).first();
    const listed = (id: string) =>
      page.locator(`[data-inbox-row="${id}"]:visible`).first();
    const press = (what: ReturnType<typeof row>) =>
      phone ? what.tap() : what.click();
    for (const unread of [1, 12, 90])
      cases.push({
        entry: "inbox",
        unread,
        away: inbox,
        ready: (id) => expect(row(id)).toBeVisible(),
        enter: (id) => press(row(id)),
      });
    // Before this device has read the message: the row says that it came.
    cases.push({
      entry: "inbox, at once",
      unread: 1,
      soon: true,
      lacks: true,
      away: inbox,
      enter: (id) => press(row(id)),
    });
    // The app starts after the messages came, and Ana goes in as soon as the row is there. It starts from the account's
    // saved copy, and only the server's answer says what she had read. She changed her name on another device: the page
    // that shows the new name has that answer.
    let names = 0;
    const renamed = () => `Ana Souza ${width}-${names}`;
    const closed = async () => {
      await page.goto("about:blank");
      names++;
      await post("/api/me", { name: renamed() }, ANA);
    };
    const accountSeen = () =>
      expect(
        page.locator(`[data-account-row][aria-label^="${renamed()}"]:visible`),
      ).toBeVisible();
    cases.push({
      entry: "inbox, app just started",
      unread: 12,
      away: closed,
      ready: async (id) => {
        await page.goto(base);
        await inbox();
        await expect(row(id)).toBeVisible();
        await accountSeen();
      },
      enter: (id) => press(row(id)),
    });
    let letAccount = () => {};
    cases.push({
      entry: "inbox, app just started, the account answers late",
      unread: 12,
      lateAccount: true,
      away: closed,
      ready: async (id) => {
        accountComes = new Promise((resolve) => (letAccount = resolve));
        await page.goto(base);
        await inbox();
        await expect(row(id)).toBeVisible();
      },
      enter: async (id) => {
        await press(row(id));
        await chatted();
        letAccount();
        accountComes = null;
      },
    });
    cases.push({
      entry: "inbox, app started after a long time",
      unread: 12,
      away: async () => {
        await page.evaluate(
          (key) => localStorage.setItem(key, "999999999"),
          `deco-realtime-seq:${ANA}`,
        );
        await page.goto("about:blank");
      },
      ready: async (id, newest) => {
        await page.goto(base);
        await inbox();
        await expect(row(id)).toBeVisible();
        // The Inbox row can appear before resync has brought the messages back. Wait for the saved room before testing
        // what it draws when the person opens the thread and network responses are delayed.
        await expect
          .poll(
            () =>
              page.evaluate(
                ({ room, thread, newest }) =>
                  new Promise<boolean>((resolve) => {
                    const request = indexedDB.open("deco-room-cache");
                    request.onupgradeneeded = () =>
                      request.transaction?.abort();
                    request.onerror = () => resolve(false);
                    request.onsuccess = () => {
                      const db = request.result;
                      if (!db.objectStoreNames.contains("rooms")) {
                        db.close();
                        return resolve(false);
                      }
                      const tx = db.transaction("rooms");
                      const saved = tx.objectStore("rooms").get(room);
                      tx.oncomplete = () => {
                        db.close();
                        const row = saved.result as ReplicaRow | undefined;
                        resolve(
                          row?.room.messages.some(
                            (message) =>
                              message.thread === thread &&
                              message.id === newest,
                          ) ?? false,
                        );
                      };
                      tx.onabort = () => {
                        db.close();
                        resolve(false);
                      };
                    };
                  }),
                { room, thread: id, newest },
              ),
            {
              message:
                "resync saves the newest message before opening the thread",
            },
          )
          .toBe(true);
      },
      enter: (id) => press(row(id)),
    });
    // The socket was down while the messages came.
    const offline = async () => {
      await inbox();
      cut = true;
      for (const socket of sockets) await socket.close();
      sockets.clear();
    };
    // The app stayed open, and the log does not have the gap. It reads the account again 0 to 10 s after a reconnect.
    // An answer that came before `resync` does not count: then it waits 15 s for one more (services.ts unreadRooms).
    cases.push({
      entry: "inbox, after a long time offline",
      unread: 12,
      away: offline,
      ready: async (id) => {
        lost = true;
        cut = false;
        await expect.poll(() => sockets.size).toBeGreaterThan(0);
        await page.waitForTimeout(17_500);
        await expect(row(id)).toBeVisible();
      },
      enter: (id) => press(row(id)),
    });
    cases.push({
      entry: "inbox, after a reconnect",
      unread: 12,
      away: offline,
      ready: async (id) => {
        cut = false;
        await expect.poll(() => sockets.size).toBeGreaterThan(0);
        await page.waitForTimeout(1_500);
        await expect(row(id)).toBeVisible();
      },
      enter: (id) => press(row(id)),
    });
    // Someone makes the thread while Ana is in the Inbox: this device never had it.
    cases.push({
      entry: "new thread",
      unread: 3,
      newborn: true,
      away: inbox,
      enter: (id) => visit(`/b/${room}?t=${id}`),
    });
    // The room is open on its threads (its main chat on a computer) while the messages come.
    cases.push({
      entry: "list of the open room",
      unread: 12,
      away: async () => {
        await visit(`/b/${room}?${phone ? "threads=1" : "t=main"}`);
        await page.waitForTimeout(1_500);
        if (phone)
          await page
            .locator("[data-room-threads-panel]")
            .getByRole("tab", { name: "Todas" })
            .tap();
      },
      ready: (id) => expect(listed(id)).toBeVisible(),
      enter: (id) => press(listed(id)),
    });
    // The messages came first, then the room opened on its main chat: it has the newest 5 of each other thread, and
    // this device never had this one open.
    for (const unread of [1, 12])
      cases.push({
        entry: "other thread of the open room",
        unread,
        never: true,
        lacks: unread > 5,
        away: inbox,
        ready: async () => {
          await visit(`/b/${room}?t=main`);
          await page.waitForTimeout(2_000);
        },
        enter: (id) => visit(`/b/${room}?t=${id}`),
      });
    // A notification's click loads the thread's address (service-worker/notifications.ts): with the app open...
    cases.push({
      entry: "notification, app open",
      unread: 1,
      away: inbox,
      enter: (id) => page.goto(`${base}/b/${room}?t=${id}`),
    });
    // ...and with the app closed while the messages came.
    for (const unread of [1, 90])
      cases.push({
        entry: "notification, app closed",
        unread,
        lacks: true,
        gap: unread > 60,
        away: () => page.goto("about:blank"),
        enter: (id) => page.goto(`${base}/b/${room}?t=${id}`),
      });
    // The same, and the account's request reaches the server after the room is open there: the open must not count.
    for (const unread of [12, 90])
      cases.push({
        entry: "notification, app closed, the account comes last",
        unread,
        lacks: true,
        lateAccount: true,
        gap: unread > 60,
        away: () => page.goto("about:blank"),
        enter: async (id) => {
          accountGoes = new Promise((resolve) => (letAccount = resolve));
          await page.goto(`${base}/b/${room}?t=${id}`);
          await chatted();
          await page.waitForTimeout(1_000);
          letAccount();
          accountGoes = null;
        },
      });
    cases.push({
      entry: "inbox, all read",
      unread: 0,
      away: inbox,
      ready: (id) => expect(row(id)).toBeVisible(),
      enter: (id) => press(row(id)),
    });

    await page.goto(base);
    for (const [index, one] of cases.entries()) {
      const name = `${one.entry} · ${one.unread} unread · ${width}`;
      step = name;
      const title = `Entrega ${width}-${index + 1}`;
      let id = await newThread(one.newborn ? `${title}, antes` : title);
      // Not the texts of the unread ones: the room takes the same line of the same person one time.
      await say(id, 6, ANA, 200);
      await say(id, 4, BRUNO, 300);
      // This device had the thread open before, and it is read. A computer's Inbox shows it beside the list, which reads
      // the thread and not the room (room.here `peek`).
      if (page.url() === "about:blank") await page.goto(base);
      const beside = !phone && one.entry.startsWith("inbox");
      if (one.never) await visit(`/b/${room}?t=main`);
      else await visit(`/b/${room}?t=${id}${beside ? "&inbox=1" : ""}`);
      await chatted();
      await page.waitForTimeout(1_800);
      await one.away(id);
      await page.waitForTimeout(1_800);
      if (one.newborn) id = await newThread(title, BRUNO);
      late = !!one.soon;
      await say(id, one.unread);
      const answer = (await (
        await fetch(
          `${base}/api/books/${room}/messages?thread=${id}&limit=60`,
          { headers: { cookie: `dev_as=${encodeURIComponent(ANA)}` } },
        )
      ).json()) as { messages: { id: number }[] };
      const newest = answer.messages.at(-1)!.id,
        oldest = newest - one.unread + 1;
      if (!one.soon) await page.waitForTimeout(2_000);
      await one.ready?.(id, newest);
      if (!one.soon) await page.waitForTimeout(500);
      late = true;
      shots = [];
      await cdp.send("Page.startScreencast", { format: "jpeg", quality: 70 });
      const began = Date.now();
      await page
        .evaluate(() => {
          window.__from = performance.now();
          window.__frames = [];
        })
        .catch(() => {});
      const asked = one.enter(id);
      await asked;
      await page.waitForTimeout(4_200);
      await cdp.send("Page.stopScreencast");
      late = false;
      // Only the asked thread's frames: before them the old page can have a chat of its own.
      const frames = (await page.evaluate(() => window.__frames)).filter(
        (frame, at, all) =>
          frame.from === "none" ||
          (frame.last !== null && frame.last > newest - one.unread - 10) ||
          at === all.length - 1,
      );
      const drawn = frames.filter((frame) => frame.rows > 0),
        start = drawn[0],
        end = drawn.at(-1);
      // The first frame has every message. A phone's picture draws only the rows that fill the screen.
      const shown = drawn.find((frame) => frame.from === "page"),
        ready =
          shown?.last === newest &&
          (start!.unread ?? 0) === one.unread &&
          (shown.unread ?? 0) === one.unread;
      const wrong: string[] = [];
      if (!start || !end) wrong.push("no message was drawn");
      else {
        if (!one.lacks && shown?.last !== newest)
          wrong.push(
            `the page's first drawing ends ${newest - (shown?.last ?? 0)} messages before the newest`,
          );
        // Without the account's answer nobody knows where the line goes.
        const lineLater = !!one.lateAccount;
        if (lineLater && start.unread !== null)
          wrong.push(`a line with ${start.unread} unread before the account`);
        if (!one.lacks && !lineLater && (start.unread ?? 0) !== one.unread)
          wrong.push(
            `the first drawing says ${start.unread ?? 0} unread, not ${one.unread}`,
          );
        if (!one.entry.startsWith("notification") && start.ms >= LATE)
          wrong.push(`nothing is drawn before ${start.ms} ms`);
        // What is on screen stays where it is. (The line itself can come between two messages.)
        const moves = drawn.filter((frame, at) => {
          const before = drawn[at - 1]?.feet;
          if (!before || drawn[at - 1]!.short) return false;
          const both = Object.keys(before).filter((id) => id in frame.feet),
            still = both.filter(
              (id) => Math.abs(before[id]! - frame.feet[id]!) <= 1,
            );
          return still.length < Math.max(1, both.length / 2);
        });
        if (frames.slice(frames.indexOf(start)).some((frame) => !frame.rows))
          wrong.push("the messages went away again");
        // The page of the newest messages has none of the saved ones: the thread opens anew, one time.
        if (moves.length > (one.gap ? 1 : 0))
          wrong.push(
            `the messages moved ${moves.length} times, until ${moves.at(-1)!.ms} ms`,
          );
        if ((end.unread ?? 0) !== one.unread)
          wrong.push(`the thread ends with ${end.unread ?? 0} unread`);
        const seen = await page
          .locator("[data-room-chat]")
          .evaluate((chat, oldest) => {
            const box = chat.getBoundingClientRect(),
              row = chat
                .querySelector(`[data-chat-row="${oldest}"]`)
                ?.getBoundingClientRect();
            return {
              oldest:
                !!row && row.top < box.bottom - 20 && row.bottom > box.top,
              below: Math.round(
                chat.scrollHeight - chat.scrollTop - chat.clientHeight,
              ),
              down: !!chat.querySelector("[data-chat-latest]"),
            };
          }, oldest);
        // A line that comes late does not take the chat to it: the chat stays at its end.
        if (one.unread && !one.lacks && !lineLater && !seen.oldest)
          wrong.push("the oldest unread message is not in view");
        if (!one.unread && seen.below > 1)
          wrong.push(`a read thread is ${seen.below} px from its end`);
        if (
          !one.lacks &&
          !lineLater &&
          seen.below >= LINE &&
          end.line !== null &&
          end.line !== LINE
        )
          wrong.push(`the unread line is at ${end.line} px`);
        if (seen.below >= 80 && !seen.down)
          wrong.push(`no ↓ button with ${seen.below} px below`);
      }
      report.push({
        name,
        oldest,
        newest,
        wrong,
        drawnAt: start?.ms ?? null,
        ready,
        frames,
      });
      for (const problem of wrong) problems.push(`${name}: ${problem}`);
      console.log(
        `${wrong.length ? "WRONG" : "ok"} ${name} (messages at ${start?.ms} ms, ${ready ? "all" : "not all"} in the first frame)`,
        wrong.join("; "),
      );
      for (const { feet: _feet, ...frame } of frames)
        console.log("   ", JSON.stringify(frame));
      // The pictures of the way in: what was on screen at some moments after the tap.
      const strip = [100, 250, 400, 700, 1000, 1500, 2500, 4000].map((ms) => ({
        ms,
        data: shots.findLast((shot) => shot.at <= began + ms)?.data,
      }));
      const sheet = await browser.newPage({
        viewport: { width: phone ? 1640 : 1760, height: 600 },
      });
      await sheet.setContent(
        `<body style="margin:0;padding:12px;background:#fff;font:14px sans-serif;display:grid;gap:8px;grid-template-columns:repeat(${phone ? 8 : 4},1fr)">${strip
          .map(
            ({ ms, data }) =>
              `<figure style="margin:0"><figcaption>${ms} ms</figcaption>${data ? `<img style="width:100%;border:1px solid #999" src="data:image/jpeg;base64,${data}">` : "-"}</figure>`,
          )
          .join("")}</body>`,
      );
      await sheet.screenshot({
        path: `${output}/${name.replaceAll(/[^\w]+/g, "-")}.png`,
        fullPage: true,
      });
      await sheet.close();
    }
    // A closed page does not say that Ana left the room, and a message that comes to a person in the room is read.
    await inbox();
    await page.waitForTimeout(1_000);
    await context.close();
  }
  assert.deepEqual(errors, []);
  if (!measureOnly) assert.deepEqual(problems, []);
} catch (error) {
  console.log(
    `${step}: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
  for (const [index, context] of browser.contexts().entries())
    for (const page of context.pages())
      await page
        .screenshot({ path: `${output}/failure-${index}.png` })
        .catch(() => {});
} finally {
  await writeFile(
    `${output}/results.json`,
    JSON.stringify(
      {
        revision: process.env.TEST_APP_REVISION ?? null,
        problems,
        errors,
        report,
      },
      null,
      2,
    ),
  );
  await browser.close();
}
