// The doc canvas end to end (chat-ux chat.doc-canvas) on the local Worker: a real agent (OAuth + MCP) opens a thread's
// canvas (open_canvas) and draws on it (canvas_draw, auto layout), a person sees it live in the Canvas tab, draws a box,
// moves it and undoes; canvas_read and canvas_delete answer. Screens at 1440 and 390 px, light and dark.
//   bun run dev, then: bun scripts/canvas-browser.ts [out dir]
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, type Page } from "@playwright/test";
import * as z from "zod/mini";
import { CreateRoomResult } from "../shared/schemas";
import { testAgent } from "./test-mcp";

const base = process.env.BASE ?? "http://127.0.0.1:8797";
const out = process.argv[2] ?? "dist/canvas-screens";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(String(e)));
const agent = await testAgent(page, base);
const created = await context.request.post(`${base}/api/books`, {
  headers: { origin: base },
  data: { title: "test canvas" },
});
assert(created.ok(), `create room ${created.status()}`);
const roomId = CreateRoomResult.parse(await created.json()).id;
await agent.switchOn(roomId);
const epic = z.object({ epic_id: z.string() }).parse(
  await agent("start_thread", {
    room_id: roomId,
    title: "Planejamento Q1",
    why: "test canvas",
    tasks: ["Desenhar o mapa"],
    backlog: true,
  }),
).epic_id;
await agent("update_doc", {
  room_id: roomId,
  epic_id: epic,
  markdown:
    "# Planejamento Q1\n\n**Agora:** três apostas na mesa. O canvas tem o mapa da conversa.\n",
});
await page.goto(`${base}/b/${roomId}?t=${epic}`);
await page.waitForLoadState("networkidle");

const opened = z
  .object({ ok: z.literal(true), opened_in_tabs: z.number() })
  .parse(await agent("open_canvas", { room_id: roomId, epic_id: epic }));
assert(opened.opened_in_tabs >= 1, "open_canvas reached the open tab");
const pane = page.locator("[data-canvas-pane]");
await pane.waitFor({ state: "visible", timeout: 20_000 });

// Refused: a bad layout, an arrow to nowhere. Nothing is written.
await agent(
  "canvas_draw",
  {
    room_id: roomId,
    epic_id: epic,
    elements: [{ id: "x", type: "arrow", from: "a", to: "nope" }],
  },
  "refusal",
);
await agent(
  "canvas_draw",
  {
    room_id: roomId,
    epic_id: epic,
    layout: "spiral",
    elements: [{ id: "x", type: "rect" }],
  },
  "refusal",
);

const drawn = z.object({ ok: z.literal(true), ids: z.array(z.string()) }).parse(
  await agent("canvas_draw", {
    room_id: roomId,
    epic_id: epic,
    layout: "flow-lr",
    elements: [
      { id: "a", type: "rect", text: "Onboarding\nguiado pelo agent" },
      { id: "b", type: "rect", text: "Canvas\njunto ao doc" },
      { id: "c", type: "rect", text: "Inbox\ninteligente" },
      { id: "g", type: "ellipse", text: "Meta Q1:\nativação" },
      { id: "d", type: "rect", text: "Decidir a ordem", color: "blue" },
      { id: "a1", type: "arrow", from: "a", to: "g" },
      { id: "a2", type: "arrow", from: "b", to: "g" },
      { id: "a3", type: "arrow", from: "c", to: "g" },
      { id: "a4", type: "arrow", from: "g", to: "d" },
    ],
  }),
);
assert.equal(drawn.ids.length, 9);
await agent("canvas_draw", {
  room_id: roomId,
  epic_id: epic,
  elements: [
    {
      id: "t0",
      type: "text",
      text: "Reunião · Planejamento Q1",
      size: 20,
      x: 0,
      y: -80,
    },
  ],
});
// Live: the shapes arrive in the open tab without a reload.
await page
  .locator("[data-canvas-board] [data-id='g']")
  .waitFor({ timeout: 10_000 });
await page.getByRole("button", { name: /Ver tudo|Fit all/ }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/desktop-light.png` });

// A person draws a box, moves the agent's group with a marquee, undoes the move.
const svg = page.locator("[data-canvas-board]");
const r = (await svg.boundingBox())!;
await page.locator("[data-canvas-tool='rect']").click();
await page.mouse.move(r.x + r.width - 260, r.y + r.height - 220);
await page.mouse.down();
await page.mouse.move(r.x + r.width - 120, r.y + r.height - 150, { steps: 5 });
await page.mouse.up();
const read = z
  .object({
    ok: z.literal(true),
    elements: z.array(
      z.object({ id: z.string(), x: z.number(), by: z.string() }),
    ),
  })
  .parse(await agent("canvas_read", { room_id: roomId, epic_id: epic }));
const mine = read.elements.filter((e) => e.id.startsWith("p"));
assert.equal(mine.length, 1, "the person's box reached the DocRoom");
const before = read.elements.find((e) => e.id === "a")!.x;
// The board redraws its nodes each frame: read a shape's box in one step.
const boxOf = (id: string) =>
  page.evaluate((id) => {
    const r = document
      .querySelector(`[data-canvas-board] [data-id='${id}']`)!
      .getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }, id);
const a = await boxOf("a");
await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
await page.mouse.down();
await page.mouse.move(a.x + a.width / 2 + 80, a.y + a.height / 2 + 40, {
  steps: 6,
});
await page.mouse.up();
await page.waitForTimeout(300);
const moved = z
  .object({ elements: z.array(z.object({ id: z.string(), x: z.number() })) })
  .parse(await agent("canvas_read", { room_id: roomId, epic_id: epic }));
assert.notEqual(
  moved.elements.find((e) => e.id === "a")!.x,
  before,
  "the move synced",
);
await svg.focus();
await page.keyboard.press(
  process.platform === "darwin" ? "Meta+z" : "Control+z",
);
await page.waitForTimeout(300);
const undone = z
  .object({ elements: z.array(z.object({ id: z.string(), x: z.number() })) })
  .parse(await agent("canvas_read", { room_id: roomId, epic_id: epic }));
assert.equal(
  undone.elements.find((e) => e.id === "a")!.x,
  before,
  "undo put it back",
);

// Text: the text tool, a click, typing, Esc.
await page.locator("[data-canvas-tool='text']").click();
await page.mouse.click(r.x + 40, r.y + r.height - 120);
// The editor takes the focus right after the click's own default action.
await page.waitForFunction(
  () => document.activeElement?.tagName === "TEXTAREA",
);
await page.keyboard.type("Nota do Valls");
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
const texts = z
  .object({
    elements: z.array(
      z.object({ type: z.string(), text: z.optional(z.string()) }),
    ),
  })
  .parse(await agent("canvas_read", { room_id: roomId, epic_id: epic }));
assert(
  texts.elements.some((e) => e.type === "text" && e.text === "Nota do Valls"),
  "typed text reached the DocRoom",
);

// Group selection: a marquee around the three boxes on the left.
const boxes = [await boxOf("a"), await boxOf("c")];
await page.locator("[data-canvas-tool='select']").click();
await page.mouse.move(boxes[0]!.x - 20, boxes[0]!.y - 20);
await page.mouse.down();
await page.mouse.move(
  boxes[1]!.x + boxes[1]!.width + 20,
  boxes[1]!.y + boxes[1]!.height + 20,
  { steps: 6 },
);
await page.mouse.up();
await page.screenshot({ path: `${out}/desktop-light-selected.png` });

await page.emulateMedia({ colorScheme: "dark" });
await page.evaluate(() => {
  document.documentElement.classList.add("dark");
  document.documentElement.dataset.theme = "dark";
});
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/desktop-dark.png` });

const deleted = z
  .object({ ok: z.literal(true), deleted: z.array(z.string()) })
  .parse(
    await agent("canvas_delete", {
      room_id: roomId,
      epic_id: epic,
      ids: ["d"],
    }),
  );
assert.deepEqual(deleted.deleted.sort(), ["a4", "d"]);

// Phone: the same thread, the Canvas tab.
const phone = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  storageState: await context.storageState(),
});
const p2 = await phone.newPage();
p2.on("pageerror", (e) => errors.push(String(e)));
for (const theme of ["light", "dark"] as const) {
  await p2.emulateMedia({ colorScheme: theme });
  await p2.goto(`${base}/b/${roomId}?t=${epic}`);
  await p2.waitForLoadState("networkidle");
  await agent("open_canvas", { room_id: roomId, epic_id: epic });
  await p2
    .locator("[data-canvas-board] [data-id='g']")
    .waitFor({ timeout: 20_000 });
  if (theme === "dark")
    await p2.evaluate(() => {
      document.documentElement.classList.add("dark");
      document.documentElement.dataset.theme = "dark";
    });
  await p2.getByRole("button", { name: /Ver tudo|Fit all/ }).click();
  await p2.waitForTimeout(400);
  await p2.screenshot({ path: `${out}/phone-${theme}.png` });
}
await browser.close();
assert.deepEqual(errors, [], `page errors: ${errors.join("\n")}`);
console.info(
  `canvas-browser: ok · room ${roomId} · thread ${epic} · screens in ${out}`,
);
