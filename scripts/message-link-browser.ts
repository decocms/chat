// A link to a message (/b/<room>?t=<thread>#m<id>) goes to the message also when the server's answer comes while the
// chat scrolls to it, in real Chromium against a real loopback Worker. CI runs it with the Inbox suite. The room is
// saved on the device, so the scroll starts from the saved copy. The answers wait until the scroll has started, plus
// each of DELAYS.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect as baseExpect } from "@playwright/test";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-message-link";
await mkdir(output, { recursive: true });

const ANA = "ana-link@example.test",
  BRUNO = "bruno-link@example.test",
  /** After the scroll to the message starts, in ms. */
  DELAYS = [0, 100, 250, 1_500];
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
    /** The chat's scroll position, frame by frame, from the moment that the message lights up. */
    __link: { at: number | null; tops: number[] };
    linkStarted(): Promise<void>;
  }
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const report: Record<string, unknown>[] = [],
  problems: string[] = [],
  errors: string[] = [];
let step = "start";
try {
  for (const [email, name] of [
    [ANA, "Ana Souza"],
    [BRUNO, "Bruno Lima"],
  ])
    await post("/api/me", { name }, email);
  const { id: room } = await post("/api/books", { title: "Projeto Aurora" });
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
  for (let index = 1; index <= 70; index++)
    await post(
      `/api/books/${room}/post`,
      {
        text: `Item ${index} fechado.\n\nRevisei o texto e deixei dois comentários na página.\n\nVeja quando puder.\n\nObrigada!`,
        thread,
      },
      ANA,
    );

  for (const width of [390, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 900 },
      locale: "pt-BR",
      ...(width === 390 ? { isMobile: true, hasTouch: true } : {}),
    });
    context.setDefaultTimeout(30_000);
    await context.addCookies([
      { name: "dev_as", value: encodeURIComponent(ANA), url: base },
      { name: "vb_lang", value: "pt", url: base },
    ]);
    // While `gate` waits, the server's answers wait. The page's own code does not.
    let gate: Promise<void> | null = null,
      open = () => {},
      delay = 0,
      started = false;
    await context.exposeFunction("linkStarted", () => {
      started = true;
      setTimeout(open, delay);
    });
    await context.addInitScript(() => {
      try {
        localStorage.setItem("vb:preview-welcome", "0");
        localStorage.setItem("vb:welcome-done", "1");
      } catch {
        /* about:blank has no storage. */
      }
      window.__link = { at: null, tops: [] };
      document.addEventListener(
        "vb:message-highlight",
        () => {
          if (window.__link.at !== null) return;
          window.__link.at = performance.now();
          void window.linkStarted();
          const frame = () => {
            const chat = document.querySelector("[data-room-chat]");
            if (chat) window.__link.tops.push(Math.round(chat.scrollTop));
            if (window.__link.tops.length < 240) requestAnimationFrame(frame);
          };
          frame();
        },
        true,
      );
    });
    await context.route(/\/api\/(rpc|books\/)/, async (route) => {
      await gate;
      await route.continue().catch(() => {});
    });
    await context.routeWebSocket(/^wss?:/, (socket) => {
      const server = socket.connectToServer();
      server.onMessage(async (frame) => {
        await gate;
        socket.send(frame);
      });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) =>
      errors.push(`${step}: ${error.stack || error.message}`),
    );
    const chat = page.locator("[data-room-chat]"),
      row = (text: string) =>
        chat.locator("[data-chat-row]", { hasText: text }).first();
    step = `the room is saved · ${width}`;
    await page.goto(`${base}/b/${room}?t=${thread}`);
    await expect(row("Item 70 fechado.")).toBeVisible();
    // The message is in the rows that the thread draws first (8 on a phone, 20 on a computer), above the screen.
    const target = chat
      .locator("[data-chat-row]")
      .nth(width === 390 ? -7 : -15);
    await expect(target).toContainText("fechado.");
    const link = Number(await target.getAttribute("data-chat-row"));
    await page.waitForTimeout(3_000);
    for (delay of DELAYS) {
      const name = `answer ${delay} ms after the scroll starts · ${width}`;
      step = name;
      await page.goto("about:blank");
      started = false;
      gate = new Promise<void>((done) => (open = done));
      // The saved copy did not draw: the answers come, and the case says it.
      const late = setTimeout(open, 15_000);
      await page.goto(`${base}/b/${room}?t=${thread}#m${link}`);
      await expect(chat.locator(`#m${link}`)).toBeAttached();
      await expect.poll(() => started).toBe(true);
      await gate;
      clearTimeout(late);
      gate = null;
      await page.waitForTimeout(3_000);
      const found = await chat.locator(`#m${link}`).evaluate((node) => {
        const chat = node.closest("[data-room-chat]")!,
          box = node.getBoundingClientRect(),
          frame = chat.getBoundingClientRect();
        return {
          // From the middle of the chat, in px.
          off: Math.round(
            box.top + box.height / 2 - (frame.top + frame.height / 2),
          ),
          seen: box.bottom > frame.top && box.top < frame.bottom,
          tops: window.__link.tops.filter(
            (top, index, all) => top !== all[index - 1],
          ),
        };
      });
      const good = found.seen && Math.abs(found.off) < 60;
      report.push({ name, good, ...found });
      console.log(
        `${good ? "ok" : "WRONG"} ${name}: ${found.off} px from the middle`,
      );
      if (!good) {
        problems.push(`${name}: ${found.off} px from the middle`);
        await page.screenshot({
          path: `${output}/wrong-${width}-${delay}.png`,
        });
      }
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
