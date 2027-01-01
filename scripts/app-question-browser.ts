// What an app in a message asks ("Este app quer postar, como você: …"), in real Chromium against a real loopback
// Worker. CI runs it with the application suite. At 390 and 1280 px: a press in the app shows the whole question on the
// screen, the message neither opens nor folds, and the chat moves by no more than the question. It saves a picture of
// each state. Three messages: an app at its usual height (the message is folded, with the whole app in view), a tall
// app that the fold cuts (a press there opens the message, as on main), and two apps, folded under the first.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import {
  chromium,
  expect as baseExpect,
  type Locator,
  type Page,
} from "@playwright/test";
import { APP_QUESTION_DOCUMENTS } from "./app-probe-documents";
import { connectTestAgent } from "./test-agent";

const expect = baseExpect.configure({ timeout: 20_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-app-question";
await mkdir(output, { recursive: true });

const ANA = "ana-question@example.test";
const post = async (path: string, body: unknown) => {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: base,
      cookie: `dev_as=${encodeURIComponent(ANA)}`,
    },
    body: JSON.stringify(body),
  });
  assert(response.ok, `${path}: ${response.status}`);
  return (await response.json()) as { id?: string };
};
const FIRST = "Veja as colunas.",
  SECOND = "E a outra página.",
  THIRD = "Duas perguntas.";

/** No server posts a message with two apps today, but the data allows it: in this page, the first message also has the
 *  second one's app. */
function twoApps([first, second]: readonly [string, string]) {
  type Row = { text?: unknown; files?: { id: string }[] };
  let extra: { id: string } | undefined;
  const rows = (value: unknown, found: Row[] = []): Row[] => {
    if (!value || typeof value !== "object") return found;
    if ("text" in value && "files" in value && Array.isArray(value.files))
      found.push(value as Row);
    for (const one of Object.values(value)) rows(one, found);
    return found;
  };
  const change = (value: unknown) => {
    const found = rows(value);
    extra = found.find((row) => row.text === second)?.files?.[0] ?? extra;
    for (const row of found)
      if (row.text === first && extra && row.files?.length === 1)
        row.files = [
          ...row.files,
          Object.assign({}, extra, { name: "outra.html" }),
        ];
    return value;
  };
  const parse = JSON.parse,
    json = Response.prototype.json;
  JSON.parse = (text, reviver) => change(parse(text, reviver));
  Response.prototype.json = async function () {
    return change(await json.call(this));
  };
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});

/** One size. Each part runs also when a part before it failed: one run tells all. */
async function run(
  width: 390 | 1280,
  failed: (part: string, error: unknown, page?: Page) => Promise<void>,
) {
  const phone = width < 500;
  const { id: room } = await post("/api/books", { title: "Site novo" });
  const say = (text: string) =>
    post(`/api/books/${room}/post`, { text, thread: "main" });
  for (let i = 1; i <= 40; i++)
    await say(`Item ${i} da lista fechado: texto revisado e imagens no lugar.`);
  const agent = await connectTestAgent(base, ANA, "Claude Code");
  await agent.switchOn(room!);
  const show = async (text: string, html: string) => {
    const out = (await agent("post", {
      room_id: room,
      text,
      html,
      model: "Claude",
    })) as { id?: number };
    assert(out.id, `no app: ${JSON.stringify(out)}`);
  };
  await show(FIRST, APP_QUESTION_DOCUMENTS.short);
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    locale: "pt-BR",
    colorScheme: "light",
    reducedMotion: "reduce",
    ...(phone ? { isMobile: true, hasTouch: true } : {}),
  });
  await context.addCookies([
    { name: "dev_as", value: encodeURIComponent(ANA), url: base },
    { name: "vb_lang", value: "pt", url: base },
  ]);
  const row = (page: Page, text = FIRST) =>
    page.locator("[data-chat-message]").filter({ hasText: text }).last();
  const press = (target: Locator) => (phone ? target.tap() : target.click());
  const question = (page: Page) =>
    page.locator("[data-chat-message] [role=group][aria-label=Confirmar]");
  const inApp = (
    page: Page,
    id: "ask" | "later" | "twice",
    nth = 0,
    text = FIRST,
  ) =>
    row(page, text)
      .locator("[data-chat-embed] iframe")
      .nth(nth)
      .contentFrame()
      .locator(`#${id}`);
  const open = async () => {
    const page = await context.newPage();
    await page.goto(`${base}/b/${room}`);
    await row(page).locator("iframe[aria-busy=false]").first().waitFor();
    await inApp(page, "ask").waitFor();
    // The cards of a new room cover the small chat of a phone.
    for (const close of [
      page.locator("[data-room-icon-hint-close]"),
      page
        .getByText("Começando a sala")
        .locator("xpath=ancestor::div[button][1]")
        .getByRole("button")
        .last(),
    ])
      if (await close.isVisible()) await close.click();
    await page.waitForTimeout(800);
    return page;
  };
  /** Where the chat is, and whether the message is folded. */
  const state = (page: Page, text = FIRST) =>
    page.evaluate((text) => {
      const rows = [
          ...document.querySelectorAll<HTMLElement>("[data-chat-message]"),
        ],
        one = rows.find((row) => row.innerText.includes(text))!;
      let chat: HTMLElement | null = one;
      while (chat && !/auto|scroll/.test(getComputedStyle(chat).overflowY))
        chat = chat.parentElement;
      return {
        top: chat!.scrollTop,
        height: chat!.scrollHeight,
        most: chat!.scrollHeight - chat!.clientHeight,
        folded: !!one.querySelector("[data-message-collapsed]"),
        focus: document.activeElement?.tagName ?? "",
      };
    }, text);
  const picture = (page: Page, name: string) =>
    page.screenshot({ path: `${output}/${name}-${width}.png` });
  /** All of the question is on the screen, and nothing is over its buttons. */
  const inView = async (page: Page, nth = 0) => {
    const one = question(page).nth(nth);
    await expect(one).toBeInViewport({ ratio: 1 });
    for (const name of ["Permitir", "Cancelar"])
      await one.getByRole("button", { name }).click({ trial: true });
  };
  const settle = (page: Page) => page.waitForTimeout(500);

  const part = async (name: string, steps: (page: Page) => Promise<void>) => {
    let page: Page | undefined;
    try {
      page = await open();
      await steps(page);
    } catch (error) {
      await failed(name, error, page);
    }
    await page?.close();
  };

  await part("one app", async (page) => {
    const before = await state(page);
    await picture(page, "1-before");
    // An app is 320 px or more: its message is folded, with all of the app in view over the fold.
    assert(before.folded, "the message is not folded");

    // A press in the app: the question is there, the message stays as it was, and the focus stays in the app.
    await press(inApp(page, "ask"));
    await inView(page);
    await settle(page);
    const asked = await state(page);
    await picture(page, "2-question");
    assert.equal(asked.folded, before.folded, "the message folded or opened");
    assert.equal(asked.focus, "IFRAME", "the focus left the app");
    const size = asked.height - before.height;
    assert(size > 60 && size < 220, `the chat grew by ${size}px`);
    assert(
      asked.top - before.top <= size + 1,
      `the chat moved ${asked.top - before.top}px for a question of ${size}px`,
    );
    await expect(row(page).locator("[role=status].sr-only")).toContainText(
      "Este app quer postar, como você:",
    );

    // "Cancelar" with the keys: the next thing after the app, and the focus goes back to the app.
    const cancel = question(page).getByRole("button", { name: "Cancelar" });
    await cancel.focus();
    await page.keyboard.press("Enter");
    await expect(question(page)).toHaveCount(0);
    await settle(page);
    const refused = await state(page);
    await picture(page, "3-refused");
    assert.equal(
      refused.folded,
      before.folded,
      "the answer folded the message",
    );
    assert.equal(refused.focus, "IFRAME", "the focus is lost after the answer");
    assert.equal(refused.height, before.height, "the chat kept a gap");
    // The chat does not jump: it goes back only as far as its shorter end asks.
    const rest = Math.min(asked.top, refused.most);
    assert(
      Math.abs(refused.top - rest) <= 1,
      `the chat jumped ${refused.top - rest}px after the answer`,
    );

    console.log(
      `app question ${width}: the question is ${size}px, the chat moved ${asked.top - before.top}px (folded: ${before.folded})`,
    );

    // A question is of this page only: not on another device, and gone after a reload.
    await press(inApp(page, "ask"));
    await inView(page);
    const other = await open();
    await expect(question(other)).toHaveCount(0);
    await other.close();
    await page.reload();
    await inApp(page, "ask").waitFor();
    await settle(page);
    await expect(question(page)).toHaveCount(0);

    // The person went away before the app asked: the chat does not move.
    await press(inApp(page, "later"));
    // The chat loads older rows above while the person goes up: again until the app is not on the screen.
    const app = row(page).locator("[data-chat-embed] iframe");
    for (let i = 0; i < 4; i++) {
      await page.evaluate((text) => {
        const one = [
          ...document.querySelectorAll<HTMLElement>("[data-chat-message]"),
        ].find((row) => row.innerText.includes(text))!;
        let chat: HTMLElement | null = one;
        while (chat && !/auto|scroll/.test(getComputedStyle(chat).overflowY))
          chat = chat.parentElement;
        chat!.scrollTop = 0;
      }, FIRST);
      await page.waitForTimeout(250);
    }
    await expect(question(page)).toHaveCount(0);
    await expect(app).not.toBeInViewport();
    const away = await state(page);
    await expect(question(page)).toHaveCount(1);
    await settle(page);
    assert.equal((await state(page)).top, away.top, "the chat moved by itself");
    await picture(page, "4-away");

    // "Permitir" posts it as the person.
    await question(page).scrollIntoViewIfNeeded();
    await press(question(page).getByRole("button", { name: "Permitir" }));
    await expect(question(page)).toHaveCount(0);
    await expect(row(page, "Mudei de ideia.")).toBeVisible();
    await settle(page);
    await picture(page, "5-allowed");
  });

  await show(SECOND, APP_QUESTION_DOCUMENTS.tall);
  await part("a long message", async (page) => {
    // A long message alone. The fold cuts its app: a press on it opens the message, and the next one is the app's.
    await inApp(page, "ask", 0, SECOND).waitFor();
    await settle(page);
    assert(
      (await state(page, SECOND)).folded,
      "the long message is not folded",
    );
    const tall = row(page, SECOND).locator("[data-chat-embed] iframe");
    await tall.scrollIntoViewIfNeeded();
    const box = (await tall.boundingBox())!;
    const middle = [box.x + box.width / 2, box.y + 150] as const;
    await (phone
      ? page.touchscreen.tap(...middle)
      : page.mouse.click(...middle));
    await settle(page);
    assert(!(await state(page, SECOND)).folded, "the press did not open it");
    await press(inApp(page, "ask", 0, SECOND));
    await inView(page);
    await settle(page);
    assert(!(await state(page, SECOND)).folded, "the question folded it");
    await picture(page, "6-long-message");
  });

  // An app asks two things. The second question comes where the first one was: what answers the first twice does not
  // allow the second, which nobody read.
  await show(THIRD, APP_QUESTION_DOCUMENTS.twice);
  await part("a double tap", async (page) => {
    const posted = (text: string) =>
      page
        .locator("[data-chat-message]")
        .filter({ hasText: text })
        .filter({ hasNot: page.locator("iframe") });
    const allow = question(page).getByRole("button", { name: "Permitir" });
    const ways: Record<string, () => Promise<unknown>> = {
      "two taps": async () => {
        const box = (await allow.boundingBox())!;
        const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
        if (!phone) return page.mouse.dblclick(...at);
        await page.touchscreen.tap(...at);
        await page.touchscreen.tap(...at);
      },
      "Enter twice": async () => {
        await allow.focus();
        await page.keyboard.press("Enter");
        await allow.focus();
        await page.keyboard.press("Enter");
      },
      "Enter held": async () => {
        await allow.focus();
        await page.keyboard.down("Enter");
        await allow.focus();
        await page.waitForTimeout(700);
        // Down again with no up: the browser says that it repeats.
        await page.keyboard.down("Enter");
        await page.keyboard.up("Enter");
      },
    };
    let times = 0;
    for (const [way, twice] of Object.entries(ways)) {
      await press(inApp(page, "twice", 0, THIRD));
      times++;
      await expect(question(page)).toContainText(`Primeira pergunta ${times}.`);
      await page.waitForTimeout(700);
      await twice();
      await settle(page);
      await expect(posted(`Primeira pergunta ${times}.`), way).toHaveCount(1);
      await expect(posted("Segunda pergunta"), way).toHaveCount(0);
      await expect(question(page), way).toContainText("Segunda pergunta");
      await expect(allow, way).toBeEnabled();
      // "Cancelar" does not wait.
      await press(question(page).getByRole("button", { name: "Cancelar" }));
      await expect(question(page), way).toHaveCount(0);
      await inApp(page, "twice", 0, THIRD).scrollIntoViewIfNeeded();
    }
    // A question that was read is allowed.
    await press(inApp(page, "twice", 0, THIRD));
    await expect(question(page)).toContainText("Primeira pergunta 4.");
    await press(question(page).getByRole("button", { name: "Cancelar" }));
    await expect(question(page)).toContainText("Segunda pergunta 4.");
    await page.waitForTimeout(700);
    await press(allow);
    await expect(posted("Segunda pergunta 4.")).toHaveCount(1);
  });

  // Two apps in one message ask: each question is there and says whose it is, and each answer is for its own.
  await context.addInitScript(twoApps, [FIRST, SECOND] as const);
  await part("two apps", async (page) => {
    const frames = row(page).locator("[data-chat-embed] iframe");
    await expect(frames).toHaveCount(2);
    const toggle = row(page).locator("[data-message-fold-toggle]");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    // Folded under its first app: the question is in view, and the message stays folded.
    await press(inApp(page, "ask", 0));
    await inView(page);
    await settle(page);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await picture(page, "7-folded");
    await press(question(page).getByRole("button", { name: "Cancelar" }));
    await expect(question(page)).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.scrollIntoViewIfNeeded();
    await press(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    for (const nth of [0, 1]) {
      await inApp(page, "ask", nth).scrollIntoViewIfNeeded();
      await press(inApp(page, "ask", nth));
      await expect(question(page)).toHaveCount(nth + 1);
      await inView(page, nth);
    }
    await settle(page);
    await picture(page, "8-two-apps");
    const names = row(page).locator("[data-app-question]");
    await expect(names.nth(0)).toContainText("embed.html");
    await expect(names.nth(1)).toContainText("outra.html");
    // Folded again, both questions stay in full.
    await toggle.scrollIntoViewIfNeeded();
    await press(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await question(page).last().scrollIntoViewIfNeeded();
    await inView(page, 1);
    await picture(page, "9-two-apps-folded");
    await press(
      question(page).first().getByRole("button", { name: "Cancelar" }),
    );
    await expect(question(page)).toHaveCount(1);
    await expect(names).toContainText("outra.html");
  });
  await context.close();
}

let failures = 0;
try {
  for (const width of [390, 1280] as const)
    await run(width, async (part, error, page) => {
      failures++;
      console.error(`app question ${width}, ${part}:`, error);
      await page?.screenshot({
        path: `${output}/failed-${width}-${part.replaceAll(" ", "-")}.png`,
      });
    });
} finally {
  await browser.close();
}
if (failures) process.exit(1);
console.log("app question: ok");
