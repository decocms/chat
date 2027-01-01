// Paste and drag & drop of images into the composer (Gimenes: "a very important feature"), in real Chromium
// against a real loopback Worker (DEV_EMAIL). CI runs it through `bun scripts/application-ci.ts --suite
// composer-paste` (.github/workflows/ci.yml, job browser-composer-paste), on pull requests and on main.
//
// Cases:
//  a  an image pasted with the caret in the composer's textarea attaches (a ClipboardEvent with a real DataTransfer)
//  a2 the same with a trusted Ctrl+V of an image put on the clipboard through the Clipboard API
//  b  an image pasted with the focus on a DM row of the home layout's DM list attaches to the open DM (#876)
//  c  an image pasted with the top bar's ⋮ menu open attaches (#879)
//  d  plain text pasted (trusted Ctrl+V) into the textarea is inserted and attaches nothing
//  e  a PNG dragged over the room shows the drop state, and dropping it attaches the image
//  f  a PNG dropped outside the room area (the app rail) attaches nothing: ComposerForm listens for drag and drop
//     on the room layout only
//  g  a sent message has its "via Decochat Web" before the room answers, and nothing in its row moves when it does
//     (a room at 1440 px, a DM at 390 px, where the label is a line of its own)
//  h  a file dropped on the feedback dialog, or on the dim around it, is the dialog's in every state: attached while
//     writing, refused while sending and after, never uploaded and lost, never the browser's nor the composer's
// Every case runs; the script fails at the end if any failed, and writes results.json and a screenshot per case.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect as baseExpect, type Page } from "@playwright/test";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-composer-paste";
await mkdir(output, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const results: Record<
  string,
  { ok: boolean; error?: string; detail?: unknown }
> = {};

async function person(email: string) {
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width: 1440, height: 900 },
  });
  context.setDefaultTimeout(30_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: base,
  });
  await context.addCookies([{ name: "vb_lang", value: "en", url: base }]);
  const page = await context.newPage();
  await page.goto(`${base}/api/dev/as?email=${encodeURIComponent(email)}`);
  return page;
}
const post = (page: Page, path: string, body: unknown) =>
  page.evaluate(
    async ([to, json]) =>
      (
        await fetch(to as string, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(json),
        })
      ).text(),
    [path, body] as const,
  );

const composer = (page: Page) => page.locator("[data-composer]").first();
const textarea = (page: Page) =>
  page.locator("[data-composer] textarea").first();
const attachments = (page: Page) =>
  page.locator("[data-composer] [data-composer-attachment]");

/** Opens a room or DM fresh (a reload drops the composer's attachments) and waits for its composer. */
async function open(page: Page, id: string) {
  await page.goto(`${base}/b/${id}`);
  await expect(textarea(page)).toBeVisible();
  // A first visit may open onboarding over the page.
  await page.waitForTimeout(500);
  if (await page.getByRole("dialog").count()) {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
}

/** Dispatches a ClipboardEvent whose DataTransfer holds a real PNG File on the focused element (or `selector`). */
const pastePng = (page: Page, selector?: string) =>
  page.evaluate(async (selector) => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 48;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "rgb(30,120,200)";
    ctx.fillRect(0, 0, 64, 48);
    const blob = await new Promise<Blob>((done) =>
      canvas.toBlob((b) => done(b!), "image/png"),
    );
    const data = new DataTransfer();
    data.items.add(new File([blob], "image.png", { type: "image/png" }));
    const target =
      (selector && document.querySelector(selector)) ||
      document.activeElement ||
      document.body;
    const event = new ClipboardEvent("paste", {
      clipboardData: data,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return {
      prevented: event.defaultPrevented,
      target: `${target.tagName.toLowerCase()}${target.getAttribute("data-slot") ? `[data-slot=${target.getAttribute("data-slot")}]` : ""}`,
    };
  }, selector);

/** Dispatches dragenter/dragover (and drop when `drop`) with a real PNG File at the centre of `selector`. */
const dragPng = (page: Page, selector: string, drop: boolean) =>
  page.evaluate(
    async ([selector, drop]) => {
      const target = document.querySelector(selector as string);
      if (!target) throw Error(`no ${selector}`);
      const canvas = document.createElement("canvas");
      canvas.width = 40;
      canvas.height = 40;
      canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
      const blob = await new Promise<Blob>((done) =>
        canvas.toBlob((b) => done(b!), "image/png"),
      );
      const data = new DataTransfer();
      data.items.add(new File([blob], "dropped.png", { type: "image/png" }));
      const box = target.getBoundingClientRect();
      const at = {
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
      };
      const fire = (type: string) => {
        const event = new DragEvent(type, {
          dataTransfer: data,
          bubbles: true,
          cancelable: true,
          ...at,
        });
        target.dispatchEvent(event);
        return event.defaultPrevented;
      };
      const entered = fire("dragenter"),
        over = fire("dragover");
      await new Promise((done) => requestAnimationFrame(() => done(null)));
      const dropState = !!document.querySelector(
        '[data-composer] > [role="status"]',
      );
      const dropped = drop ? fire("drop") : null;
      return { entered, over, dropState, dropped };
    },
    [selector, drop] as const,
  );

async function attached(page: Page, name: string) {
  await expect(attachments(page)).toHaveCount(1);
  await expect(attachments(page).first()).toContainText(/\.png/);
  // Uploaded through the real Worker: no "Uploading…" and no error/retry left on the card.
  await expect(attachments(page).first()).not.toContainText(
    /Uploading|Enviando|Try again|Tentar/,
  );
  await page.screenshot({ path: `${output}/${name}.png` });
}

async function run(name: string, fn: () => Promise<unknown>) {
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
  }
}

try {
  const ana = await person("ana@example.com"),
    bia = await person("bia@example.com");
  const room = JSON.parse(
    await post(ana, "/api/books", { title: "Paste and drop" }),
  ).id as string;
  assert(room, "no room");
  await post(ana, `/api/books/${room}/members`, { email: "bia@example.com" });
  await post(bia, `/api/books/${room}/invite`, { yes: true });
  const dm = JSON.parse(
    await post(ana, "/api/friends", { email: "bia@example.com" }),
  ).id as string;
  assert(dm?.startsWith("dm"), "no DM");
  const page = ana;

  await run("a-paste-image-caret-in-textarea", async () => {
    await open(page, room);
    await textarea(page).click();
    const result = await pastePng(page);
    assert.match(result.target, /^textarea\b/, "the paste went elsewhere");
    assert(result.prevented, "the composer did not take the pasted image");
    await attached(page, "a");
    return result;
  });

  await run("a2-trusted-ctrl-v-image", async () => {
    await open(page, room);
    await textarea(page).click();
    await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32;
      canvas.getContext("2d")!.fillRect(0, 0, 32, 32);
      const blob = await new Promise<Blob>((done) =>
        canvas.toBlob((b) => done(b!), "image/png"),
      );
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
    });
    await textarea(page).press("ControlOrMeta+V");
    await attached(page, "a2");
  });

  await run("b-paste-image-focus-on-dm-row", async () => {
    await open(page, dm);
    const row = page
      .locator(`[data-home-dms] a[href*="${dm}"], [data-home-dms] a`)
      .first();
    await row.focus();
    assert(
      await page.evaluate(
        () => !!document.activeElement?.closest("[data-home-dms]"),
      ),
      "the focus is not on the DM list",
    );
    const result = await pastePng(page);
    assert(result.prevented, "the composer did not take the pasted image");
    await attached(page, "b");
    return result;
  });

  await run("c-paste-image-topbar-menu-open", async () => {
    await open(page, room);
    // The top bar has no ⋮ on a computer now: the panel's "+" in the bar is the menu (side panel preview).
    // The panel shut: ⌥⌘B opens it (the bar has no ◫, Gimenes 2026-12-18).
    if (!(await page.locator("[data-side-panel-close]").count()))
      await page.keyboard.press("ControlOrMeta+Alt+KeyB");
    await textarea(page).click();
    await page
      .locator("[data-side-panel-header] [data-side-panel-add]")
      .click();
    await expect(page.getByRole("menu")).toBeVisible();
    const result = await pastePng(page);
    assert(result.prevented, "the composer did not take the pasted image");
    await page.keyboard.press("Escape");
    await attached(page, "c");
    return result;
  });

  await run("d-paste-text-inserts-text", async () => {
    await open(page, room);
    await textarea(page).click();
    const text = "pasted plain text 123";
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
    await textarea(page).press("ControlOrMeta+V");
    await expect(textarea(page)).toHaveValue(new RegExp(text));
    await page.waitForTimeout(500);
    await expect(attachments(page)).toHaveCount(0);
    await page.screenshot({ path: `${output}/d.png` });
  });

  await run("e-drag-over-room-then-drop-attaches", async () => {
    await open(page, room);
    const result = await dragPng(page, "[data-room-layout]", true);
    assert(result.over, "dragover over the room was not taken");
    assert(result.dropState, "no drop state while dragging over the room");
    assert(result.dropped, "the drop was not taken");
    await attached(page, "e");
    return result;
  });

  await run("f-drop-outside-room-attaches-nothing", async () => {
    await open(page, room);
    await expect(composer(page)).toBeVisible();
    // Outside the room layout: the app rail (AppNavigation), the shell's first column.
    const outside = await page.evaluate(() => {
      const shell = document.querySelector("[data-app-shell]");
      const candidate = [...(shell?.querySelectorAll("*") ?? [])].find(
        (element) =>
          element instanceof HTMLElement &&
          element.offsetWidth > 20 &&
          element.offsetHeight > 100 &&
          !element.closest("[data-room-layout]") &&
          !element.querySelector("[data-room-layout]"),
      );
      if (!candidate) return null;
      candidate.setAttribute("data-test-outside", "");
      return candidate.tagName;
    });
    assert(outside, "no element outside the room layout");
    const result = await dragPng(page, "[data-test-outside]", true);
    await page.waitForTimeout(1000);
    await expect(attachments(page)).toHaveCount(0);
    return { outside, ...result };
  });

  await run("h-feedback-dialog-keeps-every-drop", async () => {
    // Its two routes answer here: nothing is posted.
    let uploads = 0,
      sent: { files?: string[] } = {},
      release = () => {};
    const gate = new Promise<void>((done) => (release = done));
    await page.route("**/api/feedback/files", async (route) => {
      uploads++;
      await route.fulfill({
        json: { ok: true, id: uploads.toString(16).padStart(16, "0") },
      });
    });
    await page.route("**/api/feedback", async (route) => {
      sent = route.request().postDataJSON() as typeof sent;
      await gate;
      await route.fulfill({ json: { ok: true } });
    });
    const dim = '[data-slot="dialog-overlay"]',
      card = '[data-slot="dialog-content"]';
    const tiles = page.locator("[data-feedback-attachment]");
    const dropOn = async (selector: string) => {
      const result = await dragPng(page, selector, true);
      assert(
        result.over && result.dropped,
        `the browser would open a file dropped on ${selector}`,
      );
    };
    try {
      await open(page, room);
      await page.locator('[data-tour="guide"]').first().click();
      await page.locator("[data-guide-feedback]").click();
      await page.locator("[data-feedback-form] textarea").fill("It is stuck");
      // Writing: the form, the card's edges and the dim all attach, once each.
      let n = 0;
      for (const selector of ["[data-feedback-form]", card, dim]) {
        await dropOn(selector);
        await expect(tiles).toHaveCount(++n);
      }
      await page.locator('[data-feedback-form] button[type="submit"]').click();
      await expect.poll(() => sent.files?.length).toBe(3);
      // Sending: refused, so nothing goes up that the feedback does not name.
      for (const selector of ["[data-feedback-form]", card, dim])
        await dropOn(selector);
      await pastePng(page, "[data-feedback-form]");
      await page.waitForTimeout(300);
      await expect(tiles).toHaveCount(3);
      assert.equal(uploads, 3, "a file went up while sending");
      await page.screenshot({ path: `${output}/h-sending.png` });
      release();
      await expect(page.locator("[data-feedback-sent]")).toBeVisible();
      for (const selector of [card, dim]) await dropOn(selector);
      await page.waitForTimeout(300);
      assert.equal(uploads, 3, "a file went up after it was sent");
      await expect(attachments(page)).toHaveCount(0);
      await page.screenshot({ path: `${output}/h-sent.png` });
    } finally {
      release();
      await page.unroute("**/api/feedback/files");
      await page.unroute("**/api/feedback");
    }
  });

  await run("g-sent-row-keeps-its-source", async () => {
    // The page's sends (`room.command` over the content API) wait until the test lets them go.
    let release = () => {};
    let gate = Promise.resolve();
    await page.route("**/api/rpc", async (route) => {
      const body = route.request().postData() ?? "";
      if (body.includes('"room.command"') && body.includes("source at "))
        await gate;
      await route.continue();
    });
    const seen: unknown[] = [];
    for (const [id, width, height] of [
      [room, 1440, 900],
      [dm, 390, 844],
    ] as const) {
      gate = new Promise((done) => (release = done));
      await page.setViewportSize({ width, height });
      await open(page, id);
      const text = `source at ${width}`;
      await textarea(page).fill(text);
      await page
        .locator('[data-composer] button[type="submit"]:visible')
        .first()
        .click();
      const pending = page.locator("[data-outgoing='sending']", {
        hasText: text,
      });
      await expect(pending.locator("[data-sent-via]")).toContainText(
        "via Decochat Web",
      );
      // Past the row's pop-in.
      await page.waitForTimeout(800);
      const measure = (row: ReturnType<Page["locator"]>) =>
        row.evaluate((node) => {
          const top = node.getBoundingClientRect().top;
          return ["[data-message-head]", "[data-message-fold]"].map((part) => {
            const box = node.querySelector(part)!.getBoundingClientRect();
            return [box.top - top, box.height].map(Math.round);
          });
        });
      await pending.evaluate((node) => node.setAttribute("data-test-row", ""));
      const before = await measure(pending);
      await page.screenshot({ path: `${output}/g-${width}-sending.png` });
      release();
      // The same element, now the room's copy.
      const sent = page.locator("[data-test-row][data-chat-message]", {
        hasText: text,
      });
      await expect(sent.locator("[data-sent-via]")).toContainText(
        "via Decochat Web",
      );
      const after = await measure(sent);
      await page.screenshot({ path: `${output}/g-${width}-sent.png` });
      assert.deepEqual(after, before, `the row moved at ${width} px`);
      seen.push({ width, before });
    }
    await page.unroute("**/api/rpc");
    return seen;
  });
} finally {
  await writeFile(
    `${output}/results.json`,
    JSON.stringify(results, null, 2) + "\n",
  );
  await browser.close();
}
console.log(JSON.stringify(results, null, 2));
const failed = Object.entries(results).filter(([, r]) => !r.ok);
assert.equal(
  failed.length,
  0,
  `Failed: ${failed.map(([name]) => name).join(", ")}`,
);
