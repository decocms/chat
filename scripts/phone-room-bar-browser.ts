import { expect as baseExpect, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import * as z from "zod/mini";
import { CreateRoomResult, PostMessageResult } from "../shared/schemas";
import type { ApplicationAuditFixture } from "./application-browser-types";
import { settleAnimations } from "./studio-browser";
import type { testAgent } from "./test-mcp";

const expect = baseExpect.configure({ timeout: 30_000 });
const THREAD = "Lançamento de janeiro";
const MAIN = "Bom dia! Separei a conversa do lançamento.";
const FIRST = "Fechamos o que entra na primeira semana.";

const BAR = ["inbox", "threads", "chat", "doc", "mais"];

/** The phone's foot bar in a room and in its threads (docs/design.md, "The thread's bar on phones"), on the real app:
 *  one bar in both, where each item goes, and Back. It saves pictures at 390 px, light and dark. */
export async function auditPhoneRoomBar(
  fixture: ApplicationAuditFixture,
  agent: Awaited<ReturnType<typeof testAgent>>,
) {
  const { base, output } = fixture;
  let room = "",
    thread = "",
    quiet = "",
    message = 0;
  await fixture.step("phone room bar: a room with threads", async () => {
    const { context } = await fixture.createProfile({
      lang: "pt",
      theme: "light",
      width: 390,
    });
    const post = async (path: string, data: Record<string, unknown>) => {
      const response = await context.request.post(base + path, {
        headers: { origin: base },
        data,
      });
      assert(response.ok(), `POST ${path}: ${response.status()}`);
      return response.json();
    };
    const create = async (title: string) =>
      CreateRoomResult.parse(await post("/api/books", { title })).id;
    room = await create("Produto");
    quiet = await create("Sala nova");
    await agent.switchOn(room);
    const start = async (title: string) =>
      z.object({ epic_id: z.string() }).parse(
        await agent("start_thread", {
          room_id: room,
          title,
          why: "Phone foot bar",
          tasks: ["Revisar a lista de entregas"],
          backlog: true,
        }),
      ).epic_id;
    for (const title of ["Revisão das telas", "Pesquisa com clientes"])
      await start(title);
    thread = await start(THREAD);
    await agent("update_doc", {
      room_id: room,
      epic_id: thread,
      markdown: `# ${THREAD}\n\nA primeira semana inclui a nova página e a revisão das métricas.\n\n## Tarefas\n\n- [ ] Revisar a lista de entregas\n- [ ] Conferir as métricas do dia\n`,
    });
    await post(`/api/books/${room}/post`, {
      thread: "main",
      text: MAIN,
    });
    const first = PostMessageResult.parse(
      await post(`/api/books/${room}/post`, { thread, text: FIRST }),
    );
    assert(first.ok);
    message = first.id;
    await post(`/api/books/${room}/post`, {
      thread,
      text: "Coloquei as próximas entregas no Doc.",
    });
    await context.close();
  });

  for (const theme of ["light", "dark"] as const) {
    const { context, page } = await fixture.createProfile({
      lang: "pt",
      theme,
      width: 390,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    const bar = page.locator("[data-phone-thread-bar]");
    const item = (id: string) =>
      bar.locator(`[data-phone-thread-item="${id}"]`);
    const list = page.locator("[data-room-threads-panel]");
    const row = list.locator(`[data-inbox-row="${thread}"]`);
    const shot = async (page: Page, name: string) => {
      await settleAnimations(page);
      await page.screenshot({
        path: `${output}/phone-room-bar-${name}-${theme}-390.png`,
      });
    };
    const tabs = page.locator("[data-phone-tabs]");
    const back = page.locator("[data-room-bar] [data-phone-back]");
    const layout = page.locator("[data-room-layout]");
    const at = (path: string) =>
      expect
        .poll(() => {
          const url = new URL(page.url());
          return url.pathname + url.search;
        })
        .toBe(path);
    /** The bar's items in order, the open one, and each label on one line with nothing cut. */
    const expectBar = async (open: string) => {
      await expect(item(open)).toHaveAttribute("aria-current", "page");
      const items = await bar.evaluate((nav) =>
        [...nav.querySelectorAll("button")].map((button) => {
          const label = button.querySelector<HTMLElement>(".truncate");
          return {
            id: button.getAttribute("data-phone-thread-item"),
            open: button.getAttribute("aria-current") === "page",
            cut: !label || label.scrollWidth > label.clientWidth,
          };
        }),
      );
      assert.deepEqual(
        items,
        BAR.map((id) => ({ id, open: id === open, cut: false })),
      );
    };
    const expectInbox = async () => {
      await at("/");
      await expect(tabs.locator('[data-phone-tab="inbox"]')).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(bar).toHaveCount(0);
    };
    const expectThread = async () => {
      await at(`/b/${room}?t=${thread}`);
      await expect(page.getByText(FIRST).first()).toBeVisible();
      await expectBar("chat");
    };
    /** Mais has every pane that is not in the bar, and `pane` opens from it. */
    const mais = async (pane: string, picture?: string) => {
      await item("mais").click();
      const sheet = page.locator("[data-phone-mais-sheet]");
      await expect(sheet).toBeVisible();
      assert.deepEqual(
        await sheet
          .locator("[data-phone-mais-item]")
          .evaluateAll((rows) =>
            rows.map((row) => row.getAttribute("data-phone-mais-item")),
          ),
        ["apps", "files", "people", "reminders"],
      );
      if (picture) {
        // No row under the pointer.
        await page.mouse.move(195, 40);
        await shot(page, picture);
      }
      await sheet.locator(`[data-phone-mais-item="${pane}"]`).click();
      await expect(sheet).toHaveCount(0);
      await expect(layout).toHaveAttribute("data-sheet", "doc");
      await expect(layout).toHaveAttribute("data-pane", pane);
      await expectBar("mais");
    };
    await fixture.step(`phone room bar: a room, ${theme}`, async () => {
      await page.goto(`${base}/`);
      await tabs.locator('[data-phone-tab="rooms"]').click();
      assert.deepEqual(
        await tabs
          .locator("[data-phone-tab]")
          .evaluateAll((all) =>
            all.map((tab) => tab.getAttribute("data-phone-tab")),
          ),
        ["inbox", "rooms", "dms", "profile"],
        "the home's bar",
      );
      // A room with no threads opens on Threads too, and Chat works there.
      await page.locator(`[data-home-chat="${quiet}"]`).click();
      await at(`/b/${quiet}?threads=1`);
      await expectBar("threads");
      await item("chat").click();
      await at(`/b/${quiet}`);
      await expect(page.locator("[data-composer] #input")).toBeVisible();
      await expectBar("chat");
      await back.click();
      await at("/");
      await page.locator(`[data-home-chat="${room}"]`).click();
      await at(`/b/${room}?threads=1`);
      await expect(row).toBeVisible();
      await expectBar("threads");
      await shot(page, "room");
      // No thread chosen: Chat is the room's own conversation, in place.
      await item("chat").click();
      await at(`/b/${room}`);
      await expect(page.getByText(MAIN).first()).toBeVisible();
      await expectBar("chat");
      await mais("files");
      await item("threads").click();
      await at(`/b/${room}?threads=1`);
      await expectBar("threads");
    });
    await fixture.step(`phone room bar: a thread, ${theme}`, async () => {
      await row.click();
      await expect(list).toHaveCount(0);
      await expectThread();
      await shot(page, "thread");
      // Chat in the conversation is where you are: nothing moves.
      await item("chat").click();
      await expectThread();
      // Threads goes to the room, also with a pane open, and Back comes to the thread (Gimenes, deco.chat msg 12268).
      const toRoom = async () => {
        await item("threads").click();
        await at(`/b/${room}?threads=1`);
        await expect(row).toBeVisible();
        await expect(row).not.toHaveAttribute("aria-current", "page");
        await expectBar("threads");
      };
      for (const leave of [() => page.goBack(), () => back.click()]) {
        await toRoom();
        await leave();
        await expect(list).toHaveCount(0);
        await expectThread();
      }
      await item("doc").click();
      await expectBar("doc");
      await toRoom();
      await page.goBack();
      await expect(layout).not.toHaveAttribute("data-sheet", "doc");
      await expectThread();
      // Chat is then the room's main chat, in the list's place, not the thread you came from.
      await toRoom();
      await item("chat").click();
      await at(`/b/${room}`);
      await expect(page.getByText(MAIN).first()).toBeVisible();
      await expectBar("chat");
      await page.goBack();
      await expectThread();
      await mais("apps", "mais");
      await item("chat").click();
      await expectThread();
      await mais("files");
      await item("doc").click();
      await expect(page.locator("[data-document]")).toContainText(
        "Conferir as métricas do dia",
      );
      await expectBar("doc");
      await shot(page, "doc");
      // Inbox is the Inbox, not the page before (the room, and Salas under it), also with a pane open.
      await item("inbox").click();
      await expectInbox();
      await page.goBack();
      await expect(layout).not.toHaveAttribute("data-sheet", "doc");
      await expectThread();
      // The top bar's ← stays the history's back.
      await back.click();
      await at(`/b/${room}?threads=1`);
      await expectBar("threads");
      await item("inbox").click();
      await expectInbox();
    });
    await fixture.step(`phone room search, ${theme}`, async () => {
      const open = page.locator("[data-phone-search]");
      const field = page.locator(
        "[data-room-bar] [data-room-search-field] input",
      );
      const titles = page.locator("[data-search-thread]");
      const hits = page.locator("[data-search-hit]");
      const pill = (id: string) => list.locator(`[data-list-pill="${id}"]`);
      const scroller = list.locator("[data-inbox-scroll]");
      const top = () => scroller.evaluate((node) => node.scrollTop);
      await page.goto(`${base}/b/${room}?threads=1`);
      await expect(row).toBeVisible();
      await expect(list.locator("input")).toHaveCount(0);
      await pill("all").click();
      await expect(pill("all")).toHaveAttribute("aria-selected", "true");
      // A low screen, so the three threads scroll.
      await page.setViewportSize({ width: 390, height: 360 });
      await scroller.evaluate((node) => (node.scrollTop = 40));
      const place = await top();
      assert(place > 0, "the list does not scroll");
      const same = async () => {
        await expect(field).toHaveCount(0);
        await at(`/b/${room}?threads=1`);
        await expect(pill("all")).toHaveAttribute("aria-selected", "true");
        await expectBar("threads");
        assert.equal(await top(), place, "the list moved");
      };
      // The browser's Back closes the search, not the list; ← too, and the focus goes back to the magnifier.
      await open.click();
      await expect(field).toBeFocused();
      await expectBar("threads");
      await page.goBack();
      await same();
      await open.click();
      await expect(field).toBeFocused();
      await back.click();
      await same();
      await expect(open).toBeFocused();
      await page.setViewportSize({ width: 390, height: 844 });
      await open.click();
      const small = await page.evaluate(
        () =>
          [
            ...document.querySelectorAll<HTMLElement>(
              "[data-room-bar] button:not([data-phone-back])",
            ),
          ]
            .filter((button) => button.getClientRects().length)
            .map((button) => button.getBoundingClientRect())
            .filter((box) => box.width < 44 || box.height < 44).length,
      );
      assert.equal(small, 0, "a button of the search is under 44px");
      // A title, with no accent and in capitals.
      await field.fill("LANCAMENTO DE");
      await expect(titles).toHaveCount(1);
      await expect(titles).toHaveText(new RegExp(THREAD));
      // A message of a thread, and × for the next words.
      await page.locator("[data-search-clear]").click();
      await expect(field).toHaveValue("");
      await expect(field).toBeFocused();
      await field.fill("lançamento");
      await expect(titles).toHaveCount(1);
      await expect(hits.filter({ hasText: MAIN })).toHaveCount(1);
      await shot(page, "search");
      // A person: only their messages, no titles.
      await page.locator("[data-search-people]").click();
      await page.locator("[data-search-person-option]").first().click();
      await expect(page.locator("[data-search-person]")).toBeVisible();
      await expect(titles).toHaveCount(0);
      await expect(hits.filter({ hasText: MAIN })).toHaveCount(1);
      await page.locator("[data-search-clear]").click();
      await expect(page.locator("[data-search-person]")).toHaveCount(0);
      // The server's search failed: the search says so, and "Tentar de novo" asks again.
      const server = `**/api/books/${room}/search**`;
      await page.route(server, (route) => route.abort());
      await field.fill("próximas entregas");
      const failed = page.locator("[data-search-error]");
      await expect(failed).toBeVisible();
      await page.unroute(server);
      await failed.locator("button").click();
      await expect(failed).toHaveCount(0);
      await expect(hits.filter({ hasText: "próximas entregas" })).toHaveCount(
        1,
      );
      // A title opens its thread, and Back comes to the list.
      await field.fill("lançamento");
      await titles.click();
      await expect(field).toHaveCount(0);
      await expectThread();
      await page.goBack();
      await at(`/b/${room}?threads=1`);
      await expect(row).toBeVisible();
      // A message opens where it is. From a thread the search is the same, and closes to the thread.
      await open.click();
      await field.fill("primeira semana");
      await hits.filter({ hasText: FIRST }).click();
      await expect(field).toHaveCount(0);
      await expect(page.locator(`#m${message}`)).toBeVisible();
      await expectBar("chat");
      await open.click();
      await field.fill("pesquisa com");
      await expect(titles).toHaveCount(1);
      await page.goBack();
      await expect(field).toHaveCount(0);
      await expect(page.locator(`#m${message}`)).toBeVisible();
      await expectBar("chat");
      // Chat from a search over the list is the room's main chat.
      await page.goto(`${base}/b/${room}?threads=1`);
      await expect(row).toBeVisible();
      await open.click();
      await item("chat").click();
      await at(`/b/${room}`);
      await expect(page.getByText(MAIN).first()).toBeVisible();
      await expectBar("chat");
    });
    await fixture.step(`phone room bar: links, ${theme}`, async () => {
      await page.goto(`${base}/b/${room}?t=${thread}#m${message}`);
      await expect(page.locator(`#m${message}`)).toBeVisible();
      await expectThread();
      await back.click();
      await at(`/b/${room}?threads=1`);
      await page.goto(`${base}/b/${room}?t=${thread}`);
      await expectThread();
      await item("inbox").click();
      await expectInbox();
    });
    await context.close();
  }
  await fixture.step("phone room bar: a computer has none", async () => {
    const { context, page } = await fixture.createProfile({
      lang: "pt",
      theme: "light",
      width: 1440,
    });
    await page.goto(`${base}/b/${room}?t=${thread}`);
    await expect(page.getByText(FIRST).first()).toBeVisible();
    await expect(page.locator("[data-room-sidebar]")).toBeVisible();
    await expect(page.locator("[data-phone-bar]:visible")).toHaveCount(0);
    await context.close();
  });
}
