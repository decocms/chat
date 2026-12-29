import { expect as baseExpect, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import * as z from "zod/mini";
import { CreateRoomResult } from "../shared/schemas";
import type { ApplicationAuditFixture } from "./application-browser-types";
import { settleAnimations } from "./studio-browser";
import type { testAgent } from "./test-mcp";

const expect = baseExpect.configure({ timeout: 30_000 });
const THREAD = "Lançamento de janeiro";
const FIRST = "Fechamos o que entra na primeira semana.";

/** The phone's foot bar in a room and in its threads, on the real app: pictures at 390 px, light and dark. */
export async function auditPhoneRoomBar(
  fixture: ApplicationAuditFixture,
  agent: Awaited<ReturnType<typeof testAgent>>,
) {
  const { base, output } = fixture;
  let room = "",
    thread = "",
    quiet = "";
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
      text: "Bom dia! Separei a conversa do lançamento.",
    });
    for (const text of [FIRST, "Coloquei as próximas entregas no Doc."])
      await post(`/api/books/${room}/post`, { thread, text });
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
    await fixture.step(`phone room bar: ${theme}`, async () => {
      await page.goto(`${base}/`);
      const tabs = page.locator("[data-phone-tabs]");
      await tabs.locator('[data-phone-tab="rooms"]').click();
      await expect(page.locator(`[data-home-chat="${quiet}"]`)).toBeVisible();
      await page.locator(`[data-home-chat="${room}"]`).click();
      await expect(row).toBeVisible();
      await shot(page, "room");
      await row.click();
      await expect(list).toHaveCount(0);
      await expect(page.getByText(FIRST).first()).toBeVisible();
      await shot(page, "thread");
      await item("doc").click();
      await expect(page.locator("[data-document]")).toContainText(
        "Conferir as métricas do dia",
      );
      await shot(page, "doc");
      await item("chat").click();
      await item("mais").click();
      await expect(page.locator("[data-phone-mais-sheet]")).toBeVisible();
      await shot(page, "mais");
    });
    await context.close();
  }
}
