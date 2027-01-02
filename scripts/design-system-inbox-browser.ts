import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import {
  expect as baseExpect,
  type Page,
  type BrowserContext,
  type Route,
} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { settleAnimations } from "./studio-browser";
import * as z from "zod/mini";
import { InboxThreadsResult, MeResult, OkResult } from "../shared/schemas";

const expect = baseExpect.configure({ timeout: 60_000 });
/** Controlled HTTP response fixtures exercise actual owners and UI.
 * Rooms/messages/auth/storage are real Worker operations; Inbox projections and
 * held/error responses are explicitly controlled, not backend query acceptance. */
export async function auditDesignSystemInbox(
  page: Page,
  context: BrowserContext,
  base: string,
  output: string,
) {
  const ownedRooms: string[] = [];
  const result: {
    status: string;
    phase: string;
    phases: string[];
    inboxReads: number;
    profileReads: number;
    fixtureScope: string;
    cleanup: string[];
  } = {
    status: "running",
    phase: "setup",
    phases: [],
    inboxReads: 0,
    profileReads: 0,
    fixtureScope:
      "Real loopback Worker auth/create/post/archive with schema-validated controlled /api/inbox/threads and matching /api/me waits; HTTP errors are fixtures, not DB/query acceptance",
    cleanup: [],
  };
  let readFailures = 0;
  /** Each next page fails (the first page does not). */
  let pagesFail = false;
  const roomSchema = z.object({ id: z.string() });
  async function create(title: string) {
    const response = await context.request.post(`${base}/api/books`, {
      data: { title },
      headers: { origin: base },
    });
    assert(response.ok());
    const room = roomSchema.parse(await response.json());
    ownedRooms.push(room.id);
    return { ...room, title };
  }
  /** A thread of the room with its first line (the room's own commands over its socket, as the composer sends them):
   *  the Inbox lists threads, never a room's main (src/forYou.ts). */
  async function opened(room: string, title: string) {
    const id = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
    await page.evaluate(
      async ({ room, list }) => {
        const ws = new WebSocket(
          `${location.origin.replace(/^http/, "ws")}/ws/${room}`,
        );
        await new Promise((ok, fail) => {
          ws.onopen = ok;
          ws.onerror = fail;
        });
        for (const [id, command] of list.entries()) {
          const { t, ...params } = command;
          const answer = new Promise<void>((ok, fail) => {
            const listen = (event: MessageEvent) => {
              const frame = JSON.parse(String(event.data)) as {
                id?: number;
                error?: { message: string };
              };
              if (frame.id !== id) return;
              ws.removeEventListener("message", listen);
              if (frame.error) fail(new Error(`${t}: ${frame.error.message}`));
              else ok();
            };
            ws.addEventListener("message", listen);
          });
          ws.send(JSON.stringify({ jsonrpc: "2.0", id, method: t, params }));
          await answer;
        }
        ws.close();
      },
      {
        room,
        list: [
          { t: "epic", title, id },
          { t: "msg", thread: id, text: title, client_id: crypto.randomUUID() },
        ] as { t: string; [key: string]: unknown }[],
      },
    );
    return id;
  }
  // Set when the audit tears its routes down: an Inbox or profile read still in
  // flight then finds its route already handled, which is not a failure.
  let tearingDown = false;
  const inboxRoute = async (route: Route) => {
    try {
      const response = await route.fetch();
      assert(
        response.ok(),
        "Real Inbox endpoint must succeed before fixture projection",
      );
      InboxThreadsResult.parse(await response.json());
      result.inboxReads++;
      const cursor = new URL(route.request().url()).searchParams.get("cursor");
      if (readFailures > 0 || (pagesFail && cursor)) {
        if (readFailures > 0) readFailures--;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "Controlled Inbox read failure" }),
        });
        return;
      }
      await route.fulfill({
        response,
        json: InboxThreadsResult.parse((cursor && later[cursor]) || data),
      });
    } catch (error) {
      if (!tearingDown) throw error;
    }
  };
  let data: InboxThreadsResult = { threads: [] };
  /** The next pages, by their cursor. */
  let later: Record<string, InboxThreadsResult> = {};
  let waits: MeResult["waits"] = [];
  const meUrl = (url: URL) => url.pathname === "/api/me";
  // The web reads pages (?limit=10&cursor=…): match the path, whatever the query.
  const threadsUrl = (url: URL) => url.pathname === "/api/inbox/threads";
  const meRoute = async (route: Route) => {
    try {
      const response = await route.fetch();
      assert(response.ok());
      const me = MeResult.parse(await response.json());
      result.profileReads++;
      await route.fulfill({
        response,
        // "activity": a u wait is the red number (at every level since the badge fix; an m wait is the @, waits/badge.ts).
        json: MeResult.parse({
          ...me,
          waits,
          // The lists of everybody. The phone's bar of this flag has its own suite (phone-bottom-bar-browser.ts).
          flags: { ...me.flags, phone_bar: undefined },
          counts: undefined,
          notification_level: "activity",
        }),
      });
    } catch (error) {
      if (!tearingDown) throw error;
    }
  };
  try {
    const first = await create("Design system Inbox"),
      second = await create("Cross-room Inbox");
    if (new URL(page.url()).origin !== new URL(base).origin)
      await page.goto(base);
    const review = await opened(first.id, "Please review the typed UI");
    const target = await opened(second.id, "Cross-room target message");
    const now = Date.now();
    const thread = (
      room: { id: string; title: string },
      title: string,
      ts: number,
      over: Partial<InboxThreadsResult["threads"][number]> = {},
    ) => ({
      book_id: room.id,
      room: room.title,
      thread: "main",
      title,
      why: ["mentioned"],
      creator: "peer@example.test",
      creator_agent: null,
      last: {
        id: 1,
        author: "peer@example.test",
        author_name: "Peer",
        kind: null,
        name: null,
        via: null,
        text: title,
      },
      ts,
      done: false,
      status: "doing",
      tasks: { done: 1, total: 3 },
      ...over,
    });
    data = InboxThreadsResult.parse({
      threads: [
        thread(first, "Please review the typed UI", now, { thread: review }),
        thread(second, "Cross-room target message", now - 60_000, {
          thread: target,
        }),
        thread(first, "Controlled done thread", now - 120_000, {
          // One row per thread: the done one is another thread of the first room (never opened here).
          thread: "e0000001",
          done: true,
          status: "done",
          tasks: { done: 3, total: 3 },
        }),
      ],
    });
    // The first thread is unread for you (its u wait): its red number.
    waits = [
      {
        book_id: first.id,
        room: first.title,
        ref: `u${review}`,
        thread: review,
        topic: null,
        author: "peer@example.test",
        author_name: "Peer",
        text: "Please review the typed UI",
        ts: now,
      },
    ];
    await page.route(threadsUrl, inboxRoute);
    await page.route(meUrl, meRoute);
    const list = page.locator("[data-home-inbox] [data-home-phone-inbox]");
    const rows = list.locator("[data-thread-inbox-row]");
    const retry = list.getByRole("button", { name: "Try again", exact: true });
    const inboxUrl = `${base}/?inbox`;
    /** The global Inbox. This audit is at 390 px, where the rail is hidden: open it by its URL. */
    async function openInbox() {
      const before = result.inboxReads;
      await page.goto(inboxUrl);
      await expect(list).toBeVisible();
      await expect.poll(() => result.inboxReads).toBeGreaterThan(before);
    }
    result.phase = "one list of threads across rooms";
    await openInbox();
    // Open threads only (no done section): the done thread of the fixture is not listed. The room's name on each row.
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("Please review the typed UI");
    await expect(rows.first().locator("[data-inbox-place]")).toHaveText(
      first.title,
    );
    await expect(rows.nth(1)).toContainText(second.title);
    await expect(list.locator("[data-done]")).toHaveCount(0);
    // The room's own thread row (ThreadRow) has one end slot: the red number, else the tasks. A phone's list has no keys.
    await expect(rows.first().locator("[data-inbox-tasks]")).toHaveCount(0);
    await expect(rows.nth(1).locator("[data-inbox-tasks]")).toHaveText("1/3");
    await expect(list.locator("[data-inbox-digit]")).toHaveCount(0);
    // The red number is the thread's u wait; no row has an action of its own, and there are no tabs.
    await expect(rows.first().locator("[data-state-badge]")).toHaveCount(1);
    await expect(rows.nth(1).locator("[data-state-badge]")).toHaveCount(0);
    await expect(list.locator("[data-inbox-resolve]")).toHaveCount(0);
    await expect(page.locator("[data-inbox-filter]")).toHaveCount(0);
    await settleAnimations(page);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    await writeFile(
      `${output}/thread-inbox-axe.json`,
      JSON.stringify(axe.violations, null, 2) + "\n",
    );
    assert.deepEqual(axe.violations, []);
    await page.screenshot({
      path: `${output}/thread-inbox-390.png`,
      fullPage: true,
    });
    result.phases.push(result.phase);

    result.phase = "recoverable Inbox read and retry";
    readFailures = 1;
    await openInbox();
    await expect(list.getByRole("alert")).toContainText(
      "Couldn't load your inbox.",
    );
    await expect(retry).toHaveCount(1);
    await retry.click();
    await expect(rows).toHaveCount(2);
    await expect(list.getByRole("alert")).toHaveCount(0);
    result.phases.push(result.phase);

    result.phase = "a tap opens the thread in its room";
    await rows.filter({ hasText: "Cross-room target message" }).click();
    await expect(page).toHaveURL((url) => url.pathname === `/b/${second.id}`);
    await expect(list).toHaveCount(0);
    await expect(
      page.locator("[data-room-chat] [data-message-row]").filter({
        hasText: "Cross-room target message",
      }),
    ).not.toHaveCount(0);
    result.phases.push(result.phase);

    result.phase =
      "a computer's Inbox and room show the same progress and keys";
    const phoneSize = page.viewportSize();
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const [url, row] of [
      [
        inboxUrl,
        `[data-inbox-nav] [data-thread-inbox-row="${first.id}/${review}"]`,
      ],
      [
        `${base}/b/${first.id}?threads=1`,
        `[data-room-sidebar] [data-inbox-row="${review}"]`,
      ],
    ] as const) {
      await page.goto(url);
      const one = page.locator(row);
      await expect(one).toBeVisible();
      // The room's thread has no tasks of its own here: only the Inbox's fixture has them. This row has the red number
      // in its end slot, so its tasks do not show; the other row has no number and shows them.
      if (url === inboxUrl) {
        await expect(one.locator("[data-state-badge]")).toHaveText("1");
        await expect(one.locator("[data-inbox-tasks]")).toHaveCount(0);
        await expect(
          page.locator(
            `[data-inbox-nav] [data-thread-inbox-row="${second.id}/${target}"] [data-inbox-tasks]`,
          ),
        ).toHaveText("1/3");
      }
      const keys = one.locator("[data-inbox-digit]");
      await page.mouse.move(900, 500);
      await expect(keys).toHaveCSS("opacity", "0");
      await one.hover();
      await expect(keys).toHaveCSS("opacity", "1");
      const digit = /[1-8]$/.exec((await keys.textContent()) ?? "")?.[0];
      assert(digit, "The row's hint names its digit");
      await page.keyboard.press(`ControlOrMeta+Digit${digit}`);
      await expect(page).toHaveURL((at) => at.searchParams.get("t") === review);
    }
    result.phases.push(result.phase);

    result.phase = "the Inbox and the room say what waits on you";
    // Someone asks you in the thread (an m wait, past every message, so no read clears it).
    waits = [
      {
        ...waits[0]!,
        ref: "m999999",
        text: "Can you approve the typed UI?",
      },
    ];
    for (const [url, row] of [
      [
        inboxUrl,
        `[data-inbox-nav] [data-thread-inbox-row="${first.id}/${review}"]`,
      ],
      [
        `${base}/b/${first.id}?threads=1`,
        `[data-room-sidebar] [data-inbox-row="${review}"]`,
      ],
    ] as const) {
      await page.goto(url);
      const one = page.locator(row);
      await expect(one.locator("[data-inbox-reason]")).toHaveText(
        "Peer asks you for something",
      );
      await expect(one).toHaveAttribute("data-inbox-waiting", "ask");
      // Only what locates the room differs.
      await expect(one.locator("[data-inbox-place]")).toHaveCount(
        url === inboxUrl ? 1 : 0,
      );
    }
    result.phases.push(result.phase);

    result.phase = "Unread finds a thread of a later page, and stops loading";
    // Every pill that was the chosen one since the page began, the loading screen's too.
    await page.addInitScript(() => {
      const seen = ((window as unknown as { pillsSeen: string[] }).pillsSeen =
        []) as string[];
      const look = () => {
        for (const pill of document.querySelectorAll<HTMLElement>(
          '[data-list-pill][aria-selected="true"]',
        )) {
          const id = pill.dataset.listPill!;
          if (pill.checkVisibility() && !seen.includes(id)) seen.push(id);
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const chosen = page.locator(
      '[data-list-pill][aria-selected="true"]:visible',
    );
    const reloaded = async (pill: string) => {
      await page.reload();
      await page.waitForLoadState("networkidle");
      await expect(chosen).toHaveCount(1);
      await expect(chosen).toHaveAttribute("data-list-pill", pill);
      assert.deepEqual(
        await page.evaluate(
          () => (window as unknown as { pillsSeen: string[] }).pillsSeen,
        ),
        [pill],
        "No other pill before the saved one",
      );
    };
    // Page two has no unread thread; page three has one, and is the last.
    waits = [];
    data = { ...data, next: "page-2" };
    const old = thread(first, "Read long ago", now - 180_000, {
      thread: "e0000002",
      read_id: 1,
    });
    later = {
      "page-2": { threads: [old], next: "page-3" },
      "page-3": {
        threads: [
          thread(second, "Unread on page three", now - 240_000, {
            thread: "e0000003",
            read_id: 0,
            last: { ...old.last!, id: 999_999, text: "Unread on page three" },
          }),
        ],
        next: null,
      },
    };
    for (const [size, url, root] of [
      [page.viewportSize(), inboxUrl, "[data-inbox-nav]"],
      [phoneSize, `${base}/`, "[data-home-inbox-list]"],
    ] as const) {
      if (size) await page.setViewportSize(size);
      await page.goto(url);
      await page.locator('[data-list-pill="unread"]:visible').click();
      const inbox = page.locator(root);
      await expect(
        inbox.locator(`[data-thread-inbox-row="${second.id}/e0000003"]`),
      ).toBeVisible();
      await expect(
        inbox.locator(`[data-thread-inbox-row="${first.id}/e0000002"]`),
      ).toHaveCount(0);
      await expect(inbox.locator("[data-inbox-skeleton]")).toHaveCount(0);
      // A refresh keeps the pill, from the first draw.
      await reloaded("unread");
      await expect(
        inbox.locator(`[data-thread-inbox-row="${second.id}/e0000003"]`),
      ).toBeVisible();
      await page.locator('[data-list-pill="all"]:visible').click();
      await reloaded("all");
    }
    result.phases.push(result.phase);

    result.phase = "a refresh keeps a room's pill, for that room only";
    for (const size of [{ width: 1440, height: 900 }, phoneSize]) {
      if (size) await page.setViewportSize(size);
      const phone = size === phoneSize;
      const open = async (room: string) => {
        await page.goto(`${base}/b/${room}?threads=1`);
        await expect(chosen).toHaveCount(1);
      };
      await open(first.id);
      // A phone uses what the computer saved: Não lidas; then each room has its own.
      await expect(chosen).toHaveAttribute(
        "data-list-pill",
        phone ? "unread" : "you",
      );
      await page
        .locator(`[data-list-pill="${phone ? "all" : "unread"}"]:visible`)
        .click();
      await reloaded(phone ? "all" : "unread");
      await open(second.id);
      await expect(chosen).toHaveAttribute("data-list-pill", "you");
    }
    result.phases.push(result.phase);

    result.phase =
      "a refresh that fails keeps the phone's rows, under its notice";
    if (phoneSize) await page.setViewportSize(phoneSize);
    later = {};
    data = { ...data, next: null, threads: [...data.threads, old] };
    await openInbox();
    await expect(rows).toHaveCount(3);
    readFailures = Number.POSITIVE_INFINITY;
    // "Not interested" takes its row out and reads the list again.
    await rows
      .filter({ hasText: "Cross-room target message" })
      .click({ button: "right" });
    await page.locator("[data-thread-menu-dismiss]").click();
    await expect(list.getByRole("alert")).toContainText(
      "Couldn't load your inbox.",
    );
    await expect(retry).toHaveCount(1);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const text of ["Please review the typed UI", "Read long ago"])
        await expect(rows.filter({ hasText: text })).toBeVisible();
      await settleAnimations(page);
      const failed = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(failed.violations, [], colorScheme);
      await page.screenshot({
        path: `${output}/thread-inbox-refresh-failed-${colorScheme}.png`,
        fullPage: true,
      });
    }
    await page.emulateMedia({ colorScheme: null });
    readFailures = 0;
    await retry.click();
    await expect(list.getByRole("alert")).toHaveCount(0);
    await expect(rows.first()).toBeVisible();
    result.phases.push(result.phase);

    result.phase =
      "a computer's list shows one retry when a page and then a refresh fail";
    await page.setViewportSize({ width: 1440, height: 900 });
    data = { ...data, next: "page-2" };
    later = { "page-2": { threads: [old], next: null } };
    pagesFail = true;
    await page.goto(inboxUrl);
    const nav = page.locator("[data-inbox-nav]");
    const again = nav.getByRole("button", { name: "Try again", exact: true });
    const pageFailed = nav.locator("[data-thread-inbox-failed]");
    await expect(pageFailed).toBeVisible();
    await expect(again).toHaveCount(1);
    readFailures = Number.POSITIVE_INFINITY;
    await nav
      .locator("[data-thread-inbox-row]")
      .filter({ hasText: "Cross-room target message" })
      .click({ button: "right" });
    await page.locator("[data-thread-menu-dismiss]").click();
    await expect(nav.getByRole("alert")).toContainText(
      "Couldn't load your inbox.",
    );
    await expect(again).toHaveCount(1);
    // The first click is for the refresh, and the page that failed waits for its own.
    readFailures = 0;
    await again.click();
    await expect(nav.getByRole("alert")).toHaveCount(0);
    await expect(pageFailed).toBeVisible();
    await expect(again).toHaveCount(1);
    pagesFail = false;
    await again.click();
    await expect(again).toHaveCount(0);
    data = { ...data, next: null };
    later = {};
    if (phoneSize) await page.setViewportSize(phoneSize);
    result.phases.push(result.phase);

    // Search still closes with Escape.
    result.phase = "search Escape";
    await page.keyboard.press("Control+k");
    const search = page.getByRole("dialog", {
      name: "Search",
      exact: true,
    });
    await expect(search).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(search).toHaveCount(0);
    assert(result.inboxReads > 0 && result.profileReads > 0);
    result.phases.push(result.phase);
    result.status = "passed";
    return result;
  } catch (error) {
    result.status = "failed";
    throw error;
  } finally {
    tearingDown = true;
    await page.unroute(threadsUrl, inboxRoute).catch(() => {
      result.cleanup.push("unroute-inbox");
    });
    await page.unroute(meUrl, meRoute).catch(() => {
      result.cleanup.push("unroute-profile");
    });
    for (const id of ownedRooms) {
      try {
        const response = await context.request.post(
          `${base}/api/books/${id}/archive`,
          { data: { archived: true }, headers: { origin: base } },
        );
        assert(response.ok());
        OkResult.parse(await response.json());
      } catch {
        result.cleanup.push("archive-owned-room");
      }
    }
    if (result.cleanup.length) result.status = "failed";
    await writeFile(
      `${output}/inbox-results.json`,
      JSON.stringify(result, null, 2) + "\n",
    );
    assert.deepEqual(result.cleanup, [], "Owned Inbox fixture cleanup failed");
  }
}
