// A conversation on a phone with the bottom bar (flag `phone_bar`), in real Chromium against a real loopback Worker: the
// end of a done thread, a message's editor, the @ list and the message's sheet. CI runs it with the application suite.
// Ana (DEV_EMAIL) has the flag, Bia does not: each case is also tried with Bia, whose phone must not change.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  chromium,
  expect as baseExpect,
  type Locator,
  type Page,
} from "@playwright/test";
import { seedPhoneBar } from "./phone-bottom-bar-seed";

const expect = baseExpect.configure({ timeout: 20_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output =
  process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-phone-conversation";
await mkdir(output, { recursive: true });
const me = (await (await fetch(`${base}/api/me`)).json()) as {
  email: string;
  flags?: { phone_bar?: boolean };
};
assert.equal(me.flags?.phone_bar, true, "the flag is on for DEV_EMAIL");
const seed = await seedPhoneBar(base, me.email);
const { room, thread, long } = seed;
const MINE = { ana: "Reviso o texto hoje.", bia: "Eu confiro as imagens." };
await seed.say(room, MINE.ana, seed.ana, thread);
await seed.say(room, MINE.bia, seed.bia, thread);
/** The same in the room's main chat, which has the three tabs at the foot. */
const MAIN = { ana: "Levo as fotos.", bia: "Levo o convite." };
await seed.say(room, MAIN.ana, seed.ana);
await seed.say(room, MAIN.bia, seed.bia);

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const broken: string[] = [];

/** While it is set, nothing that a phone sends gets to the room. */
let held: PromiseWithResolvers<void> | null = null;
function release() {
  held?.resolve();
  held = null;
}
async function open(email: string, path: string) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "pt-BR",
    colorScheme: "light",
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await context.addCookies([
    { name: "dev_as", value: encodeURIComponent(email), url: base },
    { name: "vb_lang", value: "pt", url: base },
  ]);
  const page = await context.newPage();
  await page.route("**/api/**", async (route) => {
    if (route.request().method() !== "GET") await held?.promise;
    await route.fallback();
  });
  await page.routeWebSocket(/.*/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage(async (message) => {
      await held?.promise;
      server.send(message);
    });
  });
  await page.goto(`${base}${path}`);
  await expect(page.locator("[data-composer] textarea").first()).toBeVisible();
  await expect(page.locator("[data-chat-message]").first()).toBeVisible();
  // Somebody invited has the tour first.
  if (email !== seed.ana)
    await page.getByRole("button", { name: "Pular" }).tap();
  await page.waitForTimeout(900);
  return page;
}
type Who = "ana" | "bia";
/** The same case for the person with the flag and for the one without it. */
async function trial(
  name: string,
  path: string,
  run: (page: Page, who: Who) => Promise<void>,
) {
  for (const who of ["ana", "bia"] as const) {
    const page = await open(seed[who], path);
    try {
      await run(page, who);
      console.log(`phone conversation, ${name}, ${who}: ok`);
    } catch (error) {
      const text = String(error).replace(/\u001b\[\d+m/g, "");
      broken.push(`${name}, ${who}: ${text.split("\n").slice(0, 8).join(" ")}`);
      console.error(`phone conversation, ${broken.at(-1)}`);
    }
    release();
    await page
      .screenshot({ path: `${output}/${name.replaceAll(" ", "-")}-${who}.png` })
      .catch(() => {});
    await page.context().close();
  }
}
/** What just came up takes no press for a moment, so that a second tap does not hit it. */
const press = async (target: Locator) => {
  await target.waitFor();
  await target.page().waitForTimeout(700);
  await target.tap();
};
/** A finger that stays on a message opens its sheet. */
async function hold(page: Page, text: string) {
  const words = page
    .locator("[data-chat-message]")
    .filter({ hasText: text })
    .getByText(text)
    .first();
  await words.scrollIntoViewIfNeeded();
  const box = (await words.boundingBox())!,
    cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  await page.waitForTimeout(800);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
  const sheet = page.locator("[data-message-sheet]");
  await expect(sheet).toBeVisible();
  // It slides in.
  await page.waitForTimeout(700);
  return sheet;
}
const height = async (target: Locator) => (await target.boundingBox())!.height;

await trial(
  "the sheet has one handle",
  `/b/${room}?t=${thread}`,
  async (page, who) => {
    const sheet = await hold(page, MINE[who]);
    await expect(page.locator("[data-drawer-handle]:visible")).toHaveCount(1);
    await expect(sheet.locator("[data-sheet-second-handle]")).toHaveCount(
      who === "ana" ? 0 : 1,
    );
  },
);

await trial("edit a message", `/b/${room}?t=${thread}`, async (page, who) => {
  const sheet = await hold(page, MINE[who]);
  await press(sheet.locator("[data-sheet-edit]"));
  const editor = page.locator("[data-message-editor]"),
    hint = editor.locator("[data-message-editor-hint]"),
    buttons = editor.locator("[data-message-editor-buttons] button");
  await expect(editor.locator("textarea")).toBeFocused();
  if (who === "bia") {
    await expect(hint).toContainText("esc para");
    await expect(buttons).toHaveCount(0);
    return;
  }
  await expect(hint).toHaveCount(0);
  await expect(buttons).toHaveText(["Cancelar", "Salvar"]);
  for (const button of await buttons.all())
    assert(
      (await height(button)) >= 44 && (await button.boundingBox())!.width >= 44,
      "a finger's target",
    );
  await press(buttons.first());
  await expect(editor).toHaveCount(0);
  await expect(
    page.locator("[data-chat-message]").filter({ hasText: MINE.ana }),
  ).toHaveCount(1);
  await press((await hold(page, MINE.ana)).locator("[data-sheet-edit]"));
  await editor.locator("textarea").fill("Reviso o texto amanhã.");
  await page.screenshot({ path: `${output}/edit-buttons.png` });
  await press(buttons.last());
  await expect(editor).toHaveCount(0);
  await expect(
    page
      .locator("[data-chat-message]")
      .filter({ hasText: "Reviso o texto amanhã." }),
  ).toHaveCount(1);
  MINE.ana = "Reviso o texto amanhã.";
});

await trial("the mention list", `/b/${room}?t=${thread}`, async (page, who) => {
  const field = page.locator("[data-composer] textarea").first();
  await field.tap();
  await field.pressSequentially("Bom dia @");
  const rows = page.locator("[data-composer-suggestions] [role=option]");
  await expect(rows.last()).toContainText("@room");
  const boxes = await rows.evaluateAll((all) =>
    all.map((one) => {
      const { top, bottom } = one.getBoundingClientRect();
      return { top, bottom };
    }),
  );
  assert(boxes.length >= 3, "two people and @room");
  const heights = boxes.map(({ top, bottom }) => Math.round(bottom - top)),
    apart = Math.round(boxes.at(-1)!.top - boxes.at(-2)!.bottom);
  if (who === "ana") {
    assert(Math.min(...heights) >= 44, `rows of ${heights.join(", ")}`);
    assert(apart >= 8, `@room is ${apart}px from the row before`);
  } else {
    assert(Math.max(...heights) < 44, `rows of ${heights.join(", ")}`);
    assert.equal(apart, 0);
  }
});

// The system's Back with something open over the conversation. With the flag it closes the one on top, and the next Back
// leaves the page: no entry stays. Without it, Back leaves at once, as today.
type Step = { open(page: Page, who: Who): Promise<void>; shows: string };
const mine = (page: Page, who: Who) =>
  (new URL(page.url()).searchParams.has("t") ? MINE : MAIN)[who];
const sheetRow = (row: string) => async (page: Page, who: Who) =>
  press((await hold(page, mine(page, who))).locator(row));
const tapOn = (selector: string) => (page: Page) =>
  press(page.locator(`${selector}:visible`).first());
const OVER: Record<string, Step[]> = {
  "the sheet": [
    {
      open: async (page, who) => void (await hold(page, mine(page, who))),
      shows: "[data-message-sheet]",
    },
  ],
  "the delete question": [
    { open: sheetRow("[data-sheet-delete]"), shows: "[role=alertdialog]" },
  ],
  "the editor and its emoji": [
    { open: sheetRow("[data-sheet-edit]"), shows: "[data-message-editor]" },
    {
      open: tapOn("[data-message-editor-emoji]"),
      shows: "[data-emoji-picker]",
    },
  ],
  "the emoji of the field": [
    { open: tapOn("[data-composer-emoji]"), shows: "[data-emoji-picker]" },
  ],
  "the plus menu": [
    {
      open: tapOn("[data-composer-more]"),
      shows: "[data-composer] [role=menu]",
    },
  ],
  "the forward selection and its list": [
    {
      open: sheetRow("[data-sheet-forward]"),
      shows: "[data-forward-bar] [role=toolbar]",
    },
    { open: tapOn("[data-forward-open]"), shows: "[data-forward-picker]" },
  ],
};
const PLACES = [
  { at: "", path: `/b/${room}?t=${thread}`, tabs: 0 },
  { at: " with the tabs", path: `/b/${room}`, tabs: 1 },
];
for (const { at, path, tabs } of PLACES)
  for (const [name, steps] of Object.entries(OVER))
    await trial(`Back closes ${name}${at}`, path, async (page, who) => {
      const url = page.url(),
        foot = page.locator("[data-phone-room-tabs]:visible");
      await expect(foot).toHaveCount(who === "ana" ? tabs : 0);
      for (const step of steps) {
        await step.open(page, who);
        await expect(page.locator(step.shows).first()).toBeVisible();
      }
      await page.waitForTimeout(500);
      await page.screenshot({
        path: `${output}/open-${`${name}${at}`.replaceAll(" ", "-")}-${who}.png`,
      });
      if (who === "ana") {
        for (const [index, step] of [...steps.entries()].reverse()) {
          await page.goBack();
          await expect(page.locator(`${step.shows}:visible`)).toHaveCount(0);
          assert.equal(page.url(), url, "Back left the conversation");
          if (index)
            await expect(
              page.locator(steps[index - 1]!.shows).first(),
            ).toBeVisible();
          await page.waitForTimeout(700);
        }
        await expect(foot).toHaveCount(tabs);
        // Forward opens nothing and leaves no entry.
        await page.evaluate(() => history.forward());
        await page.waitForTimeout(700);
        assert.equal(page.url(), url);
        await expect(page.locator(`${steps[0]!.shows}:visible`)).toHaveCount(0);
      }
      await page.goBack();
      await expect.poll(() => page.url()).toBe("about:blank");
    });

// Back is no Cancelar: what was typed is there the next time, also after another tab of the room.
await trial(
  "Back keeps the words of an edit",
  `/b/${room}`,
  async (page, who) => {
    if (who === "bia") return;
    const box = page.locator("[data-message-editor] textarea"),
      edit = async (text: string) => {
        await sheetRow("[data-sheet-edit]")(page, who);
        await expect(box).toHaveValue(text);
      },
      tab = (id: string) =>
        press(page.locator(`[data-phone-room-tab="${id}"]:visible`));
    const typed = "Levo as fotos e o bolo.";
    await edit(MAIN.ana);
    await box.fill(typed);
    await page.waitForTimeout(700);
    await page.goBack();
    await expect(box).toHaveCount(0);
    await edit(typed);
    await box.blur();
    await tab("threads");
    await expect(page.locator("[data-room-layout]")).toHaveAttribute(
      "data-sheet",
      "side",
    );
    await tab("chat");
    await expect(page.locator("[data-room-layout]")).not.toHaveAttribute(
      "data-sheet",
      "side",
    );
    await expect(box).toHaveCount(0);
    await edit(typed);
    await press(page.locator("[data-message-editor-cancel]"));
    await expect(box).toHaveCount(0);
    await edit(MAIN.ana);
  },
);

await trial(
  "answer from the sheet",
  `/b/${room}?t=${thread}`,
  async (page, who) => {
    const entries = () =>
      page.evaluate(() => history.state?.vbPhoneLayer ?? null);
    await sheetRow("[data-sheet-reply]")(page, who);
    await expect(page.locator("[data-message-sheet]")).toHaveCount(0);
    await expect(
      page.locator("[data-composer] textarea").first(),
    ).toBeFocused();
    await page.waitForTimeout(700);
    assert.equal(await entries(), null);
    await page.goBack();
    await expect.poll(() => page.url()).toBe("about:blank");
  },
);

// Ana marks the thread; then Bia opens it.
await trial("a done thread", `/b/${room}?t=${long}`, async (page, who) => {
  const card = page.locator("[data-chat-end]");
  if (who === "bia") {
    await expect(card).toContainText("✓ Agent fez");
    return;
  }
  await press(page.locator("[data-phone-bar-place]"));
  await press(page.locator("[data-phone-map-more]"));
  // The room hears of it later: what shows now is what the phone draws by itself.
  held = Promise.withResolvers();
  await press(
    page.locator("[data-phone-map]").getByRole("radio", { name: "Feito" }),
  );
  await expect(page.locator("[data-phone-bar-line]")).toHaveText(
    "Feito · Produto",
    { timeout: 2_000 },
  );
  await expect(card).toHaveCount(0);
  release();
  await expect(card).toBeVisible();
  await expect(card).toContainText("Feito");
  await expect(card).not.toContainText("Agent");
});

await writeFile(`${output}/results.json`, JSON.stringify({ broken }, null, 2));
await browser.close();
assert.equal(broken.length, 0, `\n${broken.join("\n")}`);
console.log("phone conversation: done");
