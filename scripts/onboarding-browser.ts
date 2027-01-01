// The guided onboarding against a local Worker (`bun run dev`, DEV_EMAIL set), step by step, with a screen of each
// step in TEST_OUTPUT_DIR (default /tmp/deco-chat-onboarding), named as the deco.chat app's (decocms/chat-desktop#111):
// 01-login, 01-login-dark, 02-login-error, 03-welcome, 03-welcome-taken, 04-rooms, 04-rooms-create,
// 05-tour-<n>-<stop>. Test data only: a new company domain per run, its colleagues open rooms to it, and a new person
// of that domain goes through the onboarding. The run fails if a step does not show what it should.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import {
  chromium,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { MeResult } from "../shared/schemas";
import { TOUR_STOPS } from "../web/features/onboarding/model";
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base),
  "Use a disposable loopback DEV_EMAIL Worker",
);
const out = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-onboarding";
await mkdir(out, { recursive: true });
const run = Date.now().toString(36);
const domain = `empresa-${run}.test`;
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const viewport = { width: 1360, height: 860 };
async function as(email: string, dark = false) {
  const context = await browser.newContext({
    viewport,
    locale: "pt-BR",
    colorScheme: dark ? "dark" : "light",
  });
  await context.addCookies([
    { name: "vb_lang", value: "pt", url: base },
    { name: "dev_as", value: email, url: base },
  ]);
  if (dark)
    await context.addInitScript(() => localStorage.setItem("vb.theme", "dark"));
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
/** Whether an ancestor that clips (overflow other than visible) cuts the element's focus outline. */
const outlineClipped = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) => {
    const style = getComputedStyle(element);
    const reach =
      parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const box = element.getBoundingClientRect();
    for (let node = element.parentElement; node; node = node.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(node);
      if (overflowX === "visible" && overflowY === "visible") continue;
      const clip = node.getBoundingClientRect();
      if (
        box.left - reach < clip.left ||
        box.right + reach > clip.right ||
        box.top - reach < clip.top ||
        box.bottom + reach > clip.bottom
      )
        return true;
    }
    return false;
  });
try {
  // Colleagues open rooms to the company.
  const colleagues = [
    ["lia", "Lia Prado", ["Infra e custos"]],
    ["bia", "Bia Souza", ["Hackathon dezembro"]],
    ["rui", "Rui Matos", ["Contratações 2027", "Produto · Roadmap"]],
    ["caio", "Caio Lemos", ["Financeiro", "Marketing"]],
    ["dex", "Dex", ["Jurídico", "Lançamento do site novo"]],
  ] as const;
  const rooms: string[] = [];
  let taken = "";
  for (const [user, name, titles] of colleagues) {
    const email = `${user}-${run}@${domain}`;
    const context = await as(email);
    await json(context.request, "/api/me", { name });
    // Their @ (made on this read): the new person tries it below.
    const profile = await context.request.get(
      `${base}/auth/profile/${encodeURIComponent(email)}`,
    );
    taken ||= ((await profile.json()) as { handle: string }).handle;
    for (const title of titles) {
      const { id } = await json(context.request, "/api/books", { title });
      await json(context.request, `/api/books/${id}/org`, { open: true });
      rooms.push(id);
    }
    await context.close();
  }

  // 1. The login (after a sign-out), light and dark; a failed one with its details.
  const signedOut = await as(`ana-${run}@${domain}`);
  let page = await signedOut.newPage();
  await page.goto(`${base}/login?out=1&next=/`, { waitUntil: "networkidle" });
  await expect(page.getByText("Boas-vindas ao deco.chat")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Entrar com a deco" }),
  ).toBeVisible();
  await shot(page, "01-login");
  await page.goto(`${base}/login?error=studio&step=denied&next=/`, {
    waitUntil: "networkidle",
  });
  await expect(page.getByText("Login cancelado.")).toBeVisible();
  await page.goto(`${base}/login?error=studio&step=token&next=/`, {
    waitUntil: "networkidle",
  });
  const issue = page.locator("[data-login-error]");
  await expect(issue).toContainText("Não deu para entrar agora.");
  await expect(
    issue.getByRole("link", { name: "Tentar de novo" }),
  ).toBeVisible();
  await shot(page, "02-login-error");
  await issue.getByRole("button", { name: "Ver detalhes" }).click();
  await expect(issue).toContainText("studio login failed: token");
  await shot(page, "02-login-error-details");
  await signedOut.close();
  const dark = await as(`ana-${run}@${domain}`, true);
  page = await dark.newPage();
  await page.goto(`${base}/login?out=1&next=/`, { waitUntil: "networkidle" });
  await shot(page, "01-login-dark");
  await dark.close();

  // 2. A new person of that company (the name comes from Studio at sign-in).
  const context = await as(`ana-${run}@${domain}`);
  await json(context.request, "/api/me", { name: "Ana Teste" });
  const fresh = MeResult.parse(
    await (await context.request.get(`${base}/api/me`)).json(),
  );
  assert.equal(fresh.books.length, 0, "a new person has no room");
  page = await context.newPage();
  // The welcome conversation is the onboarding now (scripts/welcome-browser.ts): the old dialog is its fallback, with
  // the welcome turned off in this browser.
  await page.goto(`${base}/?preview=welcome-off`, {
    waitUntil: "networkidle",
  });
  const wizard = page.locator('[role="dialog"][data-onboarding]');
  await expect(wizard).toHaveAttribute("data-onboarding-step", "welcome");
  await expect(wizard).toContainText("Passo 1 de 2");
  await expect(wizard).toContainText("Antes de começar");
  await expect(page.locator("#onboarding-name")).toHaveValue("Ana Teste");
  // The server's @, made from the name (another run's Ana may have ana-teste).
  await expect(page.locator("#onboarding-handle")).toHaveValue(/^ana-teste/);
  const handle = await page.locator("#onboarding-handle").inputValue();
  await expect(wizard).toContainText(
    `Nas mensagens, te chamam de @${handle}. Esse @ é só seu.`,
  );
  // The focused field's outline (2px, 2px off the box) is drawn whole: no scroll box around it cuts it.
  for (const field of ["#onboarding-name", "#onboarding-handle"]) {
    await page.locator(field).focus();
    assert.equal(
      await outlineClipped(page, field),
      false,
      `${field} outline is cut`,
    );
  }
  await page.locator("#onboarding-name").focus();
  await page.waitForTimeout(400);
  await shot(page, "03-welcome");
  // What you type in keeps the focus: each change of the step's state gave it back to the name.
  await page.locator("#onboarding-handle").focus();
  await page.keyboard.type("x");
  await page.waitForTimeout(100);
  await expect(page.locator("#onboarding-handle")).toBeFocused();
  // A colleague's @ is taken: the server says so when Continuar saves it.
  await page.locator("#onboarding-handle").fill(taken);
  await wizard.getByRole("button", { name: "Continuar" }).click();
  await expect(wizard).toContainText("Alguém já usa esse @.");
  await shot(page, "03-welcome-taken");
  await page.locator("#onboarding-handle").fill(`ana-${run}`);
  await wizard.getByRole("button", { name: "Continuar" }).click();

  // 3. The company's rooms: one tap joins, the row says Na sala.
  await expect(wizard).toHaveAttribute("data-onboarding-step", "rooms");
  await expect(wizard).toContainText("Passo 2 de 2");
  await expect(wizard).toContainText("Salas da sua empresa");
  await expect(wizard).toContainText(`Quem tem e-mail @${domain}`);
  await expect(wizard.getByPlaceholder("Buscar sala")).toBeVisible();
  for (const id of [rooms[2], rooms[4]]) {
    const row = wizard.locator(`[data-company-room="${id}"]`);
    await row.getByRole("button", { name: "Entrar" }).click();
    await expect(row.locator("[data-onboarding-joined]")).toHaveText("Na sala");
  }
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await shot(page, "04-rooms");
  await wizard.getByPlaceholder("Buscar sala").fill("lancamento");
  await expect(wizard.locator("[data-company-room]")).toHaveCount(1);
  await expect(wizard.getByPlaceholder("Buscar sala")).toBeFocused();
  assert.equal(
    await outlineClipped(
      page,
      '[data-onboarding] input[placeholder="Buscar sala"]',
    ),
    false,
    "the search's outline is cut",
  );
  await shot(page, "04-rooms-search");
  await wizard.getByPlaceholder("Buscar sala").fill("");
  await wizard.getByRole("button", { name: "Criar uma sala" }).click();
  await expect(wizard.locator("textarea")).toBeVisible();
  await shot(page, "04-rooms-create");
  await wizard.getByRole("button", { name: "Continuar" }).click();

  // 4. The tour, over the room you joined: each stop on screen, in order.
  await expect(wizard).toHaveCount(0);
  await page.waitForURL(`**/b/${rooms[2]}**`);
  const card = page.locator("[data-tour-card]");
  const seen: string[] = [];
  for (let n = 1; n <= TOUR_STOPS.length; n++) {
    await expect(card).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(350);
    const stop = (await card.getAttribute("data-tour-card")) ?? "";
    seen.push(stop);
    await shot(page, `05-tour-${n}-${stop}`);
    const last = await card.getByRole("button", { name: "Concluir" }).count();
    await card
      .getByRole("button", { name: last ? "Concluir" : "Próximo" })
      .click();
    if (last) break;
  }
  await expect(card).toHaveCount(0);
  assert.deepEqual(
    seen,
    TOUR_STOPS.map((stop) => stop.id),
    "every stop shows, in order",
  );
  // Done on this browser: a reload does not bring it back.
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await expect(wizard).toHaveCount(0);
  console.log(`ok: ${seen.length} stops, screens in ${out}`);
} finally {
  await browser.close();
}
