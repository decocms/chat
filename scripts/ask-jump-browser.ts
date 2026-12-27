// "Ver" and "Próximo" of the asks for your ok (web/features/composer/Composer.svelte `jump`), in real Chromium against a
// real loopback Worker, on a phone (390) and a computer (1440). CI runs it with the composer-paste suite. From the
// room's threads list to a thread with three asks: each press goes to its message, lights it, and takes the thread's
// history entry. So one Back leaves the thread, as with no press. A reload lands on the last ask, and a second press
// for the same message scrolls to it again.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect as baseExpect, type Page } from "@playwright/test";

const expect = baseExpect.configure({ timeout: 20_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-ask-jump";
await mkdir(output, { recursive: true });

const ANA = "ana-ask@example.test",
  BRUNO = "bruno-ask@example.test";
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
    const answer = await response.text();
    assert(response.ok, `${path}: ${response.status} ${answer}`);
    return answer ? JSON.parse(answer) : null;
  }
};
declare global {
  interface Window {
    /** The messages that lit up, in order. */
    __lit: string[];
  }
}
type Entry = { length: number; path: string; state: unknown };

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const report: Record<string, unknown> = {},
  problems: string[] = [],
  errors: string[] = [];
let step = "start";
/** A difference is written, and the run goes on: a run on an old commit says all of them. */
const same = (what: string, now: unknown, wanted: unknown) => {
  const [a, b] = [now, wanted].map((value) => JSON.stringify(value));
  if (a === b) return console.log(`ok ${step}: ${what}`);
  problems.push(`${step}: ${what}: ${a}, not ${b}`);
  console.log(`WRONG ${problems.at(-1)}`);
};
try {
  for (const [email, name] of [
    [ANA, "Ana Souza"],
    [BRUNO, "Bruno Lima"],
  ])
    await post("/api/me", { name }, email);
  const { id: room } = await post("/api/books", { title: "Site novo" });
  await post(`/api/books/${room}/members`, { email: BRUNO });
  await post(`/api/books/${room}/invite`, { yes: true }, BRUNO);
  const thread = crypto.randomUUID().slice(0, 8);
  await post("/api/rpc", [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "room.command",
      params: {
        room,
        command: { t: "epic", id: thread, title: "Textos da página" },
      },
    },
  ]);
  for (let index = 1; index <= 40; index++)
    await post(
      `/api/books/${room}/post`,
      {
        text: `Item ${index} fechado.\n\nRevisei o texto e as imagens.\n\nPode ver?`,
        thread,
      },
      index % 2 ? ANA : BRUNO,
    );

  for (const width of [390, 1440]) {
    const phone = width === 390;
    let asks: number[] = [];
    const context = await browser.newContext({
      viewport: { width, height: phone ? 844 : 900 },
      locale: "pt-BR",
      ...(phone ? { isMobile: true, hasTouch: true } : {}),
    });
    context.setDefaultTimeout(20_000);
    await context.addCookies([
      { name: "dev_as", value: encodeURIComponent(ANA), url: base },
      { name: "vb_lang", value: "pt", url: base },
    ]);
    await context.addInitScript(() => {
      try {
        localStorage.setItem("vb:preview-welcome", "0");
        localStorage.setItem("vb:welcome-done", "1");
      } catch {
        /* about:blank has no storage. */
      }
      window.__lit = [];
      document.addEventListener(
        "vb:message-highlight",
        (event) => window.__lit.push((event.target as HTMLElement).id),
        true,
      );
    });
    // The tasks in review that wait for Ana, each with the message that asks for her ok.
    await context.route(/\/api\/me(\?|$)/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const { "if-none-match": _, ...headers } = route.request().headers();
      const response = await route.fetch({ headers }).catch(() => null);
      if (!response) return route.abort().catch(() => {});
      const value = await response.json();
      value.waits = asks.map((msg, index) => ({
        ref: `t999${index}`,
        text: `Página ${index + 1}`,
        author: "ai",
        author_name: null,
        about: JSON.stringify({ agent: "claude", msg }),
        book_id: room,
        room: "Site novo",
        thread,
        topic: null,
        ts: 1_700_000_000_000 + index,
      }));
      await route.fulfill({ response, json: value }).catch(() => {});
    });
    const page: Page = await context.newPage();
    page.on("pageerror", (error) =>
      errors.push(`${step}: ${error.stack || error.message}`),
    );
    const chat = page.locator("[data-room-chat]"),
      see = page.locator(
        '[data-composer-slot="review"] [data-slot-action="see"]',
      ),
      listed = page.locator(`[data-inbox-row="${thread}"]:visible`).first(),
      entry = () =>
        page.evaluate((): Entry => ({
          length: history.length,
          path: location.pathname + location.search + location.hash,
          state: history.state,
        })),
      lit = () => page.evaluate(() => window.__lit.splice(0));
    const enter = async () => {
      await expect(listed).toBeVisible();
      await (phone ? listed.tap() : listed.click());
      await expect(page).toHaveURL(new RegExp(`t=${thread}`));
      await expect(
        chat.locator("[data-chat-row]", { hasText: "Item 40 fechado." }),
      ).toBeInViewport();
      // The page's slide, and the row's 400 ms with no press.
      await page.waitForTimeout(1_500);
    };
    const press = async () => {
      await expect(see).toBeVisible();
      await page.waitForTimeout(500);
      await (phone ? see.tap() : see.click());
      await page.waitForTimeout(1_500);
    };
    /** The message is on screen. */
    const at = async (what: string, id: number) =>
      same(
        what,
        await chat.locator(`#m${id}`).evaluate((node) => {
          const box = node.getBoundingClientRect(),
            frame = node.closest("[data-room-chat]")!.getBoundingClientRect();
          return box.bottom > frame.top + 1 && box.top < frame.bottom - 1;
        }),
        true,
      );

    step = `the list · ${width}`;
    await page.goto(`${base}/b/${room}?t=${thread}`);
    await expect(
      chat.locator("[data-chat-row]", { hasText: "Item 40 fechado." }),
    ).toBeVisible();
    const newest = Number(
      await chat
        .locator("[data-chat-row]")
        .last()
        .getAttribute("data-chat-row"),
    );
    // Items 12, 22 and 32: none of them is on screen at the thread's end.
    asks = [newest - 28, newest - 18, newest - 8];
    await page.goto(`${base}/b/${room}?threads=1`);

    step = `with no press · ${width}`;
    await enter();
    const plain = await entry();
    await page.goBack();
    await page.waitForTimeout(1_000);
    const left = await entry();
    assert(!left.path.includes(thread), `Back leaves the thread: ${left.path}`);

    step = `Ver, Próximo, Próximo · ${width}`;
    await enter();
    assert.deepEqual(await entry(), plain);
    await lit();
    for (const [index, id] of asks.entries()) {
      await expect(see).toHaveText(index ? "Próximo" : "Ver");
      await press();
      const now = await entry();
      const nth = `press ${index + 1}`;
      same(`${nth}, URL`, now.path.split("#")[1], `m${id}`);
      same(`${nth}, history.length`, now.length, plain.length);
      same(`${nth}, state`, now.state, plain.state);
      same(`${nth}, lit`, await lit(), [`m${id}`]);
      await at(`${nth}, on screen`, id);
    }
    await page.screenshot({ path: `${output}/last-ask-${width}.png` });

    step = `reload · ${width}`;
    await page.reload();
    await expect(chat.locator(`#m${asks[2]}`)).toBeVisible();
    await page.waitForTimeout(3_000);
    await at("the last ask is on screen", asks[2]!);

    step = `Back · ${width}`;
    await page.goBack();
    await page.waitForTimeout(1_500);
    const back = await entry();
    same("one Back leaves the thread", back, left);
    report[width] = { plain, left, back };
    // A commit that pushes is not at the list yet.
    if (back.path !== left.path) await page.goto(`${base}/b/${room}?threads=1`);
    if (phone) await expect(listed).toBeVisible();

    step = `the same ask again · ${width}`;
    asks = [asks[1]!];
    await page.goto(`${base}/b/${room}?threads=1`);
    await enter();
    const once = await entry();
    await lit();
    for (const time of [1, 2]) {
      await press();
      same(`press ${time}, lit`, await lit(), [`m${asks[0]}`]);
      await at(`press ${time}, on screen`, asks[0]!);
      const now = await entry();
      same(`press ${time}, URL`, now.path.split("#")[1], `m${asks[0]}`);
      same(`press ${time}, history.length`, now.length, once.length);
      // The reader goes away from the message.
      await chat.evaluate((node) => void (node.scrollTop = node.scrollHeight));
      await page.waitForTimeout(500);
      await expect(chat.locator(`#m${asks[0]}`)).not.toBeInViewport();
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(problems, []);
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
    JSON.stringify({ problems, errors, report }, null, 2),
  );
  await browser.close();
}
