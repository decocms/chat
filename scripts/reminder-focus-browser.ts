// Lembretes keeps the keyboard's place when a row leaves, in real Chromium against a real loopback Worker. CI runs it
// with the composer-paste suite. The answer to a delete and the room's new list come in any order, so each case holds
// one of them. The reminders are real: no model answers here, so each has the error "couldn't read the file".
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect as baseExpect } from "@playwright/test";
import { browserFixtures, openRoomPane } from "./browser-fixtures";
import { receivedFrame } from "./room-frames";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-reminder-focus";
await mkdir(output, { recursive: true });

const ANA = "ana-reminders@example.test";
const post = async (
  path: string,
  body: string,
  headers: Record<string, string> = { "content-type": "application/json" },
) => {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        origin: base,
        cookie: `dev_as=${encodeURIComponent(ANA)}`,
        ...headers,
      },
      body,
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

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const report: { name: string; ok: boolean; want: string; got: string }[] = [],
  errors: string[] = [];
let step = "start";
try {
  await post("/api/me", JSON.stringify({ name: "Ana Souza" }));
  for (const width of [390, 1440]) {
    step = `set up · ${width}`;
    const { id: room } = await post(
      "/api/books",
      JSON.stringify({ title: "Projeto Aurora" }),
    );
    await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        post(`/api/books/${room}/files`, `Resumo ${index + 1}.`, {
          "content-type": "text/markdown",
          "x-filename": encodeURIComponent(`reminders/resumo-${index + 1}.md`),
        }),
      ),
    );
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 900 },
      locale: "pt-BR",
      ...(width === 390 ? { isMobile: true, hasTouch: true } : {}),
    });
    context.setDefaultTimeout(30_000);
    await browserFixtures(context, base);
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
    });
    // The frames of this kind wait until `release`.
    let hold: "answer" | "list" | null = null,
      held: (() => void)[] = [];
    await context.routeWebSocket(/^wss?:/, (socket) => {
      const server = socket.connectToServer();
      server.onMessage((raw) => {
        const frame = receivedFrame(raw),
          kind =
            frame?.kind === "response"
              ? "answer"
              : frame?.event.t === "reminders"
                ? "list"
                : null;
        if (hold && kind === hold) held.push(() => socket.send(raw));
        else socket.send(raw);
      });
    });
    const release = () => {
      hold = null;
      for (const send of held) send();
      held = [];
    };
    const page = await context.newPage();
    page.on("pageerror", (error) =>
      errors.push(`${step}: ${error.stack || error.message}`),
    );
    await page.goto(`${base}/b/${room}`);
    await openRoomPane(page, "reminders");
    const panel = page.locator("[data-reminders-panel]"),
      question = page.getByRole("alertdialog"),
      open = (id: string) => `data-rem-open=${id}`,
      button = (name: string) =>
        panel.locator(`[${name.replace("=", '="')}"]`).first(),
      rows = () =>
        panel
          .locator("[data-rem-open]")
          .evaluateAll((all) =>
            all.map((row) => row.getAttribute("data-rem-open")!),
          );
    await expect(panel.locator("[data-rem-open]")).toHaveCount(8);
    const focused = () =>
      page.evaluate(() => {
        const at = document.activeElement;
        const mark = [...(at?.attributes ?? [])].find((attribute) =>
          attribute.name.startsWith("data-rem-"),
        );
        return mark ? `${mark.name}=${mark.value}` : at?.id || `${at?.tagName}`;
      });
    /** The focus gets to `want`, and it is still there half a second later. */
    const check = async (name: string, want: string) => {
      await expect
        .poll(focused, { timeout: 3_000 })
        .toBe(want)
        .catch(() => {});
      await page.waitForTimeout(500);
      const got = await focused(),
        ok = got === want;
      report.push({ name: `${name} · ${width}`, ok, want, got });
      console.log(`${ok ? "ok" : "WRONG"} ${name} · ${width}: ${got}`);
      if (!ok)
        await page.screenshot({
          path: `${output}/wrong-${report.length}.png`,
        });
    };
    const ask = async (id: string) => {
      await button(`data-rem-del=${id}`).focus();
      await page.keyboard.press("Enter");
      await expect(question).toBeVisible();
    };
    const confirm = async () => {
      await question.getByRole("button", { name: "Apagar lembrete" }).focus();
      await page.keyboard.press("Enter");
    };
    const gone = (id: string) =>
      expect(panel.locator(`[data-rem-open="${id}"]`)).toHaveCount(0);
    const elsewhere = (id: string) =>
      post(
        "/api/rpc",
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "room.command",
          params: { room, command: { t: "reminder.delete", id } },
        }),
      );

    step = `cancel · ${width}`;
    let list = await rows();
    await ask(list[1]);
    await page.keyboard.press("Escape");
    await expect(question).toBeHidden();
    await check("cancel goes back to the button", `data-rem-del=${list[1]}`);

    step = `the row leaves before the answer · ${width}`;
    hold = "answer";
    await ask(list[1]);
    await confirm();
    await gone(list[1]);
    release();
    await expect(question).toBeHidden();
    await check("the row leaves before the answer", open(list[2]));

    step = `the row leaves after the answer · ${width}`;
    list = await rows();
    hold = "list";
    await ask(list[1]);
    await confirm();
    await expect(question).toBeHidden();
    await check("the answer, and the row is still there", open(list[2]));
    release();
    await gone(list[1]);
    await check("the row leaves after the answer", open(list[2]));

    step = `no wait · ${width}`;
    list = await rows();
    await ask(list[1]);
    await confirm();
    await gone(list[1]);
    await expect(question).toBeHidden();
    await check("the two together", open(list[2]));

    step = `the last row · ${width}`;
    list = await rows();
    await ask(list.at(-1)!);
    await confirm();
    await gone(list.at(-1)!);
    await expect(question).toBeHidden();
    await check("the last row goes to the previous one", open(list.at(-2)!));

    step = `another device · ${width}`;
    list = await rows();
    await button(`data-rem-edit=${list[1]}`).focus();
    await elsewhere(list[1]);
    await gone(list[1]);
    await check("another device deletes the focused row", open(list[2]));
    list = await rows();
    await button(`data-rem-edit=${list[0]}`).focus();
    await elsewhere(list[1]);
    await gone(list[1]);
    await check(
      "another device deletes another row",
      `data-rem-edit=${list[0]}`,
    );

    step = `another device, with the question open · ${width}`;
    list = await rows();
    await ask(list[0]);
    await elsewhere(list[0]);
    await gone(list[0]);
    await page.keyboard.press("Escape");
    await expect(question).toBeHidden();
    await check("its row left while the question was open", open(list[1]));

    step = `the only row · ${width}`;
    list = await rows();
    assert.equal(list.length, 1);
    await ask(list[0]);
    await confirm();
    await gone(list[0]);
    await expect(question).toBeHidden();
    await check("the only row goes to Novo lembrete", "remNew");
    await context.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(
    report.filter((item) => !item.ok),
    [],
  );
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
    JSON.stringify({ errors, report }, null, 2),
  );
  await browser.close();
}
