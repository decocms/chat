// Temporary, this branch only: #app and #doc links on a phone, with the phone_bar flag off and on.
import { $ } from "bun";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { chromium, type Page } from "playwright";
import { connectTestAgent } from "./test-agent";
const evidence = process.env.TEST_OUTPUT_DIR!, base = "http://127.0.0.1:8797";
await mkdir(evidence, { recursive: true });
let failed = 0;
for (const flag of ["off", "on"]) {
  await writeFile(".dev.vars", `DEV_EMAIL=ana@example.test\nSESSION_SECRET=${"x".repeat(64)}\nDECISION_API=http://127.0.0.1:8898/api/alpha/decisions\nPHONE_BOTTOM_BAR=${flag}\n`);
  const log = Bun.file(`${evidence}/dev-${flag}.log`);
  const dev = Bun.spawn(["bun", "run", "dev"], { stdout: log, stderr: log });
  for (let i = 0; i < 90; i++) {
    if (await fetch(base + "/api/me").then((r) => r.ok, () => false)) break;
    await Bun.sleep(2000);
  }
  const me = (await (await fetch(base + "/api/me")).json()) as { email: string; flags?: { phone_bar?: boolean } };
  const check = (name: string, ok: boolean, more = "") => { if (!ok) failed++; console.log("PROBE", ok ? "ok  " : "FAIL", flag, name, more); };
  check("the flag", !!me.flags?.phone_bar === (flag === "on"));
  const browser = await chromium.launch();
  try {
    const tool = await connectTestAgent(base, me.email, "Claude Code (test)");
    const make = async (title: string) => { const { room_id } = (await tool("create_room", { title })) as { room_id: string }; await tool.switchOn(room_id); return room_id; };
    const room = await make("Sala do painel"), other = await make("Outra sala");
    const answers = Bun.serve({ port: 8898, hostname: "127.0.0.1", fetch: async (request) => {
      const body = (await request.json()) as { questions?: Record<string, unknown> };
      return Response.json({ answers: Object.fromEntries(Object.keys(body.questions ?? {}).map((key) => [key, { noul: 0 }])), usage: { cost: 0 } });
    } });
    await tool("upload_file", { room_id: room, filename: "apps/painel.html", content_type: "text/html", text: "<!doctype html><html><body><b>Painel</b></body></html>", message: "Painel pronto." });
    answers.stop(true);
    await tool("post", { room_id: other, text: `O painel: [abrir o painel](${base}/b/${room}#app:room/painel)` });
    const context = async () => browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "pt-BR" });
    const shown = { app: (page: Page) => page.locator("[data-app-bar] [data-app-share]"), doc: (page: Page) => page.getByText("Escreva pra que serve esta sala") };
    const visible = async (page: Page, pane: "app" | "doc", want: boolean) => {
      const at = Date.now();
      for (;;) {
        const now = await shown[pane](page).first().click({ trial: true, timeout: 700 }).then(() => true, () => false);
        if (now === want) return true;
        if (Date.now() - at > 15000) return false;
        await page.waitForTimeout(300);
      }
    };
    const message = async (page: Page) => page.getByText("Painel pronto.").first().click({ trial: true, timeout: 15000 }).then(() => true, () => false);
    for (const pane of ["app", "doc"] as const) {
      const ctx = await context(), page = await ctx.newPage(), errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const shot = (step: string) => page.screenshot({ path: `${evidence}/${flag}-${pane}-${step}.png` });
      await page.goto(base + "/", { waitUntil: "networkidle" }); // the flag is remembered, and Back has a page to go to
      await page.goto(`${base}/b/${room}${pane === "app" ? "#app:room/painel" : "#doc"}`, { waitUntil: "networkidle" });
      check(`${pane}: the link opens it`, await visible(page, pane, true)); await page.waitForTimeout(600); await shot("open");
      const length = await page.evaluate(() => history.length);
      await page.reload({ waitUntil: "networkidle" });
      check(`${pane}: a reload keeps it`, await visible(page, pane, true)); await page.waitForTimeout(600); await shot("reload");
      check(`${pane}: a reload adds no entry`, (await page.evaluate(() => history.length)) === length);
      await page.evaluate(() => history.back());
      check(`${pane}: Back closes it`, await visible(page, pane, false));
      check(`${pane}: Back shows the chat`, (await message(page)) && page.url().includes(room)); await page.waitForTimeout(600); await shot("back");
      await page.evaluate(() => history.back());
      check(`${pane}: Back again leaves the room`, await page.waitForURL((url) => url.pathname === "/", { timeout: 15000 }).then(() => true, () => false), page.url());
      check(`${pane}: no page errors`, !errors.length, errors.join(" | "));
      await ctx.close();
    }
    {
      const ctx = await context(), page = await ctx.newPage();
      await page.goto(base + "/", { waitUntil: "networkidle" });
      await page.goto(`${base}/b/${other}`, { waitUntil: "networkidle" });
      await page.locator('a[href*="#app:"]').first().click({ timeout: 15000 }).catch((e) => console.log("PROBE note", String(e).split("\n")[0]));
      const target = ctx.pages().at(-1)!;
      check("from another room: the link opens the app", await visible(target, "app", true), `tabs ${ctx.pages().length} ${target.url()}`); await target.screenshot({ path: `${evidence}/${flag}-other-open.png` });
      if (target === page) {
        await page.evaluate(() => history.back());
        check("from another room: Back closes the app", await visible(page, "app", false));
        await page.evaluate(() => history.back());
        check("from another room: Back again goes to that room", await page.waitForURL((url) => url.pathname.includes(other), { timeout: 15000 }).then(() => true, () => false), page.url());
      }
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      check("a room with no such link opens on the chat", (await message(page)) && (await visible(page, "app", false))); await page.screenshot({ path: `${evidence}/${flag}-plain.png` });
      await ctx.close();
    }
  } catch (error) { failed++; console.log("PROBE FAIL", flag, String(error).split("\n").slice(0, 4).join(" ")); }
  await browser.close();
  await $`pkill -f wrangler`.nothrow().quiet(); dev.kill(); await Bun.sleep(4000);
}
await unlink(".dev.vars");
console.log("PROBE END failed", failed);
process.exit(failed ? 1 : 0);
