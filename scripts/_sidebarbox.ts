import { chromium, type Page } from "playwright";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
const base = "http://127.0.0.1:8797";
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const out = join(".screens", args[args.indexOf("--name") + 1]!);
await mkdir(out, { recursive: true });
async function commands(page: Page, room: string, list: object[]) {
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
        const { t, ...params } = command as { t: string };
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
    { room, list },
  );
}
/** --sidebar-box: the threads sidebar as a box under the top bar (Pamela, deco.chat b1e9be13fb69 thread a2bc8406, mock
 *  "sidebar-box-interativo", msg 11355). Two rooms with an icon each and no color picked: "Lançamento loja" (pink to
 *  blue, its color sent with the upload as the web's dialog does) and "Aluguéis" (green, no color sent: the page
 *  works it out). Each has threads opened by Ana (you), Bia and Caio. At 1440 px, light and dark: a room's thread
 *  (the box open), the same with the box closed (◫ in the top bar), and the Inbox with a room's thread beside its
 *  list. The run fails (not with `--before`) if the room's name shows in the box, if the top bar's pill does not name
 *  the place in the room's color, if a thread row has not the 50/50 icon, if ◫ is not in the box's top row with the
 *  box open or in the top bar with it closed, or if the Inbox's bar is not "Inbox › room › thread". */
async function sidebarBoxScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const before = flag("before");
  const tag = before ? "before" : "after";
  const check = (ok: boolean, what: string) => {
    if (!ok && !before) throw new Error(`--sidebar-box: ${what}`);
  };
  const me = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const domain = me.split("@")[1] ?? "";
  // Local D1 is busy now and then while the dev server writes: try again.
  const sql = async (command: string) => {
    for (let attempt = 0; ; attempt++) {
      try {
        await $`bunx wrangler d1 execute chat --local --command ${command}`.quiet();
        return;
      } catch (error) {
        if (attempt >= 4) throw error;
        await new Promise((ok) => setTimeout(ok, 1500));
      }
    }
  };
  const people = [
    ["bia", "Bia de Teste"],
    ["caio", "Caio de Teste"],
  ].map(([user, name]) => ({ email: `${user}@${domain}`, name: name! }));
  for (const person of people)
    await sql(
      `INSERT OR IGNORE INTO users (email, name) VALUES ('${person.email}', '${person.name}')`,
    );
  // A gradient icon as PNG bytes, drawn by the browser.
  const painter = await browser.newPage();
  const png = async (stops: string[]) =>
    Buffer.from(
      await painter.evaluate(async (stops) => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 128;
        const context = canvas.getContext("2d")!;
        const fill = context.createLinearGradient(0, 0, 128, 128);
        stops.forEach((color, index) =>
          fill.addColorStop(index / (stops.length - 1), color),
        );
        context.fillStyle = fill;
        context.fillRect(0, 0, 128, 128);
        const blob = await new Promise<Blob>((ok) =>
          canvas.toBlob((b) => ok(b!), "image/png"),
        );
        return [...new Uint8Array(await blob.arrayBuffer())];
      }, stops),
    );
  async function room(
    title: string,
    stops: string[],
    iconTint: string | null,
    threads: { title: string; by: string; text: string }[],
  ) {
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title }),
    });
    if (!made.ok) throw new Error(`create room: ${made.status}`);
    const { id } = (await made.json()) as { id: string };
    const icon = await fetch(`${base}/api/books/${id}/icon`, {
      method: "POST",
      headers: {
        "content-type": "image/png",
        origin: base,
        ...(iconTint && !before ? { "x-icon-tint": iconTint } : {}),
      },
      body: await png(stops),
    });
    if (!icon.ok) throw new Error(`room icon: ${icon.status}`);
    for (const person of people)
      await sql(
        `INSERT OR IGNORE INTO members (book_id, email) VALUES ('${id}', '${person.email}')`,
      );
    const ids: string[] = [];
    for (const thread of threads) {
      const page = await browser.newPage();
      await page.goto(
        `${base}/api/dev/as?email=${encodeURIComponent(thread.by)}`,
      );
      await page.goto(`${base}/b/${id}`, { waitUntil: "load" });
      const epic = crypto.randomUUID().slice(0, 8);
      await commands(page, id, [
        { t: "epic", title: thread.title, id: epic },
        { t: "msg", thread: epic, text: thread.text, client_id: crypto.randomUUID() },
      ]);
      await page.close();
      ids.push(epic);
    }
    // Back to the test person, who answers in each thread, so the Inbox lists it.
    const back = await browser.newPage();
    await back.goto(`${base}/api/dev/as?email=${encodeURIComponent(me)}`);
    await back.goto(`${base}/b/${id}`, { waitUntil: "load" });
    await commands(
      back,
      id,
      ids.map((thread) => ({
        t: "msg",
        thread,
        text: "Beleza, vou olhando.",
        client_id: crypto.randomUUID(),
      })),
    );
    await back.close();
    return { id, title, ids };
  }
  const [bia, caio] = people as [(typeof people)[0], (typeof people)[0]];
  const loja = await room(
    "Lançamento loja",
    ["#f472b6", "#a78bfa", "#38bdf8"],
    "purple",
    [
      { title: "Frete grátis na Black Friday", by: caio.email, text: "Fechado em R$ 199." },
      { title: "Domínio", by: me, text: "Comprei o domínio." },
      { title: "Site novo", by: bia.email, text: "Subi a home nova no preview." },
    ],
  );
  const alug = await room("Aluguéis", ["#16a34a", "#22c55e", "#facc15"], null, [
    { title: "Contrato do galpão", by: caio.email, text: "Falta a sua assinatura." },
  ]);
  await painter.close();
  const site = loja.ids[2]!;
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
      locale: "pt-BR",
    });
    await context.addCookies([{ name: "vb_lang", value: "pt", url: base }]);
    const page = await context.newPage();
    const shot = async (file: string) => {
      await page.mouse.move(720, 890);
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    // A room's thread, the box open.
    await page.goto(`${base}/b/${loja.id}?t=${site}`, { waitUntil: "load" });
    const box = page.locator("aside[data-room-sidebar]");
    // Todas: every thread of the room, not only the ones for you.
    const all = async () => {
      await box.locator("[data-list-pill=all]").click();
      await box.locator("[data-inbox-row]").first().waitFor();
    };
    await all();
    if (!before) {
      await page.locator("[data-room-header] [data-place-pill]").waitFor();
      check(
        (await box.locator("[data-place-name]").count()) === 0,
        "the room's name is in the box",
      );
      check(
        (await page.locator("[data-room-header] [data-place-pill]").textContent())?.trim() ===
          loja.title,
        "the top bar's pill does not name the room",
      );
      check(
        (await page
          .locator("[data-room-header] [data-place-pill]")
          .getAttribute("data-place-tint")) === "purple",
        "the room's color is not the one sent with its icon",
      );
      check(
        (await box.locator("[data-list-top-bar] [data-threads-close]").count()) === 1,
        "◫ is not in the box's top row",
      );
      check(
        (await page.locator("[data-room-header] [data-threads-toggle]").count()) === 0,
        "◫ is in the top bar with the box open",
      );
      const rows = await box.locator("[data-inbox-row]").count();
      check(
        (await box.locator("[data-inbox-row] [data-row-icon=thread]").count()) === rows,
        "a room's thread row has not the 50/50 icon",
      );
    }
    await shot(`sidebar-box-room-${tag}-${scheme}-1440.png`);
    // The box closed: ◫ at the start of the top bar.
    await page.keyboard.press("ControlOrMeta+Backslash");
    await page.waitForTimeout(400);
    if (!before)
      check(
        (await page.locator("[data-room-header] [data-threads-toggle]:visible").count()) === 1,
        "◫ is not in the top bar with the box closed",
      );
    await shot(`sidebar-box-closed-${tag}-${scheme}-1440.png`);
    // ◫ in the top bar opens it again.
    await page.locator("[data-room-header] [data-threads-toggle]").click();
    await page.mouse.move(720, 890);
    await page.waitForTimeout(400);
    // The other room, its color from its icon in the page.
    await page.goto(`${base}/b/${alug.id}?t=${alug.ids[0]}`, { waitUntil: "load" });
    await all();
    if (!before) {
      await page
        .locator("[data-room-header] [data-place-pill][data-place-tint=green]")
        .waitFor({ timeout: 5000 })
        .catch(() => check(false, "Aluguéis is not green from its icon"));
    }
    await shot(`sidebar-box-green-${tag}-${scheme}-1440.png`);
    // The Inbox, a room's thread beside its list.
    await page.goto(`${base}/`, { waitUntil: "load" });
    await page.waitForURL(/\/b\/si[0-9a-f]{20}/);
    const list = page.locator("[data-home-sidebar]:visible");
    const row = list.locator(`[data-thread-inbox-row="${loja.id}/${site}"]`);
    await row.waitFor();
    await row.click();
    await page.waitForTimeout(800);
    if (!before) {
      const bar = page.locator("[data-room-header]:visible").first();
      const words = (await bar.locator("[data-room-bar-title]").innerText())
        .replace(/\s+/g, " ")
        .trim();
      check(
        (await bar.locator("[data-place-pill]").textContent())?.trim() === "Inbox" &&
          words.includes(loja.title) &&
          words.includes("Site novo"),
        `the Inbox's bar is not "Inbox › room › thread": ${words}`,
      );
      check(
        (await list.locator("[data-thread-inbox-row] [data-row-icon=thread]").count()) > 0,
        "the Inbox's thread rows have not the 50/50 icon",
      );
    }
    await shot(`sidebar-box-inbox-${tag}-${scheme}-1440.png`);
    await context.close();
  }
}


const browser = await chromium.launch();
const origNewPage = browser.newPage.bind(browser);
const origNewContext = browser.newContext.bind(browser);
(browser as any).newPage = async (...a: any[]) => { const p = await origNewPage(...a); p.setDefaultTimeout(120000); p.setDefaultNavigationTimeout(120000); return p; };
(browser as any).newContext = async (...a: any[]) => { const c = await origNewContext(...a); c.setDefaultTimeout(120000); c.setDefaultNavigationTimeout(120000); return c; };
const shots: string[] = [];
try { await sidebarBoxScreens(browser, shots); } finally { await browser.close(); }
console.log(shots.join("\n"));
