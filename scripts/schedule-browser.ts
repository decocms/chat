// "Programar envio", in real Chromium against a real loopback Worker (DEV_EMAIL). CI runs it with the design-system
// suite (`bun scripts/application-ci.ts --suite design-system`, job browser-ui). The room, its alarm and the message are
// the real ones: a time some seconds ahead is set with the same room command that the app sends.
//
// Cases:
//  a  the server's rules (scripts/scheduled-messages.test.ts) and the times (scripts/schedule-times.test.ts)
//  b  write, + menu, a quick time: the box empties, the row says when; the other person has nothing
//  c  the keyboard: the times, Esc back to the menu, arrows; the picker by its keys, a past hour is refused
//  d  the list: edit the text (a mention too), change the time, cancel and undo, send now
//  e  the time comes with the page closed: one message, the same as any other; an agent's read_room has it only then
//  f  two tabs: a change in one shows in the other; a change that is too late says so
//  g  out of the room: not sent, the text is there to copy; back in: "1 não enviada", and it goes
//  h  what cannot wait: a file, an empty box
//  i  every state of the approved mock, on a phone and a computer, light and dark, with no accessibility violations
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import {
  chromium,
  expect as baseExpect,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import type { RoomCommand } from "../shared/commands";
import { testAgent } from "./test-mcp";

const expect = baseExpect.configure({ timeout: 20_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-schedule";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const pageErrors: string[] = [];
const results: Record<
  string,
  { ok: boolean; error?: string; detail?: unknown }
> = {};
const DESKTOP: BrowserContextOptions = {
    viewport: { width: 1440, height: 900 },
  },
  PHONE: BrowserContextOptions = {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  };
const TEXT =
  "Bom dia! A página nova do catálogo está no ar. Conseguem olhar até o almoço?";

async function person(email: string, look: BrowserContextOptions = DESKTOP) {
  const context = await browser.newContext({
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    permissions: ["clipboard-read", "clipboard-write"],
    ...look,
  });
  context.setDefaultTimeout(20_000);
  await context.addCookies([{ name: "vb_lang", value: "pt", url: base }]);
  const page = await context.newPage();
  watch(page, email);
  await page.goto(`${base}/api/dev/as?email=${encodeURIComponent(email)}`);
  return page;
}
function watch(page: Page, email: string) {
  page.on("dialog", (dialog) => void dialog.accept());
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
    console.log(`page error (${email}): ${error.stack ?? error.message}`);
  });
}
const send = (page: Page, path: string, method: string, body?: unknown) =>
  page.evaluate(
    async ([to, how, json]) => {
      const answer = await fetch(to as string, {
        method: how as string,
        headers: { "content-type": "application/json" },
        ...(json === undefined ? {} : { body: JSON.stringify(json) }),
      });
      return answer.text();
    },
    [path, method, body] as const,
  );
const post = (page: Page, path: string, body: unknown) =>
  send(page, path, "POST", body);
/** One room command, as the app sends it. */
const command = async (page: Page, room: string, command: RoomCommand) =>
  JSON.parse(
    await post(page, "/api/rpc", {
      jsonrpc: "2.0",
      id: 1,
      method: "room.command",
      params: { room, command },
    }),
  ) as {
    result?: {
      events: { t: string; items?: { id: string; state: string }[] }[];
    };
    error?: { message: string };
  };
const soon = (page: Page, room: string, text: string, ms: number) =>
  command(page, room, {
    t: "schedule.add",
    id: crypto.randomUUID(),
    thread: "main",
    text,
    at: Date.now() + ms,
    sent_via: "web",
  });
const textarea = (page: Page) =>
    page.locator("[data-composer] textarea").first(),
  row = (page: Page) => page.locator("[data-composer] [data-composer-slot]"),
  sheet = (page: Page) => page.locator("[data-schedule-dialog]"),
  items = (page: Page) => sheet(page).locator("[data-scheduled]"),
  message = (page: Page, text: string) =>
    page.locator("[data-chat-message]").filter({ hasText: text });
async function open(page: Page, id: string) {
  await page.goto(`${base}/b/${id}`);
  // A phone opens a room on its list of threads.
  if (
    !(await textarea(page)
      .isVisible()
      .catch(() => false))
  )
    await page.waitForTimeout(1000);
  if (!(await textarea(page).isVisible())) {
    const chat = page.getByRole("button", { name: "Chat", exact: true });
    if (await chat.count()) await chat.first().click();
  }
  await expect(textarea(page)).toBeVisible();
  await page.waitForTimeout(500);
  if (await page.getByRole("dialog").count()) {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
}
/** "Ver". The slot takes no press for 400 ms after its row changed. */
async function see(page: Page) {
  await page.waitForTimeout(600);
  await row(page).getByRole("button", { name: "Ver" }).click();
  await expect(sheet(page)).toBeVisible();
}
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${output}/${name}.png` });
async function run(
  name: string,
  page: Page | null,
  fn: () => Promise<unknown>,
) {
  try {
    const detail = await fn();
    results[name] = { ok: true, ...(detail ? { detail } : {}) };
    console.log(`PASS ${name}`);
  } catch (error) {
    results[name] = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
    console.log(`FAIL ${name}: ${results[name].error}`);
    if (page) await shot(page, `failed-${name}`).catch(() => {});
  }
}

try {
  await run("a-rules", null, async () => {
    const test = Bun.spawn(
      [
        process.execPath,
        "test",
        join(import.meta.dir, "scheduled-messages.test.ts"),
        join(import.meta.dir, "schedule-times.test.ts"),
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    const said = await new Response(test.stderr).text();
    assert.equal(await test.exited, 0, said.slice(-4000));
    return said.trim().split("\n").slice(-4).join(" ");
  });
  const ana = await person("ana@example.com"),
    bia = await person("bia@example.com");
  /** Bia's room, with Ana in it: an owner cannot be taken out. */
  const newRoom = async (title: string) => {
    const id = JSON.parse(await post(bia, "/api/books", { title }))
      .id as string;
    assert(id, "no room");
    await invite(id);
    return id;
  };
  const invite = async (id: string) => {
    await post(bia, `/api/books/${id}/members`, { email: "ana@example.com" });
    await post(ana, `/api/books/${id}/invite`, { yes: true });
  };
  const room = await newRoom("Catálogo de verão");

  await run("b-quick-time", ana, async () => {
    await open(ana, room);
    await open(bia, room);
    await textarea(ana).fill(TEXT);
    await ana.locator("[data-composer-more]").click();
    const last = ana.getByRole("menuitem").last();
    await expect(last).toHaveText(/Programar envio/);
    await last.click();
    await expect(ana.locator("[data-schedule-zone]")).toHaveText(
      "Horário de Brasília",
    );
    await ana.getByRole("menuitem", { name: /Amanhã/ }).click();
    await expect(textarea(ana)).toHaveValue("");
    await expect(textarea(ana)).toBeFocused();
    await expect(row(ana)).toContainText("1 programada");
    await expect(row(ana)).toContainText("Envia amanhã, 09:00");
    await expect(ana.getByRole("menu")).toHaveCount(0);
    // A reload keeps it; the other person has nothing, on screen or from the server.
    await open(ana, room);
    await expect(row(ana)).toContainText("Envia amanhã, 09:00");
    await expect(row(bia)).toHaveCount(0);
    const hers = await command(bia, room, { t: "schedule.list" });
    assert.deepEqual(
      hers.result?.events.map((event) => event.items),
      [[]],
    );
    const state = await post(bia, "/api/rpc", {
      jsonrpc: "2.0",
      id: 1,
      method: "room.get",
      params: { room },
    });
    assert(!state.includes("catálogo está"), "it is in the other's room");
  });

  await run("c-keyboard-and-picker", ana, async () => {
    await textarea(ana).fill("pelo teclado");
    await ana.locator("[data-composer-more]").focus();
    await ana.keyboard.press("Enter");
    await ana.keyboard.press("End");
    const last = ana.getByRole("menuitem").last();
    await expect(last).toBeFocused();
    await ana.keyboard.press("Enter");
    await expect(ana.locator("[data-schedule-at]").first()).toBeFocused();
    await ana.keyboard.press("Escape");
    await expect(last).toBeFocused();
    await expect(last).toHaveText(/Programar envio/);
    await ana.keyboard.press("Enter");
    await ana.keyboard.press("End");
    await expect(ana.locator("[data-schedule-custom]")).toBeFocused();
    await ana.keyboard.press("Enter");
    // Tomorrow at 09:00, with the focus on the day.
    const confirm = ana.locator("[data-schedule-confirm]");
    await expect(confirm).toHaveText("Programar para amanhã, 09:00");
    await expect(
      ana.locator("[data-schedule-day][aria-pressed=true]"),
    ).toBeFocused();
    await ana.keyboard.press("ArrowUp");
    await ana.locator("[aria-current=date]").click();
    await sheet(ana).locator("input[type=time]").fill("00:00");
    await expect(ana.locator("[data-schedule-note]")).toHaveText(
      "Esse horário já passou",
    );
    await expect(confirm).toBeDisabled();
    // A week from today, by the keys, confirmed in the time field.
    await ana.locator("[aria-current=date]").focus();
    await ana.keyboard.press("ArrowDown");
    await expect(
      ana.locator("[data-schedule-day][aria-pressed=true]"),
    ).toBeFocused();
    await sheet(ana).locator("input[type=time]").fill("14:30");
    await expect(confirm).toHaveText(/^Programar para .+, 14:30$/);
    await sheet(ana).locator("input[type=time]").press("Enter");
    await expect(sheet(ana)).toHaveCount(0);
    await expect(textarea(ana)).toHaveValue("");
    await expect(row(ana)).toContainText("2 programadas");
    await expect(row(ana)).toContainText("Próxima: amanhã, 09:00");
  });

  await run("d-list", ana, async () => {
    // An empty box: the menu opens the list.
    await ana.locator("[data-composer-more]").click();
    await ana.getByRole("menuitem", { name: "Ver programadas" }).click();
    await expect(items(ana)).toHaveCount(2);
    const first = items(ana).first();
    await first.locator("[data-scheduled-edit]").click();
    const field = first.locator("textarea");
    await expect(field).toBeFocused();
    await field.fill("");
    await expect(first.locator("[data-scheduled-save]")).toBeDisabled();
    await field.fill("não é isto");
    await ana.keyboard.press("Escape");
    await expect(first).toContainText("catálogo está no ar");
    await first.locator("[data-scheduled-edit]").click();
    await field.fill(`${TEXT} @bia`);
    await ana.keyboard.press("Control+Enter");
    await expect(first.locator("[data-scheduled-edit]")).toContainText(
      "o almoço? @bia",
    );
    // A new time: the picker goes back to the list.
    await first.locator("[data-scheduled-time]").click();
    await sheet(ana).locator("input[type=time]").fill("10:15");
    await ana.locator("[data-schedule-confirm]").click();
    await expect(
      items(ana).first().locator("[data-scheduled-time]"),
    ).toHaveText("Amanhã, 10:15");
    await items(ana).nth(1).locator("[data-scheduled-cancel]").click();
    await expect(items(ana).nth(1)).toHaveAttribute("data-state", "cancelled");
    await expect(ana.locator("[data-scheduled-undo]")).toBeFocused();
    await ana.keyboard.press("Enter");
    await expect(items(ana).nth(1)).toContainText("pelo teclado");
    await items(ana).nth(1).locator("[data-scheduled-cancel]").click();
    await ana.keyboard.press("Escape");
    await expect(row(ana)).toContainText("Cancelada");
    await expect(row(ana)).toContainText("1 programada");
    // Send now: it is a message like any other, and the mention is one.
    await see(ana);
    await items(ana).first().locator("[data-scheduled-send]").click();
    await expect(sheet(ana)).toHaveCount(0);
    await expect(row(ana)).toHaveCount(0);
    await expect(message(ana, "catálogo está no ar")).toHaveCount(1);
    await expect(message(bia, "catálogo está no ar")).toHaveCount(1);
    await expect(
      message(bia, "catálogo está no ar").getByText("@", { exact: false }),
    ).not.toHaveCount(0);
  });

  await run("e-page-closed", bia, async () => {
    const agent = await testAgent(ana, base);
    await agent.switchOn(room);
    const read = async () =>
      JSON.stringify(await agent("read_room", { room_id: room }));
    await soon(ana, room, "enviada com a aba fechada", 12_000);
    await ana.goto("about:blank");
    assert(!(await read()).includes("aba fechada"), "read_room has it before");
    await expect(message(bia, "aba fechada")).toHaveCount(1);
    await bia.waitForTimeout(3_000);
    await expect(message(bia, "aba fechada")).toHaveCount(1);
    assert((await read()).includes("aba fechada"), "read_room has it after");
    await open(ana, room);
    await expect(message(ana, "aba fechada")).toHaveCount(1);
    await expect(row(ana)).toHaveCount(0);
  });

  await run("f-two-tabs", ana, async () => {
    const other = await ana.context().newPage();
    watch(other, "ana (2)");
    await open(other, room);
    await textarea(ana).fill("em duas abas");
    await ana.locator("[data-composer-more]").click();
    await ana.locator("[data-composer-schedule]").click();
    await ana.getByRole("menuitem", { name: /Amanhã/ }).click();
    await expect(row(other)).toContainText("1 programada");
    // The list of this tab is old: the room says that the message is out, and the list is read again.
    await see(ana);
    await expect(items(ana)).toHaveCount(1);
    await ana.route("**/api/rpc", (route) =>
      route.request().postData()?.includes("schedule.list")
        ? route.abort()
        : route.continue(),
    );
    await see(other);
    await items(other).first().locator("[data-scheduled-send]").click();
    await expect(message(bia, "em duas abas")).toHaveCount(1);
    await items(ana).first().locator("[data-scheduled-cancel]").click();
    await expect(ana.locator("[data-schedule-problem]")).toHaveText(
      "Essa mensagem já foi enviada.",
    );
    await ana.unroute("**/api/rpc");
    await ana.keyboard.press("Escape");
    await other.close();
    await expect(message(bia, "em duas abas")).toHaveCount(1);
  });

  await run("g-out-and-back", ana, async () => {
    const lost = await newRoom("Sala perdida");
    await open(ana, lost);
    await soon(ana, lost, "fiquei de fora", 8_000);
    await send(
      bia,
      `/api/books/${lost}/members/${encodeURIComponent("ana@example.com")}`,
      "DELETE",
    );
    await expect(ana.getByText("Você foi removido desta sala.")).toBeVisible();
    await ana.waitForTimeout(9_000);
    // To the room inside the app, then by its link (the access page): both have the text.
    await open(ana, room);
    await ana.evaluate((id) => {
      const link = document.createElement("a");
      link.href = `/b/${id}`;
      link.setAttribute("data-nav", "");
      document.querySelector("main, [data-app-shell]")!.append(link);
      link.click();
      link.remove();
    }, lost);
    await expect(ana.locator("[data-room-status]")).toContainText(
      "fiquei de fora",
    );
    await shot(ana, "g-lost-in-the-app");
    await ana.goto(`${base}/b/${lost}`);
    await expect(ana.getByText("Pedir acesso")).toBeVisible();
    const card = ana.locator("[data-schedule-unsent]");
    await expect(card).toContainText("Mensagem programada não enviada");
    await expect(card).toContainText("fiquei de fora");
    await card.getByRole("button", { name: "Copiar texto" }).click();
    await expect(card.getByRole("button")).toHaveText("Copiado");
    assert.equal(
      await ana.evaluate(() => navigator.clipboard.readText()),
      "fiquei de fora",
    );
    await open(bia, lost);
    await expect(message(bia, "fiquei de fora")).toHaveCount(0);
    await invite(lost);
    await open(ana, lost);
    await expect(row(ana)).toContainText("1 não enviada");
    await see(ana);
    await expect(ana.locator("[data-scheduled-failed]")).toHaveText(
      "Não enviada",
    );
    await items(ana).first().locator("[data-scheduled-send]").click();
    await expect(message(bia, "fiquei de fora")).toHaveCount(1);
    await expect(row(ana)).toHaveCount(0);
  });

  await run("h-what-cannot-wait", ana, async () => {
    await open(ana, room);
    const item = ana.locator("[data-composer-schedule]");
    await ana.locator("[data-composer-more]").click();
    await expect(item).toHaveAttribute("aria-disabled", "true");
    await expect(item).toContainText("escreva antes");
    // Again on the +: a click opened the menu, so the focus is not in it for Escape.
    await ana.locator("[data-composer-more]").click();
    await expect(item).toHaveCount(0);
    await textarea(ana).fill("com um arquivo");
    await ana.locator('[data-composer] input[type="file"]').setInputFiles({
      name: "nota.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("oi"),
    });
    await expect(
      ana.locator("[data-composer] [data-composer-attachment]"),
    ).toContainText("Pronto");
    await ana.locator("[data-composer-more]").click();
    await expect(item).toContainText("sem anexos por enquanto");
    // A press on it does nothing (Playwright waits for an enabled one without `force`).
    await item.click({ force: true });
    await expect(ana.locator("[data-schedule-at]")).toHaveCount(0);
  });

  // Every state of the approved mock, in each look. Light and dark go together: this job has little time left.
  for (const [device, look] of [
    ["desktop", DESKTOP],
    ["phone", PHONE],
  ] as const)
    await Promise.all(
      (["light", "dark"] as const).map(async (colorScheme) => {
        const at = `${device}-${colorScheme}`;
        const page = await person("ana@example.com", { ...look, colorScheme });
        await run(`i-${at}`, page, async () => {
          const press = (selector: string) => {
            const target = page.locator(selector).first();
            return device === "phone" ? target.tap() : target.click();
          };
          const violations: unknown[] = [];
          const check = async (where: string) => {
            const found = await new AxeBuilder({ page })
              .include(where)
              .analyze();
            violations.push(
              ...found.violations.map((one) => [
                one.id,
                one.nodes.map(
                  (node) =>
                    `${node.html.slice(0, 160)} ${node.any.map((one) => one.message).join()}`,
                ),
              ]),
            );
          };
          const look = async (name: string) => {
            await page.waitForTimeout(450);
            await shot(page, `${at}-${name}`);
          };
          const quiet = await newRoom("Catálogo de verão");
          await command(bia, quiet, {
            t: "msg",
            thread: "main",
            text: "As fotos novas do catálogo chegaram. Falta só a página.",
          });
          await open(page, quiet);
          await press("[data-composer-more]");
          await look("2-menu-empty");
          await check("[data-composer]");
          await press("[data-composer-more]");
          await textarea(page).fill(TEXT);
          await press("[data-composer-more]");
          await look("1-menu");
          await press("[data-composer-schedule]");
          await look("3-times");
          await check("[data-composer]");
          await press("[data-schedule-custom]");
          await expect(sheet(page)).toBeVisible();
          await look("4-custom");
          await check("[data-schedule-dialog]");
          const picker = sheet(page).locator("[data-schedule-picker]");
          const today = picker.locator("[aria-current=date]");
          await expect(
            picker.locator("[data-schedule-day][aria-pressed=true]"),
          ).toBeVisible();
          // At the end of the month, tomorrow is in the next month.
          if ((await today.count()) === 0) {
            const previous = picker.getByRole("button", {
              name: "Mês anterior",
              exact: true,
            });
            await (device === "phone" ? previous.tap() : previous.click());
          }
          await (device === "phone" ? today.tap() : today.click());
          await sheet(page).locator("input[type=time]").fill("00:00");
          await expect(picker.locator("[data-schedule-note]")).toHaveText(
            "Esse horário já passou",
          );
          await expect(
            picker.locator("[data-schedule-confirm]"),
          ).toBeDisabled();
          await look("4b-past");
          await check("[data-schedule-dialog]");
          await page.keyboard.press("Escape");
          await expect(sheet(page)).toHaveCount(0);
          await expect(textarea(page)).toHaveValue(TEXT);
          await press("[data-composer-more]");
          await press("[data-composer-schedule]");
          await press("[data-schedule-at] >> text=Amanhã");
          await expect(row(page)).toContainText("Envia amanhã, 09:00");
          await look("5-scheduled");
          await check("[data-composer]");
          await textarea(page).fill("Lembrete: a reunião é às 10h.");
          await press("[data-composer-more]");
          await press("[data-composer-schedule]");
          await press("[data-schedule-at] >> nth=-1");
          await expect(row(page)).toContainText("2 programadas");
          await look("5b-two");
          await press("[data-composer-slot] [data-slot-action=list]");
          await expect(items(page)).toHaveCount(2);
          await look("6-list");
          await check("[data-schedule-dialog]");
          await press("[data-scheduled] [data-scheduled-edit]");
          await look("7-edit");
          await check("[data-schedule-dialog]");
          await sheet(page)
            .getByRole("button", { name: "Cancelar", exact: true })
            .click();
          await items(page).nth(1).locator("[data-scheduled-cancel]").click();
          await expect(page.locator("[data-scheduled-undo]")).toBeVisible();
          await look("6b-undo");
          await check("[data-schedule-dialog]");
          await items(page).first().locator("[data-scheduled-send]").click();
          await expect(message(page, "catálogo está no ar")).toHaveCount(1);
          await page.waitForTimeout(5_500);
          await look("8-delivered");
          // Out of the room, then back.
          await soon(page, quiet, "Fechamos o texto da capa hoje?", 6_000);
          await send(
            bia,
            `/api/books/${quiet}/members/${encodeURIComponent("ana@example.com")}`,
            "DELETE",
          );
          await page.waitForTimeout(8_000);
          await page.goto(`${base}/b/${quiet}`);
          await expect(page.locator("[data-schedule-unsent]")).toBeVisible();
          await look("9-lost");
          await check("body");
          await invite(quiet);
          await open(page, quiet);
          await expect(row(page)).toContainText("1 não enviada");
          await look("9b-back");
          await press("[data-composer-slot] [data-slot-action=list]");
          await look("9c-failed-list");
          await check("[data-schedule-dialog]");
          // A Friday night, as the page's own clock says.
          await page.clock.setFixedTime(new Date("2027-01-01T22:00:00-03:00"));
          await open(page, quiet);
          await textarea(page).fill(TEXT);
          await press("[data-composer-more]");
          await press("[data-composer-schedule]");
          await expect(page.locator("[data-schedule-at]")).toHaveText([
            /Amanhã\s*09:00/,
            /Segunda\s*4\/1, 09:00/,
          ]);
          await look("3b-times-friday");
          assert.deepEqual(violations, []);
        });
        await page.context().close();
      }),
    );
} finally {
  await writeFile(
    `${output}/results.json`,
    JSON.stringify(results, null, 2) + "\n",
  );
  await browser.close();
}
console.log(JSON.stringify(results, null, 2));
assert.deepEqual(pageErrors, []);
const failed = Object.entries(results).filter(([, r]) => !r.ok);
assert.equal(
  failed.length,
  0,
  `Failed: ${failed.map(([name]) => name).join(", ")}`,
);
