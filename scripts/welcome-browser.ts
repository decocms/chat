// The welcome conversation as the onboarding, end to end, against a local Worker (`bun run dev`, DEV_EMAIL set), with
// a screen of each step in TEST_OUTPUT_DIR (default /tmp/deco-chat-welcome). Test data only: a new company domain per
// run, a colleague opens a room to it, and new people of that domain go through it:
// - an existing person (with a room, no onboarding finished) sees no onboarding at all, unless `?onboarding=1` (or
//   "Rever onboarding" in the guide's menu) runs it from its start, saving nothing;
// - a new person: the conversation, Claude Code picked and its prompt copied;
// - a new person: Pular, the company's room joined, a room made, and the welcome lands in it.
// The run fails if a step does not show what it should.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import {
  chromium,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { MeResult } from "../shared/schemas";
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base),
  "Use a disposable loopback DEV_EMAIL Worker",
);
const out = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-welcome";
await mkdir(out, { recursive: true });
const run = Date.now().toString(36);
const domain = `empresa-${run}.test`;
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
async function as(email: string) {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 860 },
    locale: "pt-BR",
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: base,
  });
  await context.addCookies([
    { name: "vb_lang", value: "pt", url: base },
    { name: "dev_as", value: email, url: base },
  ]);
  return context;
}
const json = async (
  request: APIRequestContext,
  path: string,
  data: unknown,
) => {
  const response = await request.post(`${base}${path}`, { data });
  assert(response.ok(), `${path}: ${response.status()}`);
  return response.json();
};
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${out}/${name}.png` });
const meOf = async (request: APIRequestContext) =>
  MeResult.parse(await (await request.get(`${base}/api/me`)).json());
async function newPerson(user: string, name: string) {
  const context = await as(`${user}-${run}@${domain}`);
  await json(context.request, "/api/me", { name });
  assert.equal(
    (await meOf(context.request)).books.length,
    0,
    "a new person has no room",
  );
  const page = await context.newPage();
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const chat = page.locator("[data-welcome]");
  await expect(chat.locator('[data-welcome-title="welcome"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator("[data-onboarding]")).toHaveCount(0);
  await expect(chat).toContainText(`Oi, ${name.split(" ")[0]}!`, {
    timeout: 15_000,
  });
  return { context, page, chat };
}
try {
  // A colleague opens a room to the company: an existing person.
  const lia = await as(`lia-${run}@${domain}`);
  await json(lia.request, "/api/me", { name: "Lia Prado" });
  const { id: orgRoom } = await json(lia.request, "/api/books", {
    title: "Infra e custos",
  });
  await json(lia.request, `/api/books/${orgRoom}/org`, { open: true });
  // 1. An existing person (a room, no onboarding finished here): no welcome, no dialog.
  let page = await lia.newPage();
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await expect(page.locator("[data-app-navigation]")).toBeVisible();
  await page.waitForTimeout(1_500);
  await expect(page.locator("[data-welcome-title]")).toHaveCount(0);
  await expect(page.locator("[data-onboarding]")).toHaveCount(0);
  await shot(page, "01-existing-person");
  // `?onboarding=1`: the welcome from its start anyway, the param out of the URL, no onboarding state saved.
  const savedBefore = await page.evaluate(() =>
    JSON.stringify(
      Object.entries(localStorage).filter(([key]) =>
        /welcome|obDone/.test(key),
      ),
    ),
  );
  await page.goto(`${base}/?onboarding=1`, { waitUntil: "networkidle" });
  await expect(page.locator('[data-welcome-title="welcome"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator("[data-welcome]")).toContainText("Oi, Lia!", {
    timeout: 15_000,
  });
  await expect(page.locator("[data-onboarding]")).toHaveCount(0);
  assert(
    !new URL(page.url()).searchParams.has("onboarding"),
    "the param leaves the URL",
  );
  await page.getByRole("button", { name: "Conectar depois" }).click();
  await expect(
    page.locator("[data-welcome-org], [data-welcome-picks]").first(),
  ).toBeVisible({
    timeout: 20_000,
  });
  await shot(page, "01b-forced-onboarding");
  assert.equal(
    await page.evaluate(() =>
      JSON.stringify(
        Object.entries(localStorage).filter(([key]) =>
          /welcome|obDone/.test(key),
        ),
      ),
    ),
    savedBefore,
    "the forced onboarding saves nothing",
  );
  // Without the param: no onboarding again.
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await expect(page.locator("[data-app-navigation]")).toBeVisible();
  await page.waitForTimeout(1_500);
  await expect(page.locator("[data-welcome-title]")).toHaveCount(0);
  // The guide's menu on the rail: "Rever onboarding" opens it the same way.
  await page.locator('[data-tour="guide"]').click();
  await page.locator("[data-guide-onboarding]").click();
  await expect(page.locator('[data-welcome-title="welcome"]')).toBeVisible({
    timeout: 15_000,
  });
  assert(
    !new URL(page.url()).searchParams.has("onboarding"),
    "the param leaves the URL",
  );
  await lia.close();

  // 2. A new person: the conversation, Claude Code, its prompt copied.
  const ana = await newPerson("ana", "Ana Teste");
  await shot(ana.page, "02-welcome");
  await ana.chat
    .getByRole("button", { name: /Claude Code/ })
    .first()
    .click();
  const copy = ana.chat.getByRole("button", { name: "Copiar prompt" });
  await expect(copy).toBeVisible({ timeout: 15_000 });
  await copy.click();
  await expect(ana.chat).toContainText("Copiado", { timeout: 5_000 });
  const prompt = await ana.page.evaluate(() => navigator.clipboard.readText());
  assert(prompt.trim().length > 0, "the prompt was copied");
  await shot(ana.page, "03-prompt-copied");
  await ana.context.close();

  // 3. A new person: Pular, the company's room joined, a room made, and the welcome lands in it.
  const rui = await newPerson("rui", "Rui Matos");
  await rui.chat.getByRole("button", { name: "Conectar depois" }).click();
  const org = rui.chat.locator("[data-welcome-org]");
  await expect(org).toContainText("Infra e custos", { timeout: 20_000 });
  await shot(rui.page, "04-rooms");
  await org.getByRole("button", { name: "Entrar" }).first().click();
  await expect
    .poll(async () => (await meOf(rui.context.request)).books.length, {
      timeout: 15_000,
    })
    .toBeGreaterThan(0);
  // Joining a room keeps the welcome on (it is no longer a person with no room).
  await expect(
    rui.chat.locator('[data-welcome-title="welcome"]'),
  ).toBeVisible();
  const idea = rui.chat.getByRole("textbox", { name: /sala/i }).last();
  await expect(idea).toBeVisible({ timeout: 20_000 });
  await idea.fill("planejamento do lançamento");
  await shot(rui.page, "05-create");
  await rui.chat.getByRole("button", { name: "Criar", exact: true }).click();
  await expect(rui.page).toHaveURL(/\/b\/[^/?#]+/, { timeout: 20_000 });
  const landed = new URL(rui.page.url()).pathname.split("/")[2]!;
  assert.notEqual(landed, orgRoom, "it lands in the room it made");
  const books = (await meOf(rui.context.request)).books.map((b) => b.id);
  assert(books.includes(landed), "the room made is yours");
  assert(books.includes(orgRoom), "the company's room is joined");
  await rui.page.waitForTimeout(2_000);
  await shot(rui.page, "06-landed");
  // A reload: the product at once, the first run over.
  await rui.page.goto(`${base}/`, { waitUntil: "networkidle" });
  await expect(rui.page.locator("[data-app-navigation]")).toBeVisible();
  await expect(rui.page.locator("[data-onboarding]")).toHaveCount(0);
  await shot(rui.page, "07-after");
  await rui.context.close();
  console.log(`welcome: ok (${out})`);
} finally {
  await browser.close();
}
