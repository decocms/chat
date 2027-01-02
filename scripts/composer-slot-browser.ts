// The composer's one slot (web/features/composer/ComposerSlot.svelte), in real Chromium against a real loopback Worker.
// CI runs it with the composer-paste suite. One person's room at 1440, 390 and 360 px, light and dark: each state, two at
// once and what comes back, an open request while the connection drops, and what you type while a row comes. At every
// step there is at most one row, of one height, and nothing is wider than the screen. It saves a picture of each state.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  chromium,
  expect as baseExpect,
  type Locator,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";
import { connectTestAgent } from "./test-agent";

const expect = baseExpect.configure({ timeout: 20_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-composer-slot";
await mkdir(output, { recursive: true });

const ANA = "ana-slot@example.test",
  CAIO = "caio-slot@example.test",
  // No agent of theirs: "Ligue seu agent" takes the composer's place in their Inbox.
  DORA = "dora-slot@example.test";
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
    assert(response.ok, `${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  }
};
type Wait = {
  ref: string;
  text: string;
  author: string;
  author_name: string | null;
  about?: string;
};
const STUCK: Wait = {
  ref: "b999001",
  text: "Falta entrar na conta de testes.",
  author: ANA,
  author_name: null,
};
// Far past the newest message, so opening the room does not read it.
const MESSAGE: Wait = {
  ref: "m999002",
  text: "consegue revisar o texto da página de preços antes das 15h?",
  author: CAIO,
  author_name: "Caio Reis",
};
const review = (n: number, text: string, msg: number): Wait => ({
  ref: `t999${n}`,
  text,
  author: "ai",
  author_name: null,
  about: JSON.stringify({ agent: "claude", msg }),
});

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const report: string[] = [];
/** The steps that failed: each one runs, and the run says all of them at its end. */
const broken: string[] = [];
const records: unknown[] = [];
let shown: Page | null = null,
  step = "start";

async function run(width: number, scheme: "light" | "dark") {
  const phone = width < 500,
    tag = `${scheme}-${width}`;
  const { id: room } = await post("/api/books", { title: "Site novo" });
  await post(`/api/books/${room}/members`, { email: CAIO });
  await post(`/api/books/${room}/invite`, { yes: true }, CAIO);
  for (let i = 0; i < 12; i++)
    await post(
      `/api/books/${room}/post`,
      {
        text:
          i % 2
            ? `Combinado, olho o item ${(i + 1) / 2} depois do almoço.`
            : `Item ${i / 2 + 1} da lista fechado: texto revisado e imagens no lugar.`,
        thread: "main",
      },
      i % 2 ? CAIO : ANA,
    );
  const agent = await connectTestAgent(base, ANA, "Claude Code");
  await agent.switchOn(room!);
  /** The requests of this step, to close what is left of them. */
  let made: number[] = [];
  const ask = async (text: string, choices: string[], multi = false) => {
    const out = (await agent("post", {
      room_id: room,
      text,
      choices,
      ...(multi ? { multi: true } : {}),
    })) as { id?: number };
    assert(out.id, `no question: ${JSON.stringify(out)}`);
    made.push(out.id);
    return out.id;
  };
  const answer = async (id: number) =>
    (
      (await agent("permission_wait", {
        room_id: room,
        message_id: id,
        timeout_seconds: 8,
      })) as { text?: string }
    ).text;

  const context = await browser.newContext({
    viewport: { width, height: phone ? 800 : 900 },
    locale: "pt-BR",
    colorScheme: scheme,
    deviceScaleFactor: phone ? 2 : 1,
    ...(phone ? { isMobile: true, hasTouch: true } : {}),
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: base,
  });
  await context.addCookies([
    { name: "dev_as", value: encodeURIComponent(ANA), url: base },
    { name: "vb_lang", value: "pt", url: base },
  ]);
  const page = await context.newPage();
  shown = page;
  const said: string[] = [];
  page.on("console", (one) => said.push(`${one.type()}: ${one.text()}`));
  page.on("pageerror", (one) => said.push(`pageerror: ${one}`));
  page.on("requestfailed", (one) => said.push(`failed: ${one.url()}`));
  await page.addInitScript(() => {
    const log: unknown[][] = [],
      ids = new WeakMap<object, number>();
    let n = 0;
    const id = (node: object | null | undefined) =>
      node ? (ids.get(node) ?? (ids.set(node, ++n), n)) : null;
    const add = (what: string, ...more: unknown[]) =>
      log.push([Math.round(performance.now()), what, ...more]);
    Object.assign(window, { pressLog: log });
    const where = (event: Event) => {
      const node = event.target as Element | null;
      return [
        node
          ?.closest?.("[data-slot-action]")
          ?.getAttribute("data-slot-action") ?? node?.tagName,
        id(node?.closest?.("[data-slot-row]")),
      ];
    };
    for (const type of ["pointerdown", "pointerup", "click"]) {
      addEventListener(type, (event) => add(type, ...where(event)), true);
      addEventListener(type, (event) =>
        add(`${type} came through`, event.defaultPrevented),
      );
    }
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      if (String(args[0]).includes("webgl")) add("webgl", this.width);
      return (get as (...all: unknown[]) => unknown).apply(this, args);
    } as never;
    const idle = window.requestIdleCallback.bind(window);
    window.requestIdleCallback = (run, options) =>
      idle((deadline) => {
        const at = performance.now();
        run(deadline);
        add("idle work ms", Math.round(performance.now() - at));
      }, options);
    new PerformanceObserver((list) => {
      for (const one of list.getEntries())
        add("long task", Math.round(one.startTime), Math.round(one.duration));
    }).observe({ type: "longtask", buffered: true });
    let before = "";
    const look = () => {
      const slot = document.querySelector(
          "[data-room-composer] [data-composer] [data-composer-slot]",
        ),
        now = JSON.stringify({
          slot: id(slot),
          row: id(slot?.querySelector("[data-slot-row]")),
          button: id(slot?.querySelector("[data-slot-action]")),
          kind: slot?.getAttribute("data-composer-slot"),
          waiting: slot?.getAttribute("data-slot-waiting"),
          title: slot?.querySelector("[data-slot-title]")?.textContent,
          detail: slot?.querySelector("[data-slot-detail]")?.textContent,
          open: slot
            ?.querySelector("[data-slot-action]")
            ?.getAttribute("aria-expanded"),
          card: id(slot?.querySelector("[data-ask-card]")),
        });
      if (now !== before) add("slot", JSON.parse((before = now)));
    };
    new MutationObserver(look).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  });
  let waits: Wait[] = [];
  await page.route(/\/api\/me(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const { "if-none-match": _, ...headers } = route.request().headers();
    const response = await route.fetch({ headers }).catch(() => null);
    if (!response) return route.abort();
    const value = await response.json();
    value.waits = [
      ...value.waits.filter(
        (wait: { ref: string }) => !/^[bmt]/.test(wait.ref),
      ),
      ...waits.map((wait) => ({
        ...wait,
        book_id: room,
        room: "Site novo",
        thread: "main",
        topic: null,
        ts: Date.now(),
      })),
    ];
    await route.fulfill({ response, json: value });
  });
  // As the server: the wait goes when the request comes.
  await page.route(/\/api\/waits\/resolve/, (route) => {
    const { ref } = route.request().postDataJSON() as { ref: string };
    waits = waits.filter((wait) => wait.ref !== ref);
    return route.fulfill({ json: { ok: true } });
  });

  // setOffline leaves the open sockets open: the drop closes them too.
  const sent: string[] = [];
  let down = false,
    late = 0;
  const sockets = new Set<WebSocketRoute>();
  await page.routeWebSocket(/.*/, (socket) => {
    if (down) return void socket.close();
    sockets.add(socket);
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      sent.push(String(message));
      server.send(message);
    });
    if (late) {
      const ms = late;
      server.onMessage((message) => {
        setTimeout(() => {
          try {
            socket.send(message);
          } catch {}
        }, ms);
      });
    }
    socket.onClose((code, reason) => {
      sockets.delete(socket);
      void server.close({ code: code === 1000 ? 1000 : 3000, reason });
    });
  });
  const drop = async (now: boolean) => {
    down = now;
    await context.setOffline(now);
    if (!now) return;
    for (const socket of sockets) await socket.close();
    sockets.clear();
  };

  // A phone's row has a short title, so what the message says fits under it.
  const ASKS = phone ? "Pergunta" : "Seu Claude pergunta";
  const FOR_YOU = phone ? "Pra você" : "Uma mensagem pra você";
  const composer = page.locator("[data-room-composer] [data-composer]"),
    field = composer.locator("textarea").first(),
    slot = composer.locator("[data-composer-slot]"),
    row = slot.locator("[data-slot-row]"),
    title = slot.locator("[data-slot-title] span:visible"),
    button = (key: string) => slot.locator(`[data-slot-action="${key}"]`),
    close = slot.locator("[data-slot-close]"),
    card = slot.locator("[data-ask-card]"),
    last = page.locator("[data-chat-timeline] [data-chat-message]").last();
  /** A press as a person makes it: after the 400 ms in which a new row takes none. */
  const press = async (target: Locator) => {
    await target.waitFor();
    await page.waitForTimeout(450);
    await (phone ? target.tap() : target.click());
  };
  const top = async (of: Locator) => (await of.boundingBox())!.y;
  /** Each title that the row shows from now on, in order, with the one that is there now: the page writes them down. A
   *  notice of 2 s ("Conectado") can come and go between two looks of the test, when the machine is busy. */
  const recordTitles = async () => {
    await page.evaluate(() => {
      const seen: { title: string; covers: boolean }[] = [];
      const look = () => {
        const slot = document.querySelector(
            "[data-room-composer] [data-composer] [data-composer-slot]",
          ),
          title = [
            ...(slot?.querySelectorAll("[data-slot-title] span") ?? []),
          ].find((span) => span.checkVisibility())?.textContent;
        if (slot && title && title !== seen.at(-1)?.title)
          seen.push({ title, covers: slot.hasAttribute("data-slot-covers") });
      };
      look();
      const watch = new MutationObserver(look);
      watch.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
      Object.assign(window, { slotTitles: seen });
    });
    return () =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              slotTitles: { title: string; covers: boolean }[];
            }
          ).slotTitles,
      );
  };
  /** One row at most, of one height, inside the screen, with its parts in it. */
  const check = async () => {
    const found = await page.evaluate(() => {
      const wide = document.documentElement.scrollWidth - innerWidth;
      const rows = [
        ...document.querySelectorAll<HTMLElement>("[data-slot-row]"),
      ].filter((node) => node.checkVisibility());
      return {
        wide,
        rows: rows.map((node) => {
          const box = node.getBoundingClientRect();
          const parts = [...node.querySelectorAll("button, [data-slot-title]")];
          const detail = node.querySelector("[data-slot-detail]");
          const icon = node.firstElementChild!.getBoundingClientRect(),
            glyph = node.firstElementChild!.querySelector("svg")!,
            text = node
              .querySelector("[data-slot-title]")!
              .getBoundingClientRect();
          return {
            height: box.height,
            shape: [
              icon.width,
              icon.height,
              glyph.getBoundingClientRect().width,
              Math.round(icon.left - box.left),
              Math.round(text.left - icon.right),
            ],
            // Each button: its height, and the points 21 px over, under and beside its middle that press it.
            buttons: [
              ...node.querySelectorAll<HTMLButtonElement>(
                "[data-slot-action]:enabled",
              ),
            ].map((one) => {
              const at = one.getBoundingClientRect(),
                x = at.left + at.width / 2,
                y = at.top + at.height / 2;
              return {
                key: one.dataset.slotAction,
                height: at.height,
                touch: [
                  [0, -21],
                  [0, 21],
                  [-21, 0],
                  [21, 0],
                ].filter(([dx, dy]) =>
                  one.contains(document.elementFromPoint(x + dx!, y + dy!)),
                ).length,
              };
            }),
            hidden:
              !!detail &&
              detail.getBoundingClientRect().bottom >
                detail.parentElement!.getBoundingClientRect().bottom + 1,
            overflow: node.scrollWidth - node.clientWidth,
            out: parts.filter((part) => {
              const one = part.getBoundingClientRect();
              return one.left < box.left - 1 || one.right > box.right + 1;
            }).length,
            title:
              node.querySelector<HTMLElement>("[data-slot-title]")!.offsetWidth,
          };
        }),
      };
    });
    assert(found.rows.length <= 1, `${tag} ${step}: ${found.rows.length} rows`);
    assert(
      found.wide <= 0,
      `${tag} ${step}: the page is ${found.wide}px wider`,
    );
    for (const one of found.rows) {
      assert.equal(one.height, phone ? 60 : 52, `${tag} ${step}: row height`);
      // The icon's square, its glyph, the row's side space and the space to the text.
      assert.deepEqual(
        one.shape,
        [36, 36, 18, phone ? 12 : 8, 10],
        `${tag} ${step}: the icon`,
      );
      for (const { key, height, touch } of one.buttons) {
        assert.equal(height, 32, `${tag} ${step}: the height of ${key}`);
        assert.equal(touch, 4, `${tag} ${step}: ${key} is under 44 px`);
      }
      assert.equal(one.out, 0, `${tag} ${step}: a button is out of the row`);
      assert(one.overflow <= 0, `${tag} ${step}: the row scrolls sideways`);
      assert(!one.hidden, `${tag} ${step}: the title hides the detail`);
      assert(one.title >= 80, `${tag} ${step}: the title has ${one.title}px`);
    }
  };
  const shot = async (name: string) => {
    step = name;
    if (!phone) await page.mouse.move(5, 5);
    await page.waitForTimeout(350);
    await check();
    const picture = async (colors: "light" | "dark") => {
      const file = `${name}-${colors}-${width}`;
      await page.screenshot({ path: `${output}/${file}.png` });
      report.push(file);
    };
    await picture(scheme);
    if (width === 360) return;
    // The other colors move nothing, so they need a picture and not one more run.
    const other = scheme === "light" ? "dark" : "light";
    await page.emulateMedia({ colorScheme: other });
    await page.waitForTimeout(200);
    await picture(other);
    await page.emulateMedia({ colorScheme: scheme });
  };
  const open = async (next: Wait[]) => {
    waits = next;
    await page.goto(`${base}/b/${room}`);
    await expect(field).toBeVisible();
    await expect(last).toBeVisible();
    await page.waitForTimeout(800);
    for (
      let banner = page
        .locator("[data-agent-banners]")
        .getByRole("button", { name: "Fechar" });
      await banner.count();
    )
      await banner.first().click();
  };

  /** What a press must not do, each from a clean room. One that fails does not stop the others. */
  let asks = 0;
  /** The room's messages come late by `late` ms, so the answered request stays on screen for longer after a reload. */
  async function late_presses() {
    const open2 = page.locator('[data-ask-option="1"]');
    const open1 = page.locator('[data-ask-option="0"]');
    for (const ms of [0, 1_000, 3_000])
      for (let i = 0; i < (ms ? 8 : 25); i++) {
        const one: Record<string, unknown> = { ms, i };
        try {
          late = 0;
          await open([]);
          await expect(slot).toHaveCount(0);
          const text = `old-${++asks}`;
          const id = await ask(
            `⏸ Seu Claude pede permissão: **Bash** · ${text}\n\`bun run ${text}\`\n\nSó vale a resposta da sua conta logada aqui.`,
            ["Aprovar", "Negar"],
          );
          await press(button("open"));
          await press(open2);
          await expect(slot).toHaveCount(0);
          one.before = await answer(id);
          await page.waitForTimeout(700);
          late = ms;
          sent.length = 0;
          await page.goto(`${base}/b/${room}`);
          // As fast as a press can be: on the button as soon as it is there, and on "Aprovar" after the 400 ms.
          one.old = await button("open")
            .waitFor({ timeout: 2_500 })
            .then(
              () => true,
              () => false,
            );
          if (one.old) {
            one.pressed = await button("open")
              .click({ timeout: 1_000 })
              .then(
                () => true,
                () => false,
              );
            one.card = await open1.waitFor({ timeout: 1_000 }).then(
              () => true,
              () => false,
            );
            if (ms && i === 0)
              await page.screenshot({ path: `${output}/old-card-${ms}.png` });
            if (one.card) {
              await page.waitForTimeout(430);
              one.aprovar = await open1.click({ timeout: 700 }).then(
                () => true,
                () => false,
              );
              await page.waitForTimeout(300);
              if (i === 0)
                await page.screenshot({ path: `${output}/old-sent-${ms}.png` });
            }
          }
          await page.waitForTimeout(ms + 1_500);
          one.sent = sent.filter((line) => line.includes("reply_to"));
          one.slotAfter = await slot.count();
          one.title = (await slot.count()) ? await title.innerText() : null;
          one.after = await answer(id);
          const read = JSON.stringify(
            await agent("read_room", { room_id: room, all: true }),
          );
          one.read = read.split(`"reply_to":${id}`).length - 1;
          await page.screenshot({
            path: `${output}/old-end-${ms}-${one.aprovar ? "pressed" : "not"}.png`,
          });
        } catch (error) {
          one.error = String(error).slice(0, 400);
        }
        one.log = await page
          .evaluate(() => (window as unknown as { pressLog: unknown }).pressLog)
          .catch(String);
        records.push(one);
        await writeFile(`${output}/press.json`, JSON.stringify(records));
        const { log: _, ...rest } = one;
        console.log(`REPEAT ${JSON.stringify(rest)}`);
      }
  }
  async function trials() {
    const option = (n: number) => page.locator(`[data-ask-option="${n}"]`),
      ONE = phone ? "Pede permissão" : "Seu Claude pede permissão",
      DENY = phone ? "Conta como Negar" : "O texto conta como Negar",
      permission = (word: string, command = `${word}-${++asks}`) =>
        ask(
          `⏸ Seu Claude pede permissão: **Bash** · ${command}\n\`bun run ${command}\`\n\nSó vale a resposta da sua conta logada aqui.`,
          ["Aprovar", "Negar"],
        ),
      gone = (id: number) =>
        agent("permission_close", { room_id: room, message_id: id });
    /** Still open and with no answer: "Negar" is the one it takes. */
    const deny = async (id: number) => {
      if (!(await card.count())) await press(button("open"));
      await press(option(1));
      await expect(slot).toHaveCount(0);
      assert.equal(await answer(id), "Negar", "it was answered before");
    };
    const goTo = (path: string) =>
      page.evaluate((to) => {
        history.pushState(null, "", to);
        dispatchEvent(new PopStateEvent("popstate", { state: null }));
      }, path);
    const { id: other } = process.env.REPEAT
      ? { id: room }
      : await post("/api/books", { title: "Outra sala" });
    const trial = async (name: string, run: () => Promise<void>) => {
      if (
        process.env.REPEAT &&
        name !== "the request on screen closes in the terminal" &&
        name !== "the connection drops while you write the answer"
      )
        return;
      step = name;
      said.length = 0;
      const had = broken.length,
        asked: number[] = [];
      made = asked;
      try {
        await open([]);
        await run();
      } catch (error) {
        const line = String(error).replace(/\u001b\[\d+m/g, "");
        broken.push(
          `${tag} ${name}: ${line.split("\n").slice(0, 6).join(" ")}`,
        );
        console.error(`composer slot ${broken.at(-1)}`);
        await page
          .screenshot({ path: `${output}/broken-${broken.length}.png` })
          .catch(() => {});
      }
      if (process.env.REPEAT) {
        const log = await page
          .evaluate(() => (window as unknown as { pressLog: unknown }).pressLog)
          .catch(String);
        records.push({
          name,
          failed: broken.length > had ? broken.at(-1) : null,
          log,
          said: [...said],
        });
        await writeFile(`${output}/press.json`, JSON.stringify(records));
      }
      await drop(false);
      for (const id of asked) await gone(id).catch(() => {});
    };

    await trial("a double tap on Responder", async () => {
      const id = await permission("publicar");
      await expect(title).toHaveText(ONE);
      await page.waitForTimeout(450);
      const box = (await button("open").boundingBox())!,
        x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      const hit = () =>
        phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
      await hit();
      await page.waitForTimeout(100);
      await hit();
      await expect(card).toBeVisible();
      await deny(id);
    });
    await trial("a press on Aprovar 100 ms after Responder", async () => {
      const id = await permission("publicar");
      await expect(title).toHaveText(ONE);
      await page.waitForTimeout(450);
      const pressed = await page.evaluate(async () => {
        const hit = (at: string) => {
          const node = document.querySelector(`[data-composer-slot] ${at}`);
          node?.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              detail: 2,
            }),
          );
          return !!node;
        };
        hit('[data-slot-action="open"]');
        await new Promise((done) => setTimeout(done, 100));
        return hit('[data-ask-option="0"]');
      });
      assert(pressed, "the card did not open");
      await page.waitForTimeout(500);
      await expect(card).toBeVisible();
      await deny(id);
    });
    await trial("Enter held on Responder", async () => {
      const id = await permission("publicar");
      await expect(title).toHaveText(ONE);
      await page.waitForTimeout(450);
      await button("open").focus();
      // `down` again with no `up` is the repeat of a key that is held.
      for (let i = 0; i < 20; i++) {
        await page.keyboard.down("Enter");
        await page.waitForTimeout(50);
      }
      await page.keyboard.up("Enter");
      await expect(card).toBeVisible();
      await deny(id);
    });
    await trial("the request on screen closes in the terminal", async () => {
      const first = await permission("apagar");
      const second = await permission("publicar");
      await expect(title).toHaveText(
        phone ? "2 pedidos" : "2 pedidos do seu Claude",
      );
      await press(button("open"));
      await expect(page.locator(`[data-ask="${first}"]`)).toBeVisible();
      await gone(first);
      await expect(title).toHaveText(ONE);
      await expect(card).toHaveCount(0);
      await shot("22-request-closed");
      await deny(second);
    });
    await trial("the connection drops while you write the answer", async () => {
      const id = await permission("publicar");
      await press(button("open"));
      await press(option(2));
      await expect(title).toHaveText(DENY);
      await field.fill("roda os testes antes");
      await drop(true);
      await page.waitForTimeout(4_000);
      await expect(title).toHaveText(DENY, { timeout: 1_000 });
      await expect(button("back")).toBeVisible();
      await shot("23-answer-offline");
      await drop(false);
      await press(button("back"));
      await field.fill("");
      await deny(id);
    });
    await trial("a file is too big while you write the answer", async () => {
      const id = await permission("publicar");
      const detail = slot.locator("[data-slot-detail]"),
        note = slot.locator("[data-slot-note]");
      const attach = (name: string) =>
        page
          .locator('[data-composer] input[type="file"]')
          .first()
          .setInputFiles({
            name,
            mimeType: "application/octet-stream",
            buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
          });
      await press(button("open"));
      await press(option(2));
      await expect(title).toHaveText(DENY);
      const says = await detail.innerText(),
        box = await row.boundingBox();
      await attach("grande-1.bin");
      await expect(note).toHaveText("Arquivo grande demais.");
      await expect(note).toHaveAttribute("role", "alert");
      await expect(title).toHaveText(DENY);
      assert.deepEqual(await row.boundingBox(), box, "the row moved");
      // A message that comes updates the room, and that does not end the error.
      await post(
        `/api/books/${room}/post`,
        { text: "Chegou agora.", thread: "main" },
        CAIO,
      );
      await expect(page.getByText("Chegou agora.").last()).toBeVisible();
      await page.waitForTimeout(100);
      await expect(note).toHaveText("Arquivo grande demais.", {
        timeout: 1_000,
      });
      await shot("28-field-error");
      // Its time ends: the detail comes back, and the error is nowhere.
      await expect(note).toHaveCount(0);
      await expect(detail).toHaveText(says);
      await expect(title).toHaveText(DENY);
      // Voltar works at once, and the error does not come again as a row.
      await attach("grande-2.bin");
      await expect(note).toHaveText("Arquivo grande demais.");
      await (phone ? button("back").tap() : button("back").click());
      await expect(title).toHaveText(ONE, { timeout: 1_000 });
      await page.waitForTimeout(1_200);
      await expect(title).toHaveText(ONE);
      await expect(slot).not.toHaveAttribute("data-slot-waiting");
      await deny(id);
    });
    await trial("Fechar sem responder fails with the card open", async () => {
      const first = await permission("publicar");
      await press(button("open"));
      await expect(card).toBeVisible();
      await drop(true);
      await press(close);
      await expect(title).toHaveText("Não deu para fechar.");
      await expect(card).toHaveCount(0);
      await shot("24-close-failed");
      // The keyboard on it holds its time. A request that comes now is not in "Tentar de novo".
      await page.keyboard.press("Tab");
      await button("result").focus();
      await drop(false);
      // The app connects again after a random time. Without its socket, the page does not have the second request yet.
      await expect.poll(() => sockets.size).toBeGreaterThan(0);
      const second = await permission("enviar");
      await expect(slot).toHaveAttribute("data-slot-waiting", "1");
      await page.waitForTimeout(2_000);
      await press(button("result"));
      // The two requests have the same title. The first one's row can still be there, and a press in the first 400 ms of
      // the second one's does nothing.
      await expect(slot.locator("[data-slot-detail]")).toHaveText(
        "Bash · enviar",
      );
      await expect(title).toHaveText(ONE);
      await press(button("open"));
      await expect(page.locator(`[data-ask="${second}"]`)).toBeVisible();
      await expect(page.locator("[data-ask-tabs]")).toHaveCount(0);
      await deny(second);
      void first;
    });
    await trial("Feito goes to the server when the page goes", async () => {
      // The page's own word: a request of a page that goes away may not reach the test. `true`: it outlives the page.
      const sent = () =>
        page.evaluate(() => sessionStorage.getItem("feito-sent") ?? "");
      await page.addInitScript(() => {
        const send = window.fetch;
        window.fetch = (input, init) => {
          const url = input instanceof Request ? input.url : String(input);
          if (url.includes("/api/waits/resolve"))
            sessionStorage.setItem(
              "feito-sent",
              `${sessionStorage.getItem("feito-sent") ?? ""}${
                (input instanceof Request ? input : init)?.keepalive
              } `,
            );
          return send(input, init);
        };
      });
      await open([MESSAGE]);
      await press(button("done"));
      await expect(title).toHaveText("Feito");
      assert.equal(await sent(), "");
      await page.reload();
      await expect.poll(sent, { timeout: 3_000 }).toBe("true ");
      await open([MESSAGE]);
      await press(button("done"));
      await expect(title).toHaveText("Feito");
      await goTo(`/b/${other}`);
      await expect.poll(sent, { timeout: 3_000 }).toBe("true true ");
    });
    await trial("Recarregar stays until it is solved", async () => {
      const file = await fetch(
        `${base}/api/books/${room}/files?name=notas.csv`,
        {
          method: "POST",
          headers: {
            "content-type": "text/csv",
            origin: base,
            cookie: `dev_as=${encodeURIComponent(ANA)}`,
          },
          body: "item,preco\nbase,10",
        },
      );
      assert(file.ok, `the file: ${file.status}`);
      await post(`/api/books/${room}/post`, {
        text: "Segue a planilha.",
        thread: "main",
        files: [((await file.json()) as { id: string }).id],
      });
      await open([MESSAGE]);
      // The browser that does not confirm a Back.
      await page.evaluate(() => {
        history.back = () => {};
      });
      const expand = page.locator("[data-file-expand]").last();
      await (phone ? expand.tap() : expand.click());
      const viewer = page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-file-viewer]") });
      await expect(viewer).toBeVisible();
      await viewer
        .getByRole("button", { name: "Fechar arquivo", exact: true })
        .click();
      await expect(title).toHaveText("O arquivo não fechou.");
      await expect(button("result")).toHaveText("Recarregar");
      await shot("26-reload");
      // After its 8 seconds what waits for you is first; then it comes back.
      await expect(title).toHaveText(FOR_YOU);
      await press(button("done"));
      await press(close);
      await expect(title).toHaveText("O arquivo não fechou.");
      const loaded = page.waitForEvent("load");
      await press(button("result"));
      await loaded;
    });
    await trial("Ligar is never under the row", async () => {
      const { id: inbox } = await post("/api/smart-inbox", {}, DORA);
      const theirs = await browser.newContext({
        viewport: { width, height: phone ? 800 : 900 },
        locale: "pt-BR",
        colorScheme: scheme,
        deviceScaleFactor: phone ? 2 : 1,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      try {
        await theirs.addCookies([
          { name: "dev_as", value: encodeURIComponent(DORA), url: base },
          { name: "vb_lang", value: "pt", url: base },
        ]);
        const view = await theirs.newPage();
        await view.goto(`${base}/b/${inbox}`);
        const turnOn = view.locator("[data-smart-agent-on]:visible");
        await turnOn.waitFor({ timeout: 45_000 });
        await view.waitForTimeout(1_000);
        await theirs.setOffline(true);
        const row = view.locator("[data-slot-row]:visible");
        await expect(row).toHaveCount(1);
        await view.waitForTimeout(400);
        await view.screenshot({ path: `${output}/27-inbox-off-${tag}.png` });
        report.push(`27-inbox-off-${tag}`);
        const [a, b] = [
          (await row.boundingBox())!,
          (await turnOn.boundingBox())!,
        ];
        assert(
          a.y + a.height <= b.y || b.y + b.height <= a.y,
          `the row (${a.y} to ${a.y + a.height}) is over Ligar (${b.y} to ${b.y + b.height})`,
        );
      } finally {
        await theirs.close();
      }
    });
    if (process.env.REPEAT) return;
    step = "after the trials";
    await open([]);
    await expect(slot).toHaveCount(0);
  }
  if (process.env.REPEAT) {
    const rate = Number(process.env.RATE);
    await page.route("**/api/**", async (route) => {
      if (late && route.request().url().includes(`/api/books/${room}`))
        await new Promise((done) => setTimeout(done, late));
      await route.fallback().catch(() => {});
    });
    await late_presses();
    console.log(
      `REPEAT rate ${rate}: ${records.length} steps, ${broken.length} failed`,
    );
    for (const line of broken) console.log(`REPEAT failed ${line}`);
    await context.close();
    return;
  }

  // Nothing: no row.
  await open([]);
  await expect(slot).toHaveCount(0);
  await shot("01-nothing");

  // A short result covers the end of the conversation: no message moves, and neither does the field.
  step = "copied";
  {
    const before = [await top(last), await top(field)],
      recorded = await recordTitles();
    if (phone) {
      await page.locator("[data-room-bar] [data-phone-more]").tap();
      await page.locator('[data-phone-more-item="link"]').tap();
    } else await page.locator("[data-main-copy-link]:visible").first().click();
    await expect
      .poll(recorded, { timeout: 20_000 })
      .toEqual([{ title: "Copiado", covers: true }]);
    await page.waitForTimeout(300);
    assert.deepEqual([await top(last), await top(field)], before, "it moved");
    await shot("02-copied");
    await expect(slot).toHaveCount(0);
    assert.deepEqual([await top(last), await top(field)], before, "it moved");
  }

  // A failure of the composer itself.
  step = "attachments";
  await page
    .locator('[data-composer] input[type="file"]')
    .first()
    .setInputFiles(
      Array.from({ length: 11 }, (_, i) => ({
        name: `foto-${i + 1}.txt`,
        mimeType: "text/plain",
        buffer: Buffer.from("x"),
      })),
    );
  await expect(slot).toHaveAttribute("role", "alert");
  await shot("03-attachments");
  await press(close);
  await expect(slot).toHaveCount(0);

  // What you type stays, with its focus, while a row comes, changes and goes.
  await open([MESSAGE]);
  await expect(slot).toHaveAttribute("data-composer-slot", "message");
  await shot("04-message");
  step = "typing under a row";
  await field.click();
  await field.fill("Reviso agora");
  await expect(title).toHaveText(FOR_YOU);
  const recorded = await recordTitles();
  await drop(true);
  await expect(title).toHaveText("Sem conexão");
  await expect(field).toHaveValue("Reviso agora");
  await expect(field).toBeFocused();
  await shot("05-offline");
  await drop(false);
  const titles = async () => (await recorded()).map((one) => one.title);
  await expect.poll(titles, { timeout: 20_000 }).toContain("Conectado");
  // On a slow machine the picture can show what comes after it.
  await shot("06-back");
  await expect(title).toHaveText(FOR_YOU);
  assert.deepEqual(await titles(), [
    FOR_YOU,
    "Sem conexão",
    "Conectado",
    FOR_YOU,
  ]);
  await expect(field).toHaveValue("Reviso agora");
  await expect(field).toBeFocused();
  await field.fill("");

  // Feito, then Desfazer: the message comes back. Feito again and left alone: it goes.
  step = "done";
  await press(button("done"));
  await expect(title).toHaveText("Feito");
  await shot("07-done");
  await press(button("result"));
  await expect(title).toHaveText(FOR_YOU);
  const resolved = page.waitForRequest(/\/api\/waits\/resolve/);
  await press(button("done"));
  await expect(title).toHaveText("Feito");
  await page.mouse.move(5, 5);
  await resolved;
  await expect(slot).toHaveCount(0);

  // The agent in the terminal is before the message, and the message before the review.
  await open([review(1, "Página de preços", 3), MESSAGE, STUCK]);
  await expect(slot).toHaveAttribute("data-composer-slot", "stuck");
  await shot("08-stuck");
  await press(button("done"));
  await expect(title).toHaveText("Feito");
  await press(close);
  await expect(slot).toHaveAttribute("data-composer-slot", "message");
  await press(button("done"));
  await press(close);
  await expect(slot).toHaveAttribute("data-composer-slot", "review");
  await shot("09-review");
  await open([
    review(1, "Página de preços", 3),
    review(2, "Fotos do catálogo", 5),
  ]);
  await expect(title).toHaveText("2 esperando você");
  await press(button("see"));
  await expect(button("see")).toHaveText("Próximo");
  await shot("10-reviews");
  // The button under the pointer, with the keyboard's focus, and with reduced motion.
  step = "the button's states";
  {
    const see = button("see"),
      style = (name: "backgroundColor" | "outline" | "transitionProperty") =>
        see.evaluate((node, name) => getComputedStyle(node)[name], name);
    if (!phone) {
      await page.mouse.move(5, 5);
      await page.waitForTimeout(250);
      const still = await style("backgroundColor");
      await see.hover();
      await page.waitForTimeout(250);
      assert.notEqual(await style("backgroundColor"), still, `${tag}: hover`);
      await page.screenshot({ path: `${output}/10-hover-${tag}.png` });
      await page.mouse.move(5, 5);
      await field.focus();
      await page.keyboard.press("Shift+Tab");
      for (
        let i = 0;
        i < 8 && !(await see.evaluate((node) => node.matches(":focus")));
        i++
      )
        await page.keyboard.press("Shift+Tab");
      await expect(see).toBeFocused();
      assert.match(await style("outline"), /solid 2px/, `${tag}: focus ring`);
      await page.screenshot({ path: `${output}/10-focus-${tag}.png` });
      await field.focus();
    }
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    assert.equal(await style("transitionProperty"), "none", `${tag}: motion`);
    await page.emulateMedia({
      colorScheme: scheme,
      reducedMotion: "no-preference",
    });
  }

  // A question arrives as one row, before the message that waits. It opens on a press.
  await open([MESSAGE]);
  await field.fill("rascunho");
  const question = await ask(
    "❓ Seu Claude pergunta · **Escopo**\nQuais páginas entram na primeira entrega?",
    ["Início", "Preços", "Contato"],
    true,
  );
  await expect(title).toHaveText(ASKS);
  await expect(card).toHaveCount(0);
  await expect(field).toHaveValue("rascunho");
  await shot("11-question");
  step = "question open";
  // The keys do nothing while it is folded, and never while you type.
  await field.press("1");
  await expect(field).toHaveValue(/1/);
  await field.fill("");
  await press(button("open"));
  await expect(card).toBeVisible();
  await press(page.locator('[data-ask-option="0"]'));
  await page.locator('[data-ask-option="2"]').click();
  await shot("12-question-open");
  // The connection drops: the open request does not move. Folded, the connection says so; back, the marks are there.
  await drop(true);
  await expect(slot).toHaveAttribute("data-slot-waiting", "2");
  await expect(card).toBeVisible();
  await shot("13-question-open-offline");
  if (phone) await press(button("open"));
  else {
    await page.locator('[data-ask-option="0"]').focus();
    await page.keyboard.press("Escape");
    await expect(field).toBeFocused();
  }
  await expect(card).toHaveCount(0);
  await expect(title).toHaveText("Sem conexão");
  await drop(false);
  await expect(title).toHaveText(ASKS);
  await press(button("open"));
  await expect(page.locator('[data-ask-option="0"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.locator('[data-ask-option="1"]')).toHaveAttribute(
    "aria-checked",
    "false",
  );
  // The send fails: the slot says so, then the question comes back with its marks.
  step = "answer failed";
  await drop(true);
  await page.waitForTimeout(300);
  await press(page.locator("[data-ask-confirm]"));
  await expect(title).toHaveText("Resposta não enviada.");
  await shot("14-answer-failed");
  await drop(false);
  await page.waitForTimeout(1_500);
  await press(close);
  await expect(title).toHaveText(ASKS);
  await press(button("open"));
  await expect(page.locator('[data-ask-option="2"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await press(page.locator("[data-ask-confirm]"));
  // Answered: what waited comes back.
  await expect(title).toHaveText(FOR_YOU);
  assert.equal(await answer(question), "Início · Contato");

  // Two requests: a slider. One alone answers from the keyboard, also through the field.
  step = "two requests";
  await open([]);
  const ids = [
    await ask("❓ Seu Claude pergunta · **Cor**\nQual cor no botão?", [
      "Verde",
      "Roxo",
    ]),
    await ask("❓ Seu Claude pergunta · **Prazo**\nEntrego hoje?", [
      "Hoje",
      "Amanhã",
    ]),
  ];
  await expect(title).toHaveText(
    phone ? "2 pedidos" : "2 pedidos do seu Claude",
  );
  await shot("15-two");
  await press(button("open"));
  await shot("16-two-open");
  if (phone) {
    await press(page.locator('[data-ask-option="1"]'));
    await press(page.locator('[data-ask-option="0"]'));
  } else {
    await page.keyboard.press("2");
    await page.waitForTimeout(450);
    await page.keyboard.press("1");
  }
  await expect(page.locator("[data-ask-review]")).toBeVisible();
  await shot("17-review-answers");
  await press(page.locator("[data-ask-send-all]"));
  await expect(slot).toHaveCount(0);
  assert.equal(await answer(ids[0]!), "Roxo");
  assert.equal(await answer(ids[1]!), "Hoje");

  step = "permission";
  const permission = await ask(
    "⏸ Seu Claude pede permissão: **Bash** · Publica a página de preços\n`bun run publicar --pagina precos`\n\nSó vale a resposta da sua conta logada aqui.",
    ["Aprovar", "Negar"],
  );
  await expect(title).toHaveText(
    phone ? "Pede permissão" : "Seu Claude pede permissão",
  );
  await shot("18-permission");
  await press(button("open"));
  await shot("19-permission-open");
  await press(page.locator('[data-ask-option="2"]'));
  await expect(field).toBeFocused();
  await expect(title).toHaveText(
    phone ? "Conta como Negar" : "O texto conta como Negar",
  );
  await expect(page.locator("[data-composer-reply]")).toHaveCount(0);
  await shot("20-permission-typing");
  await press(button("back"));
  await press(button("open"));
  await press(page.locator('[data-ask-option="0"]'));
  await expect(slot).toHaveCount(0);
  assert.equal(await answer(permission), "Aprovar");

  step = "close without answering";
  await ask("❓ Seu Claude pergunta\nSigo sem o banner?", ["Sim", "Não"]);
  await press(close);
  await expect(slot).toHaveCount(0);
  await page.reload();
  await expect(field).toBeVisible();
  await page.waitForTimeout(800);
  await expect(slot).toHaveCount(0);

  // One size of each kind is enough for what the finger and the keys do.
  if (width === 1440 ? scheme === "light" : width === 390 && scheme === "dark")
    await trials();

  // The home: on a phone the row is at the foot of the app; on a computer it is in the Inbox's composer, or in the bar
  // that takes its place.
  step = "home";
  waits = [MESSAGE];
  await page.goto(base);
  await page.waitForTimeout(2_000);
  await drop(true);
  const home = page.locator("[data-composer-slot]:visible");
  await expect(home.locator("[data-slot-title]")).toHaveText("Sem conexão");
  if (phone) await expect(home).toHaveAttribute("data-slot-place", "foot");
  await shot("21-home-offline");
  await drop(false);
  await context.close();
}

try {
  await post("/api/me", { name: "Ana Souza" });
  await post("/api/me/auto-approve", { on: false });
  await post("/api/me", { name: "Caio Reis" }, CAIO);
  await post("/api/me", { name: "Dora Lins" }, DORA);
  for (const [width, scheme] of [
    [1440, "light"],
    [390, "dark"],
    [360, "light"],
  ] as const) {
    await run(width, scheme);
    console.log(`composer slot ${scheme}-${width}: done`);
    if (process.env.REPEAT) break;
  }
  assert.equal(broken.length, 0, `\n${broken.join("\n")}`);
} catch (error) {
  console.error(`composer slot, at "${step}"`);
  await (shown as Page | null)
    ?.screenshot({ path: `${output}/failure.png` })
    .catch(() => {});
  throw error;
} finally {
  await writeFile(
    `${output}/results.json`,
    `${JSON.stringify(report, null, 2)}\n`,
  );
  await browser.close();
}
console.log(`composer slot: ${report.length} pictures`);
