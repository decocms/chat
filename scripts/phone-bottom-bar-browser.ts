// The phone's bottom bar in a room (web/features/phone-bar, docs/design.md "The phone's bottom bar"), in real Chromium
// against a real loopback Worker. CI runs it with the application suite. The flag is on for the Worker's DEV_EMAIL
// (src/flags.ts phoneBarOn) and off for everybody else, so the same room is also opened by a person without it: that
// phone must have today's bars. Each trial starts from a clean page; one that fails does not stop the others.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  chromium,
  expect as baseExpect,
  type Locator,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";
import { seedPhoneBar } from "./phone-bottom-bar-seed";

const expect = baseExpect.configure({ timeout: 20_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-phone-bottom-bar";
const state = process.env.TEST_WORKER_STATE;
await mkdir(output, { recursive: true });

/** One statement on the Worker's local D1 (as scripts/refs-chips-browser.ts): the receive-only room is an old kind that
 *  no route makes any more. */
function d1(sql: string) {
  for (let attempt = 1; ; attempt++) {
    const run = Bun.spawnSync(
      [
        process.execPath,
        "x",
        "--no-install",
        "wrangler",
        "d1",
        "execute",
        "chat",
        "--local",
        "--persist-to",
        state!,
        "--command",
        sql,
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    if (run.exitCode === 0) return;
    const error = run.stderr.toString();
    if (attempt >= 6 || !error.includes("SQLITE_BUSY"))
      throw Error(`d1: ${error.slice(0, 400)}`);
    Bun.sleepSync(250 * attempt);
  }
}

const me = (await (await fetch(`${base}/api/me`)).json()) as {
  email: string;
  flags?: { phone_bar?: boolean };
};
assert.equal(me.flags?.phone_bar, true, "the flag is on for DEV_EMAIL");
const seed = await seedPhoneBar(base, me.email);
const { room, thread, long, other, files, group, dm, archived } = seed;
const channel = `ch${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;
if (state) {
  const now = Date.now();
  d1(
    `INSERT INTO books (id,title,owner,created_at,updated_at) VALUES ('${channel}','chat','${me.email}',${now},${now});INSERT INTO members (book_id,email) VALUES ('${channel}','${me.email}')`,
  );
}

const browser = await chromium.launch({
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-gpu",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
/** The bar, or in a conversation the field or what has its place, floats over the room: what of the room is under it, where
 *  it must be over it. Empty: nothing. */
const under = (page: Page) =>
  page.evaluate(() => {
    const shown = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].filter((node) =>
        // A closed pane keeps its place and is `visibility: hidden`.
        node.checkVisibility({ visibilityProperty: true }),
      );
    const own = shown('[data-room-tabbar] [data-phone-room-bar="alone"]')[0],
      bar =
        own ??
        shown(
          "[data-room-composer] :is([data-composer], [data-archived-composer], [data-receive-only], [data-phone-read-only], [data-smart-agent-off]), [data-forward-bar] [role=toolbar]",
        )[0];
    if (!bar) return ["no bar and no field"];
    const foot = bar.getBoundingClientRect(),
      found: string[] = [];
    if (foot.left < 0 || foot.right > innerWidth || foot.bottom > innerHeight)
      found.push("the bar is out of the screen");
    for (const selector of [
      "[data-chat-latest]",
      "[data-chat-mention-next]",
      "[data-typing-indicator]",
      ...(own
        ? [
            "[data-composer-slot]",
            "[data-archived-composer]",
            "[data-receive-only]",
            "[data-forward-bar] [role=toolbar]",
            "[data-room-document]",
          ]
        : []),
    ])
      for (const node of shown(selector)) {
        const box = node.getBoundingClientRect();
        if (box.height && box.bottom > foot.top + 0.5)
          found.push(`${selector} ends ${box.bottom - foot.top}px under it`);
      }
    // At the end of the conversation the last message is all over the bar and over the card on it.
    const chat = shown("[data-room-chat]")[0];
    if (chat && !chat.inert) {
      if (chat.getBoundingClientRect().bottom < visualViewport!.height - 1)
        found.push("the conversation does not go on behind the bar");
      const card = document.querySelector("[data-room-composer]")!,
        top = Math.min(foot.top, card.getBoundingClientRect().top),
        last = [...chat.querySelectorAll("[data-chat-message]")].at(-1);
      // A short result covers the end of the conversation for its few seconds (ComposerSlot): its own row, and the 4px
      // over it, no more.
      const row = shown("[data-slot-covers]")[0],
        covered = row ? row.getBoundingClientRect().height + 4 : 0;
      if (chat.scrollHeight - chat.scrollTop - chat.clientHeight < 2 && last) {
        const end = last.getBoundingClientRect().bottom;
        if (end > top + covered + 0.5)
          found.push(`the last message ends ${end - top}px under it`);
      }
    }
    return found;
  });
const broken: string[] = [],
  pictures: string[] = [],
  seconds: Record<string, number> = {};
/** The open map: a place has one line, and the last thing at its foot is all in view. Where the screen is too small for all of
 *  it, the foot fades until you are at the end. */
async function mapFits(page: Page, id: string) {
  const end = page
      .locator(
        "[data-phone-map] :is([data-phone-map-place], [data-phone-map-agents], [data-phone-map-room])",
      )
      .last(),
    read = () =>
      end.evaluate((field) => {
        const scroller = field.closest<HTMLElement>(".overflow-y-auto")!,
          places = [
            ...document.querySelectorAll<HTMLElement>("[data-phone-map-place]"),
          ].filter((node) => node.dataset.phoneMapPlace !== "thread");
        return {
          folded: places
            .filter(
              (node) =>
                (node.querySelector(".break-words")?.getBoundingClientRect()
                  .height ?? 0) >
                1.6 * parseFloat(getComputedStyle(node).lineHeight),
            )
            .map((node) => node.innerText),
          cut:
            field.getBoundingClientRect().bottom >
            scroller.getBoundingClientRect().bottom + 0.5,
          fades: getComputedStyle(scroller).maskImage !== "none",
        };
      });
  const first = await read();
  assert.deepEqual(first.folded, [], `${id}: a place has two lines`);
  assert.equal(first.fades, first.cut, `${id}: the foot fades when it is cut`);
  await end.evaluate((field) => {
    const scroller = field.closest(".overflow-y-auto")!;
    scroller.scrollTop = scroller.scrollHeight;
  });
  await expect
    .poll(async () => {
      const { cut, fades } = await read();
      return { cut, fades };
    })
    .toEqual({ cut: false, fades: false });
}

/** The status of a thread in its drawer: every name can be read, in as many columns as there is room for. */
async function statusesFit(page: Page, id: string, columns: number) {
  const rows = await page
    .locator("[data-phone-map] [data-epic-status-choice]")
    .evaluateAll((all) =>
      all.map((row) => {
        const name = row.querySelector("span")!,
          box = row.getBoundingClientRect(),
          text = document.createRange();
        text.selectNodeContents(name);
        const words = text.getBoundingClientRect();
        return {
          name: name.innerText,
          left: Math.round(box.left),
          cut:
            name.scrollWidth > name.clientWidth ||
            words.top < box.top - 1 ||
            words.bottom > box.bottom + 1,
        };
      }),
    );
  assert.equal(rows.length, 4, `${id}: the statuses`);
  assert.deepEqual(
    rows.filter(({ cut }) => cut),
    [],
    `${id}: a status is cut`,
  );
  assert.equal(
    new Set(rows.map(({ left }) => left)).size,
    columns,
    `${id}: the columns of the statuses`,
  );
}

async function phone(
  email: string,
  look: {
    width: number;
    height?: number;
    scheme: "light" | "dark";
    lang?: "pt" | "en";
  },
) {
  const context = await browser.newContext({
    viewport: {
      width: look.width,
      height: look.height ?? (look.width === 360 ? 740 : 844),
    },
    locale: "pt-BR",
    colorScheme: look.scheme,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await context.grantPermissions(
    ["clipboard-read", "clipboard-write", "microphone"],
    { origin: base },
  );
  await context.addCookies([
    { name: "dev_as", value: encodeURIComponent(email), url: base },
    { name: "vb_lang", value: look.lang ?? "pt", url: base },
  ]);
  const page = await context.newPage();
  // A phone's keyboard: it covers the foot of the visual viewport only.
  await page.addInitScript(() => {
    const real = window.visualViewport!,
      fake = new EventTarget();
    let covered = 0;
    for (const key of [
      "width",
      "offsetLeft",
      "offsetTop",
      "pageLeft",
      "pageTop",
      "scale",
    ] as const)
      Object.defineProperty(fake, key, { get: () => real[key] });
    Object.defineProperty(fake, "height", {
      get: () => real.height - covered,
    });
    for (const type of ["resize", "scroll"])
      real.addEventListener(type, () => fake.dispatchEvent(new Event(type)));
    Object.defineProperty(window, "visualViewport", { get: () => fake });
    Reflect.set(window, "fakeKeyboard", (px: number) => {
      covered = px;
      fake.dispatchEvent(new Event("resize"));
    });
  });
  // setOffline leaves the open sockets open: the drop closes them too.
  let down = false;
  const sockets = new Set<WebSocketRoute>();
  await page.routeWebSocket(/.*/, (socket) => {
    if (down) return void socket.close();
    sockets.add(socket);
    const server = socket.connectToServer();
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
  return { context, page, drop };
}

async function run(width: number, scheme: "light" | "dark") {
  const tag = `${scheme}-${width}`;
  const { context, page, drop } = await phone(me.email, { width, scheme });
  // While the drawer is open its foot has the same bar.
  const bar = page.locator('[data-room-tabbar] [data-phone-room-bar="alone"]'),
    docked = page.locator(
      '[data-room-composer] [data-phone-room-bar="field"]:visible',
    ),
    place = page.locator(
      "[data-phone-bar-place]:visible:not([data-phone-map] *)",
    ),
    name = place.locator("[data-phone-bar-title]"),
    line = place.locator("[data-phone-bar-line]"),
    back = page.locator(
      "[data-phone-bar-back]:visible:not([data-phone-map] *)",
    ),
    pencil = page.locator(
      "[data-phone-bar-write]:visible:not([data-phone-map] *)",
    ),
    map = page.locator("[data-phone-map]"),
    composer = page.locator("[data-room-composer] [data-composer]"),
    field = composer.locator("textarea").first(),
    send = composer.locator("[data-composer-send]"),
    slot = page.locator("[data-room-composer] [data-composer-slot]"),
    layout = page.locator("[data-room-layout]");
  const roomTab = (id: string) =>
    page.locator(
      `[data-phone-room-tab="${id}"]:visible:not([data-phone-map] *)`,
    );
  const at = (path: string) =>
    expect
      .poll(() => {
        const url = new URL(page.url());
        return url.pathname + url.search;
      })
      .toBe(path);
  /** A press as a person makes it: after the time in which what just came up takes none. */
  const press = async (target: Locator) => {
    await target.waitFor();
    await page.waitForTimeout(700);
    await target.tap();
  };
  const open = async (path: string) => {
    await page.goto(`${base}${path}`);
    await expect(place).toBeVisible();
    await page.waitForTimeout(500);
  };
  const shot = async (id: string) => {
    await page.waitForTimeout(500);
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    assert(wide <= 0, `${id}: the page is ${wide}px wider than the screen`);
    // Every button of the bar and of the map takes a finger. The drawer's own handle is the design system's, and a filter
    // is 36px to the eye and 44px to a finger (ListPills).
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "[data-phone-room-bar] button, [data-phone-tabs] button, [data-phone-map] button:not([data-drawer-handle]), [data-home-drawer] button:not([data-drawer-handle], [data-list-pill])",
        ),
      ]
        .filter((node) => node.checkVisibility())
        .map((node) => {
          const box = node.getBoundingClientRect();
          return { text: node.innerText, w: box.width, h: box.height };
        })
        // A translated drawer can lose a fraction of a device pixel to floating-point arithmetic.
        .filter((box) => box.w < 44 - 0.0001 || box.h < 44 - 0.0001),
    );
    assert.deepEqual(small, [], `${id}: under 44 px`);
    if ((await bar.isVisible()) || (await docked.isVisible()))
      assert.deepEqual(await under(page), [], `${id}: covered`);
    const file = `${id}-${tag}.png`;
    await page.screenshot({ path: `${output}/${file}` });
    pictures.push(file);
  };
  /** A conversation at rest: the field without the focus, and the bar under it in the same pill. */
  const resting = async () => {
    await expect(field).toBeVisible();
    await expect(field).not.toBeFocused();
    await expect(docked).toBeVisible();
    await expect(bar).toBeHidden();
    await expect(pencil).toHaveCount(0);
  };
  /** A list or a pane at rest: the bar alone, and the composer without a field. */
  const closed = async () => {
    await expect(bar).toBeVisible();
    await expect(field).toBeHidden();
    await expect(docked).toHaveCount(0);
  };
  /** The Doc over the open conversation. */
  const openDoc = async () => {
    await press(place);
    await press(map.locator('[data-phone-map-place="doc"]'));
    await expect(name).toHaveText("Doc");
    await closed();
  };
  /** The search, from the drawer. */
  const search = async () => {
    await press(place);
    await press(map.locator('[data-phone-map-place="search"]'));
    await expect(layout).toHaveAttribute("data-pane", "search");
  };
  /** The search: the arrow beside its field is the one way back, and it has the page to the screen's end. */
  const arrow = page.locator("[data-phone-back]:visible");
  const alone = async () => {
    await expect(bar).toBeHidden();
    await expect(docked).toHaveCount(0);
    await expect(back).toHaveCount(0);
    await expect(pencil).toHaveCount(0);
    await expect(field).toBeHidden();
    // The pane comes up 12px as it opens: it ends at the screen's end when it stands still.
    await expect
      .poll(
        () =>
          page
            .locator("[data-room-search]")
            .evaluate((node) =>
              Math.abs(innerHeight - node.getBoundingClientRect().bottom),
            ),
        { message: "how far the search ends from the screen's end" },
      )
      .toBeLessThan(1);
  };
  const leave = () => field.evaluate((node: HTMLElement) => node.blur());
  /** How many history entries there are: the field of a conversation adds none. */
  const entries = () => page.evaluate(() => history.length);
  const composing = async () => {
    await expect(field).toBeVisible();
    await expect(field).toBeFocused();
    await expect(bar).toBeHidden();
  };
  const row = page.locator(`[data-inbox-row="${thread}"]`);
  const keyboard = (px: number) =>
    page.evaluate(
      (covered) => Reflect.get(window, "fakeKeyboard")(covered),
      px,
    );
  /** A point of the conversation that is no control: the text of a message. */
  const blank = async () => {
    const point = await page.evaluate(() => {
      const chat = document.querySelector("[data-room-chat]")!,
        box = chat.getBoundingClientRect(),
        foot = document
          .querySelector("[data-room-composer] [data-composer]")!
          .getBoundingClientRect().top;
      for (let y = box.top + 40; y < foot - 24; y += 4)
        for (const x of [120, 170, 220, 270]) {
          // Chromium gives a tap to a control that is near it, so none is near.
          const plain = [-24, 0, 24].every((dx) =>
            [-16, 0, 16].every((dy) => {
              const node = document.elementFromPoint(
                Math.min(innerWidth - 1, x + dx),
                y + dy,
              );
              return (
                !!node &&
                chat.contains(node) &&
                !node.closest(
                  'a, button, input, img, video, audio, label, summary, iframe, [role=button], [role=link], [tabindex]:not([tabindex="-1"])',
                )
              );
            }),
          );
          if (plain) return { x, y };
        }
      return null;
    });
    assert(point, "no plain point in the conversation");
    return point;
  };
  /** A real finger: down at a point, then to another. */
  const swipe = async (
    from: { x: number; y: number },
    dy: number,
    /** Slow: its speed says nothing when it ends. */
    slow = false,
  ) => {
    const touch = await context.newCDPSession(page),
      start = Date.now();
    let sent = 0;
    // 8 ms from one to the next, as a screen says them: not the time that this browser takes to draw each one.
    const send = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y === undefined ? [] : [{ x: from.x, y }],
        timestamp: (slow ? Date.now() : start + 8 * sent++) / 1000,
      });
    await send("touchStart", from.y);
    for (let step = 1; step <= 6; step++)
      await send("touchMove", from.y + (dy * step) / 6);
    if (slow) {
      await page.waitForTimeout(300);
      await send("touchMove", from.y + dy);
    }
    await send("touchEnd");
    await touch.detach();
  };
  const trial = async (id: string, body: () => Promise<void>) => {
    const start = performance.now();
    try {
      await body();
    } catch (error) {
      const text = String(error).replace(/\u001b\[\d+m/g, "");
      broken.push(`${tag} ${id}: ${text.split("\n").slice(0, 8).join(" ")}`);
      console.error(`phone bottom bar ${broken.at(-1)}`);
      await page
        .screenshot({ path: `${output}/broken-${broken.length}.png` })
        .catch(() => {});
    }
    await drop(false);
    await page.goto("about:blank");
    seconds[`${tag} ${id}`] = Math.round((performance.now() - start) / 1000);
  };
  /** What does not change with the width or the colors runs in the first pass only: the job has 20 minutes. */
  const once: typeof trial = async (id, body) => {
    if (scheme === "light") await trial(id, body);
  };

  await trial("one bar at the foot, in the pill of the field", async () => {
    await open(`/b/${room}?t=${thread}`);
    await resting();
    // Nobody asked for the keyboard.
    assert.equal(
      await page.evaluate(() => document.activeElement?.tagName),
      "BODY",
    );
    await expect(page.locator("html[data-keyboard]")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Fechar a caixa de mensagem" }),
    ).toHaveCount(0);
    await expect(page.locator("[data-phone-bar]:visible")).toHaveCount(0);
    await expect(page.locator("[data-room-bar]:visible")).toHaveCount(0);
    await expect(name).toHaveText("Lançamento de janeiro");
    await expect(line).toContainText("Produto");
    await expect(page).toHaveTitle(/deco\.chat/);
    await shot("01-thread");
    // The next load has it from the first frame: the old bars never show.
    await page.addInitScript(() => {
      const seen: string[] = [];
      Reflect.set(window, "seenBars", seen);
      new MutationObserver(() => {
        for (const at of [
          "[data-phone-bar]",
          "[data-room-skeleton-phone-header]",
          "[data-room-bar]",
          '[data-phone-room-bar="alone"]',
        ]) {
          const node = document.querySelector<HTMLElement>(at);
          if (node?.checkVisibility()) seen.push(at);
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await page.reload();
    await expect(name).toHaveText("Lançamento de janeiro");
    assert.deepEqual(
      await page.evaluate(() => Reflect.get(window, "seenBars")),
      [],
      "an old bar flashed",
    );
  });

  await trial("the bar and the field do not move", async () => {
    // Where both are at each frame of a load: the room that still loads has them in the same place.
    await page.addInitScript(() => {
      const places = new Set<string>();
      Reflect.set(window, "places", places);
      const look = () => {
        for (const at of [
          '[data-phone-room-bar="field"]',
          "[data-phone-field-skeleton], [data-room-composer] [data-composer]",
        ])
          for (const node of document.querySelectorAll<HTMLElement>(at))
            if (node.checkVisibility()) {
              const { x, y, width, height } = node.getBoundingClientRect();
              places.add(
                [at.slice(0, 20), x, y, width, height]
                  .map((one) =>
                    typeof one === "number" ? Math.round(one) : one,
                  )
                  .join(" "),
              );
            }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await open(`/b/${room}?t=${thread}`);
    await page.waitForTimeout(1000);
    const box = (await composer.boundingBox())!,
      row = (await docked.boundingBox())!,
      screen = page.viewportSize()!;
    assert.deepEqual(
      [box.x, screen.width - box.x - box.width],
      [16, 16],
      "the field's sides",
    );
    // The handle, the field and the bar: 8 + 60 + 52.
    assert.deepEqual(
      [box.height, row.height, row.y + row.height],
      [120, 52, box.y + box.height],
      "the bar is the last row of the field's pill",
    );
    assert.equal(screen.height - box.y - box.height, 12, "the field's foot");
    const places = await page.evaluate(() => [
      ...(Reflect.get(window, "places") as Set<string>),
    ]);
    assert.equal(places.length, 2, `moved while the room loaded: ${places}`);
    // With the focus it is the same field in the same place, and a long text stops before it hides the conversation.
    await press(field);
    await composing();
    assert.deepEqual(await composer.boundingBox(), box, "the field's place");
    await field.fill(Array(40).fill("linha").join("\n"));
    const tall = (await field.boundingBox())!.height;
    assert(
      tall <= Math.min(160, 0.3 * screen.height) + 1,
      `the field is ${tall}px tall`,
    );
    await field.fill("");
    await leave();
    await resting();
    // Away from the end: ↓ is over the field, it takes the tap, and the end is all in view again.
    await open(`/b/${room}?t=${long}`);
    for (let i = 0; i < 24; i++)
      await seed.say(
        room,
        `Linha ${i + 1} da lista ${tag}, com um pouco mais de texto para ocupar outra linha.`,
        i % 2 ? seed.bia : seed.caio,
        long,
      );
    const chat = page.locator("[data-room-chat]");
    await expect(chat).toContainText(`Linha 24 da lista ${tag}`);
    const end = () =>
      chat.evaluate((node) =>
        Math.round(node.scrollHeight - node.scrollTop - node.clientHeight),
      );
    // The new rows open for 360 ms.
    await expect(page.locator("[data-chat-arrive]")).toHaveCount(0);
    await expect.poll(end).toBe(0);
    await expect.poll(() => under(page)).toEqual([]);
    // The older rows come as you scroll up, and ↓ comes when the end is more than one screen away.
    const latest = page.locator("[data-chat-latest]");
    await expect
      .poll(async () => {
        await chat.evaluate((node) => (node.scrollTop = 0));
        return latest.isVisible();
      })
      .toBe(true);
    await shot("21-away");
    await latest.tap();
    await expect.poll(end).toBe(0);
    await shot("22-end");
  });

  await trial("the map and the composer grow from the bar", async () => {
    await open(`/b/${room}?t=${thread}`);
    const box = (await composer.boundingBox())!,
      panel = page.locator("[data-drawer-surface]"),
      foot = box.y + box.height,
      // The drawer grows from the bar: the last 60px of the field's pill.
      start = foot - 60;
    /** What the map's top edge was, at each frame since now. */
    const watch = () =>
      page.evaluate(() => {
        const tops: number[] = [];
        Reflect.set(window, "mapTops", tops);
        const look = () => {
          if (Reflect.get(window, "mapTops") !== tops) return;
          const node = document.querySelector("[data-drawer-surface]");
          if (node) tops.push(Math.round(node.getBoundingClientRect().top));
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
    const tops = () =>
      page.evaluate(() => Reflect.get(window, "mapTops") as number[]);
    await page.waitForTimeout(700);
    await watch();
    await place.tap();
    await expect(map).toBeVisible();
    await page.waitForTimeout(700);
    const up = await tops(),
      high = (await panel.boundingBox())!;
    assert(
      Math.abs(up[0]! - start) <= 24,
      `the map starts at ${up[0]}, the bar is at ${start}`,
    );
    assert(
      up.every((top, i) => !i || top <= up[i - 1]! + 1),
      `the map goes only up: ${up}`,
    );
    assert.deepEqual(
      [high.x, high.width, high.y + high.height],
      [box.x, box.width, foot],
      "the map has the field's place",
    );
    await mapFits(page, tag);
    await watch();
    await page.goBack();
    await expect(map).toHaveCount(0);
    const down = await tops();
    assert(
      Math.abs(down.at(-1)! - start) <= 12,
      `the map ends at ${down.at(-1)}, the bar is at ${start}`,
    );
    await resting();
    // Closed while it still comes up, and opened again at once: no piece of it stays.
    await page.waitForTimeout(700);
    await place.tap();
    await map.waitFor();
    await page.evaluate(() => history.back());
    await expect(map).toHaveCount(0);
    await resting();
    await at(`/b/${room}?t=${thread}`);
    await press(place);
    await expect(map).toBeVisible();
    await page.goBack();
    await expect(map).toHaveCount(0);
    // Less motion: both are there at once.
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
    await page.waitForTimeout(700);
    await watch();
    await place.tap();
    await expect(map).toBeVisible();
    await page.waitForTimeout(300);
    assert.equal(new Set(await tops()).size, 1, "the map moved");
    await page.goBack();
    await expect(map).toHaveCount(0);
    // Over the Doc the composer opens from the bar.
    await openDoc();
    await press(pencil);
    await composing();
    assert.equal(
      await composer.evaluate((node) => getComputedStyle(node).animationName),
      "none",
    );
    await page.goBack();
    await closed();
    await page.emulateMedia({ reducedMotion: null, colorScheme: scheme });
    await press(pencil);
    await composing();
    await page.evaluate(() => history.back());
    await closed();
    await press(pencil);
    await composing();
    await page.goBack();
    await closed();
  });

  await trial("the map follows a downward touch and dismisses", async () => {
    await open(`/b/${room}?t=${thread}`);
    const surface = map.locator("[data-drawer-surface]");
    const input = await context.newCDPSession(page);
    try {
      await press(place);
      await expect(surface).toBeVisible();
      await page.waitForTimeout(350);
      const openBox = (await surface.boundingBox())!;
      const x = Math.round(openBox.x + openBox.width / 2);
      const y = Math.round(openBox.y + 52);
      const start = () =>
        input.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
      const move = (pixels: number) =>
        input.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y + pixels }],
        });
      const end = () =>
        input.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      const panelY = async () => (await surface.boundingBox())?.y ?? -1;
      await start();
      await move(12);
      await move(24);
      await expect.poll(panelY).toBeGreaterThan(openBox.y + 8);
      await end();
      await expect.poll(panelY).toBeCloseTo(openBox.y, 0);
      await start();
      await move(20);
      await move(58);
      await expect.poll(panelY).toBeGreaterThan(openBox.y + 24);
      await shot("map-drag");
      await move(Math.ceil(openBox.height / 3));
      await end();
      await expect(map).toHaveCount(0);
      await at(`/b/${room}?t=${thread}`);
      await press(place);
      await expect(surface).toBeVisible();
      await page.touchscreen.tap(x, Math.round(openBox.y / 2));
      await expect(map).toHaveCount(0);
      await at(`/b/${room}?t=${thread}`);
    } finally {
      await input.detach();
    }
  });

  await trial("a pull up on the bar opens the drawer", async () => {
    const surface = map.locator("[data-drawer-surface]");
    for (const path of [`/b/${room}?t=${thread}`, `/b/${room}?threads=1`]) {
      await open(path);
      const pill = path.includes("?t=") ? docked : bar;
      await page.waitForTimeout(700);
      const box = (await pill.boundingBox())!,
        // On the name, as most fingers: a pull is no tap on it.
        from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      // A short and slow one goes back, and leaves no entry.
      const before = await entries();
      await swipe(from, -40, true);
      await expect(map).toHaveCount(0);
      await at(path);
      await swipe(from, -140, true);
      await expect(map).toBeVisible();
      await page.waitForTimeout(700);
      const high = (await surface.boundingBox())!;
      assert(high.height > 200, `the drawer is ${high.height}px tall`);
      await page.goBack();
      await expect(map).toHaveCount(0);
      await at(path);
      assert((await entries()) <= before + 1, "the pull added entries");
      // A flick, and the handle with a tap. A pull down on the bar at the drawer's foot closes it.
      await page.waitForTimeout(700);
      await swipe(from, -48);
      await expect(map).toBeVisible();
      await page.waitForTimeout(700);
      await swipe({ x: from.x, y: box.y + box.height / 2 }, 200, true);
      await expect(map).toHaveCount(0);
      await at(path);
      await page.waitForTimeout(700);
      const grip = (await page
        .locator("[data-phone-bar-grip]:visible")
        .boundingBox())!;
      await page.touchscreen.tap(grip.x + grip.width / 2, grip.y + 8);
      await expect(map).toBeVisible();
      // The name at the drawer's foot closes it.
      await press(
        map.locator("[data-phone-drawer-foot] [data-phone-bar-place]"),
      );
      await expect(map).toHaveCount(0);
      await at(path);
    }
    // Held half way, as the finger sees it.
    await open(`/b/${room}?t=${thread}`);
    await page.waitForTimeout(700);
    const box = (await docked.boundingBox())!,
      touch = await context.newCDPSession(page),
      send = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
        touch.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: y === undefined ? [] : [{ x: box.x + box.width / 2, y }],
        });
    await send("touchStart", box.y + 26);
    for (let step = 1; step <= 10; step++)
      await send("touchMove", box.y + 26 - 24 * step);
    await expect(map).toBeVisible();
    const held = (await surface.boundingBox())!;
    assert(
      Math.abs(box.y + box.height - held.y - 300) <= 40,
      `the drawer does not follow the finger: ${held.y}`,
    );
    await expect(
      page.locator("[data-drawer-handle]:focus-visible"),
    ).toHaveCount(0);
    assert(
      await map.evaluate((node) => node.contains(document.activeElement)),
      "the drawer has no focus",
    );
    await shot("44-pull");
    await send("touchEnd");
    await touch.detach();
    await expect(map).toBeVisible();
  });

  await trial("Inbox, thread, back", async () => {
    await page.goto(`${base}/`);
    await page.locator(`[data-thread-inbox-row="${room}/${thread}"]`).tap();
    await at(`/b/${room}?t=${thread}`);
    await expect(name).toHaveText("Lançamento de janeiro");
    await press(back);
    await at("/");
    await expect(page.locator("[data-phone-tabs]")).toBeVisible();
    // From the room's list, Back is the list.
    await page.locator('[data-phone-tab="rooms"]').tap();
    await page.locator(`[data-home-chat="${room}"]`).tap();
    await at(`/b/${room}?threads=1`);
    await expect(roomTab("threads")).toHaveAttribute("aria-current", "page");
    await shot("02-threads");
    await row.tap();
    await at(`/b/${room}?t=${thread}`);
    await press(back);
    await at(`/b/${room}?threads=1`);
    // A direct link has no page before: Back is the thread's parent.
    await page.goto("about:blank");
    const fresh = await context.newPage();
    await fresh.goto(`${base}/b/${room}?t=${thread}`);
    const freshBack = fresh.locator("[data-phone-bar-back]:visible");
    await fresh.locator("[data-phone-bar-place]").waitFor();
    await freshBack.tap();
    await expect.poll(() => new URL(fresh.url()).search).toBe("?threads=1");
    await fresh.close();
  });

  await trial("the home's bar", async () => {
    const tabs = page.locator("[data-phone-tabs]"),
      tab = (id: string) => tabs.locator(`[data-phone-tab="${id}"]`),
      grip = tabs.locator("[data-phone-bar-grip]"),
      drawer = page.locator("[data-home-drawer]"),
      sheet = page.locator('[data-home-drawer="new"]'),
      action = (id: string) =>
        drawer.locator(`[data-phone-map-action="${id}"]`);
    const pull = async () => {
      await grip.waitFor();
      await page.waitForTimeout(700);
      const box = (await grip.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + 8);
      await expect(drawer).toHaveAttribute("data-home-drawer", "page");
    };
    await seed.say(dm, `Viu a mensagem nova? ${tag}`, seed.bia);
    await page.goto(`${base}/`);
    await expect(tabs).toBeVisible();
    await expect(tabs.locator("[data-phone-tab]")).toHaveText([
      /Inbox/,
      /Salas/,
      /DMs/,
      /Buscar/,
    ]);
    const box = (await tabs.boundingBox())!,
      screen = page.viewportSize()!;
    assert.deepEqual(
      [
        box.x,
        screen.width - box.x - box.width,
        box.height,
        screen.height - box.y - box.height,
      ],
      [16, 16, 60, 12],
      "the room's bar has the same place",
    );
    // What is unread, and where you are, for a screen reader too.
    await expect(tab("dms").locator("[data-state-badge]")).toHaveAttribute(
      "aria-label",
      /\S/,
    );
    // The browser keeps the list of the trial before.
    await tab("inbox").tap();
    await expect(tab("inbox")).toHaveAttribute("aria-current", "page");
    // The filters, the + and the search field of everybody else are not over the list.
    await expect(
      page.locator(
        "[data-home-new], [data-home-fab], [data-home-search]:visible, [data-list-pill]:visible",
      ),
    ).toHaveCount(0);
    await shot("26-home-inbox");
    await tab("dms").tap();
    await expect(tab("dms")).toHaveAttribute("aria-current", "page");
    await expect(tab("inbox")).not.toHaveAttribute("aria-current", "page");
    await expect(page.locator("main[data-home-tab=dms]")).toBeVisible();
    await shot("27-home-dms");
    await tab("rooms").tap();
    await expect(page.locator(`[data-home-chat="${room}"]`)).toBeVisible();
    await shot("28-home-rooms");
    // The end of the list is over the bar.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const last = (await page
      .locator("[data-home-chat]:visible")
      .last()
      .boundingBox())!;
    assert(last.y + last.height <= box.y, "the bar covers the last row");
    // A room and back: the same list and the same bar.
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator(`[data-home-chat="${room}"]`).tap();
    await at(`/b/${room}?threads=1`);
    await expect(bar).toBeVisible();
    await page.waitForTimeout(700);
    assert.deepEqual(
      await bar.boundingBox(),
      box,
      "the room's bar uses the home's pill",
    );
    await press(back);
    await at("/");
    await expect(tab("rooms")).toHaveAttribute("aria-current", "page");
    assert.deepEqual(await tabs.boundingBox(), box, "the bar moved");
    // "chat", with the day's summary: a conversation. This person's agent is off, so a card has the field's place.
    await tab("inbox").tap();
    await page.locator("[data-chat-pinned] button:visible").first().tap();
    await expect(place).toBeVisible();
    await expect(tabs).toHaveCount(0);
    await page.waitForTimeout(700);
    await expect(bar).toBeVisible();
    await expect(page.locator("[data-room-composer]")).toContainText(
      "Ligue seu agent",
    );
    await shot("30-home-chat");
    await press(back);
    await at("/");
    await expect(tabs).toBeVisible();
    // Focus alone leaves the bar visible. The app owns data-keyboard and measures the visual viewport.
    const keyboardField = "input[data-test-home-keyboard]";
    await page.evaluate(() => {
      const input = document.createElement("input");
      input.setAttribute("data-test-home-keyboard", "");
      input.style.cssText = "position:fixed;top:0;left:0;width:1px;opacity:0";
      document.body.append(input);
      input.focus({ preventScroll: true });
    });
    const keyboard = (covered: number) =>
      page.evaluate((px) => Reflect.get(window, "fakeKeyboard")(px), covered);
    try {
      await expect(page.locator(keyboardField)).toBeFocused();
      await expect(tabs).toBeVisible();
      await keyboard(300);
      await expect(tabs).toBeHidden();
      await keyboard(0);
      await expect(page.locator(keyboardField)).toBeFocused();
      await expect(tabs).toBeVisible();
    } finally {
      await keyboard(0);
      await page.locator(keyboardField).evaluate((input) => input.remove());
    }
    // The handle is the one way in for a screen reader and a keyboard too.
    const handle = page.getByRole("button", { name: "Abrir ações" });
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    await handle.focus();
    await page.keyboard.press("Enter");
    await expect(drawer).toBeVisible();
    await page.goBack();
    await expect(drawer).toHaveCount(0);
    // The drawer grows from the bar, and Back closes it and stays here.
    await pull();
    await page.waitForTimeout(500);
    const grown = (await drawer.boundingBox())!;
    assert.deepEqual(
      [grown.x, grown.width, Math.round(grown.y + grown.height)],
      [box.x, box.width, box.y + box.height],
      "the drawer's place",
    );
    await shot("47-home-drawer");
    await page.goBack();
    await expect(drawer).toHaveCount(0);
    await at("/");
    await expect(tabs).toBeVisible();
    // A pull up does the same, and a short one goes back.
    await page.waitForTimeout(700);
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await swipe(middle, -40, true);
    await expect(drawer).toHaveCount(0);
    await page.waitForTimeout(700);
    await swipe(middle, -140, true);
    await expect(drawer).toBeVisible();
    // Another list, from the bar at its foot.
    await press(drawer.locator('[data-phone-tab="rooms"]'));
    await expect(drawer).toHaveCount(0);
    await expect(tab("rooms")).toHaveAttribute("aria-current", "page");
    await pull();
    await expect(drawer.locator("[data-list-pill]")).toHaveCount(0);
    await expect(action("room")).toBeVisible();
    await page.goBack();
    await expect(drawer).toHaveCount(0);
    await press(tab("inbox"));
    // The filters of the Inbox.
    await expect(page.locator("[data-home-filter]")).toHaveText("Pra você");
    await pull();
    await press(drawer.locator('[data-list-pill="unread"]'));
    await expect(drawer).toHaveCount(0);
    await expect(page.locator("[data-home-filter]")).toHaveText("Não lidas");
    await pull();
    await press(drawer.locator('[data-list-pill="all"]'));
    await expect(drawer).toHaveCount(0);
    await at("/");
    // The search: its field has the focus in the tap, and Back, ← and another list close it.
    const words = page.locator("[data-home-search] input");
    await press(tab("search"));
    await expect(words).toBeFocused();
    await expect(tab("search")).toHaveAttribute("aria-current", "page");
    await page.goBack();
    await expect(words).toBeHidden();
    await at("/");
    await press(tab("search"));
    await words.fill("lançamento");
    await expect(
      page.locator("[data-home-search-results]:visible"),
    ).toContainText("Lançamento de janeiro");
    await shot("48-home-search");
    // × takes the words away, and the search stays.
    await press(page.locator("[data-home-search-clear]"));
    await expect(words).toHaveValue("");
    await expect(words).toBeFocused();
    await words.fill("lançamento");
    await press(page.locator("[data-home-search-back]"));
    await expect(words).toBeHidden();
    await expect(tab("inbox")).toHaveAttribute("aria-current", "page");
    await press(tab("search"));
    await words.fill("lançamento");
    await press(tab("rooms"));
    await expect(words).toBeHidden();
    await expect(page.locator(`[data-home-chat="${room}"]`)).toBeVisible();
    await pull();
    await press(drawer.locator('[data-phone-tab="search"]'));
    await expect(drawer).toHaveCount(0);
    await expect(words).toBeFocused();
    await page.goBack();
    await expect(words).toBeHidden();
    await press(tab("inbox"));
    // You are in the drawer.
    await pull();
    await press(action("settings"));
    await expect.poll(() => new URL(page.url()).pathname).toBe("/settings");
    await page.goBack();
    await at("/");
    await expect(tabs).toBeVisible();
    await expect(drawer).toHaveCount(0);
    // "Nova conversa" is one level in, with its own way back.
    await pull();
    await press(action("new"));
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(500);
    await shot("29-home-new");
    await press(sheet.locator("[data-home-drawer-back]"));
    await expect(drawer).toHaveAttribute("data-home-drawer", "page");
    // The bar is at the drawer's foot again, and a pull down on it closes the drawer.
    await page.waitForTimeout(700);
    await swipe(middle, 200, true);
    await expect(drawer).toHaveCount(0);
    await at("/");
    await page.waitForTimeout(700);
    await pull();
    await press(action("new"));
    await press(sheet.locator("[data-home-drawer-back]"));
    await expect(drawer).toHaveAttribute("data-home-drawer", "page");
    // Closed on the scrim, it leaves no entry: the page before is one Back away.
    await page.waitForTimeout(500);
    await page.touchscreen.tap(screen.width / 2, 20);
    await expect(drawer).toHaveCount(0);
    // What each of its rows opens stays there. A page that it opens is one Back from the home, and Forward goes to it
    // again: no entry of the sheet is between the two.
    const field = sheet.getByRole("textbox"),
      more = async (act: () => Promise<void>) => {
        await pull();
        await press(action("new"));
        await expect(sheet).toBeVisible();
        await page.waitForTimeout(700);
        await act();
        await expect(sheet).toHaveCount(0);
      },
      opens = async (title: string | null) => {
        await expect
          .poll(() => new URL(page.url()).pathname)
          .toMatch(/^\/b\/./);
        if (title) await expect(name).toHaveText(title);
        await expect(back).toBeVisible();
        const url = page.url();
        await press(back);
        await at("/");
        await expect(tabs).toBeVisible();
        await page.waitForTimeout(700);
        await page.goForward();
        await expect.poll(() => page.url()).toBe(url);
        await page.waitForTimeout(700);
        await page.goBack();
        await at("/");
        await expect(tabs).toBeVisible();
        await expect(sheet).toHaveCount(0);
      };
    await more(async () => {
      await field.fill(seed.bia);
      await field.press("Enter");
    });
    await opens("Bia Ramos");
    await more(async () => {
      for (const person of [seed.bia, seed.caio]) {
        await field.fill(person);
        await sheet
          .getByRole("button", { name: /^Adicionar .* ao grupo$/ })
          .first()
          .tap();
      }
      await sheet.locator("[data-new-message-confirm]").tap();
    });
    await opens(null);
    // A dialog from it stays, with its words, and the page is still the home.
    const dialog = (title: string) => page.getByRole("dialog", { name: title });
    const stays = async (title: string) => {
      await page.waitForTimeout(900);
      await expect(dialog(title)).toBeVisible();
      await at("/");
    };
    await more(() => sheet.locator("[data-new-room]").tap());
    await stays("Nova sala");
    await page.route(
      "**/api/books/start",
      async (route) => {
        const reply = await route.fetch();
        await route.fulfill({
          response: reply,
          json: { ...(await reply.json()), unknown: ["Pessoa de teste"] },
        });
      },
      { times: 1 },
    );
    await dialog("Nova sala").locator("#new-room").fill(`Sala nova ${tag}`);
    await dialog("Nova sala").locator('[type="submit"]').tap();
    const notice = page.locator('[data-view="home-notice"]');
    await expect(notice).toContainText(
      "Pessoa de teste não está nas suas salas.",
    );
    await roomTab("threads").tap({ trial: true });
    await roomTab("chat").tap({ trial: true });
    await shot("room-tabs-with-notice");
    await opens(null);
    for (const [at, title] of [
      ["[data-new-thread-row]", "Nova thread"],
      ["[data-new-broadcast]", "Novo comunicado"],
    ] as const) {
      await more(() => sheet.locator(at).tap());
      await stays(title);
      await page.keyboard.press("Escape");
      await expect(dialog(title)).toHaveCount(0);
    }
    // One Back from here is the page before the home.
    await page.waitForTimeout(500);
    await page.goBack();
    await expect.poll(() => page.url()).toBe("about:blank");
  });

  await trial("the map goes places", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(place);
    await expect(map).toBeVisible();
    // The lists are in the bar under it. Everything else is here.
    const places = () =>
      map
        .locator("[data-phone-map-place]")
        .evaluateAll((all) =>
          all.map((one) => one.getAttribute("data-phone-map-place")),
        );
    assert.deepEqual(await places(), [
      "doc",
      "files",
      "apps",
      "search",
      "people",
      "decisions",
      "reminders",
    ]);
    await shot("03-map");
    const chatTop = () =>
        page
          .locator("[data-room-chat]")
          .evaluate((node) => Math.round(node.getBoundingClientRect().top)),
      was = await chatTop();
    await press(map.locator('[data-phone-map-place="doc"]'));
    await expect(layout).toHaveAttribute("data-sheet", "doc");
    await expect(name).toHaveText("Doc");
    // The conversation behind does not move, and the focus goes on to the name in the bar.
    assert.equal(await chatTop(), was, "the conversation moved under the Doc");
    await expect(place).toBeFocused();
    await expect(page.locator("[data-document]")).toContainText(
      "Conferir as métricas do dia",
    );
    await shot("04-doc");
    // Written from the Doc: the field says where it goes, and Back closes the field, then the Doc.
    await press(pencil);
    await composing();
    await expect(field).toHaveAttribute(
      "placeholder",
      "Mensagem em Lançamento de janeiro…",
    );
    await page.goBack();
    await closed();
    await expect(layout).toHaveAttribute("data-sheet", "doc");
    await page.goBack();
    await expect(layout).not.toHaveAttribute("data-sheet", "doc");
    await at(`/b/${room}?t=${thread}`);
    await press(place);
    // From the drawer over a pane, where the bar has the pencil and not the tabs.
    await press(map.locator('[data-phone-map-place="doc"]'));
    await closed();
    await expect(roomTab("chat")).toHaveCount(0);
    await press(place);
    await press(map.locator('[data-phone-map-place="chat"]'));
    await at(`/b/${room}`);
    await expect(name).toHaveText("Produto");
    await press(roomTab("threads"));
    await at(`/b/${room}?threads=1`);
    await press(place);
    assert.deepEqual(await places(), [
      "new",
      "search",
      "doc",
      "people",
      "files",
      "apps",
      "decisions",
      "reminders",
    ]);
    await page.goBack();
    await expect(map).toHaveCount(0);
    // A pane over the threads list closes to it.
    await press(place);
    await press(map.locator('[data-phone-map-place="files"]'));
    await expect(name).toHaveText("Arquivos");
    await press(back);
    await expect(roomTab("threads")).toHaveAttribute("aria-current", "page");
    await expect(row).toBeVisible();
    await search();
    // The room's one search: its field alone at the top, with the focus, and threads by title.
    const words = page.locator("[data-room-search-field] input:visible");
    await expect(words).toBeFocused();
    await expect(arrow).toHaveCount(1);
    await alone();
    await words.fill("lancamento");
    await expect(
      page.locator(`[data-room-search] [data-search-thread="${thread}"]`),
    ).toBeVisible();
    await shot("19-search");
    await press(arrow);
    await expect(roomTab("threads")).toHaveAttribute("aria-current", "page");
    await expect(row).toBeVisible();
    await search();
    await words.fill("lancamento");
    await press(
      page.locator(`[data-room-search] [data-search-thread="${thread}"]`),
    );
    await at(`/b/${room}?t=${thread}`);
    await press(back);
    await at(`/b/${room}?threads=1`);
    await search();
    await expect(words).toBeFocused();
    await page.goBack();
    await expect(roomTab("threads")).toHaveAttribute("aria-current", "page");
    await press(place);
    await press(map.locator(`[data-phone-map-room="${other}"]`));
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/b/${other}`);
  });

  await trial("the actions of a thread", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(place);
    await press(map.locator('[data-phone-map-action="link"]'));
    await expect(map).toHaveCount(0);
    await expect(slot.locator("[data-slot-title]")).toContainText("Copiado");
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      `${base}/b/${room}?t=${thread}`,
    );
    await press(place);
    await press(map.locator('[data-phone-map-action="rename"]'));
    const renaming = page.getByRole("dialog", { name: "Renomear thread" });
    await expect(renaming).toBeVisible();
    await expect(renaming.locator("input")).toHaveValue(
      "Lançamento de janeiro",
    );
  });

  await trial("system Back closes each layer", async () => {
    await open(`/b/${room}?threads=1`);
    await row.tap();
    await at(`/b/${room}?t=${thread}`);
    await press(place);
    await expect(map).toBeVisible();
    await page.goBack();
    await expect(map).toHaveCount(0);
    await at(`/b/${room}?t=${thread}`);
    // Search opens over the conversation, and Back closes it.
    await search();
    await page.goBack();
    await expect(layout).not.toHaveAttribute("data-sheet", "doc");
    await at(`/b/${room}?t=${thread}`);
    // The field is no layer: with it open, one Back leaves the thread, with the keyboard.
    await resting();
    const before = await entries();
    await press(field);
    await composing();
    await keyboard(320);
    assert.equal(await entries(), before, "the field added an entry");
    await page.goBack();
    await keyboard(0);
    await at(`/b/${room}?threads=1`);
    await closed();
    await expect(roomTab("threads")).toHaveAttribute("aria-current", "page");
    // Forward comes to the thread, with nothing open over it.
    await page.goForward();
    await at(`/b/${room}?t=${thread}`);
    await resting();
    await expect(map).toHaveCount(0);
  });

  await trial("what the room pinned is one level in", async () => {
    const path = `/b/${other}?threads=1`;
    await open(path);
    await press(place);
    const pins = map.locator('[data-phone-map-action="pins"]');
    await expect(pins).toContainText("4");
    await press(pins);
    await expect(map).toHaveAttribute("data-phone-map", "pins");
    await expect(map).toContainText("Plano");
    await expect(map).toContainText("Simulador de preços");
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${output}/45-pins-${tag}.png` });
    pictures.push(`45-pins-${tag}.png`);
    await page.goBack();
    await expect(map).toHaveAttribute("data-phone-map", "map");
    await press(pins);
    await press(map.locator("[data-phone-map-back]"));
    await expect(map).toHaveAttribute("data-phone-map", "map");
    // A live site: the drawer closes, and the site's window stays over the page.
    await press(pins);
    await press(map.locator("[data-pins]").getByText("Prévia"));
    await expect(map).toHaveCount(0);
    const live = page.locator("[data-live-frame]");
    await expect(live).toBeVisible();
    await page.waitForTimeout(700);
    await expect(live).toBeVisible();
    await live.getByRole("button", { name: "Fechar" }).tap();
    await expect(live).toHaveCount(0);
    await at(path);
  });

  await trial("the threads list's filters are in its drawer", async () => {
    await open(`/b/${room}?threads=1`);
    await expect(
      page.locator("[data-list-pill]:visible:not([data-phone-map] *)"),
    ).toHaveCount(0);
    await press(place);
    const pills = map.locator("[data-list-pill]");
    await expect(pills.first()).toBeVisible();
    const all = await pills.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-list-pill")!),
    );
    assert(all.length > 1, `the filters: ${all}`);
    await press(pills.nth(1));
    await expect(map).toHaveCount(0);
    // The bar says which one the list has.
    await expect(line).toHaveText(/\S/);
    await shot("46-filter");
    await press(place);
    await press(pills.first());
    await expect(map).toHaveCount(0);
  });

  await trial("the draft is kept", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(field);
    await composing();
    await field.fill("Vou revisar hoje à tarde");
    await shot("06-writing");
    // The field shows it, so the line at the top does not.
    await expect(line).toHaveAttribute("data-phone-bar-line", "normal");
    await leave();
    await shot("07-draft");
    await press(roomTab("threads"));
    await at(`/b/${room}?threads=1`);
    await row.tap();
    await resting();
    await expect(field).toHaveValue("Vou revisar hoje à tarde");
    // Over the Doc it is in the bar, with the pencil.
    await openDoc();
    await expect(line).toHaveAttribute("data-phone-bar-line", "draft");
    await expect(line).toHaveText("Rascunho: Vou revisar hoje à tarde");
    await expect(pencil.locator("[data-phone-bar-draft]")).toBeVisible();
    await press(pencil);
    await composing();
    await expect(field).toHaveValue("Vou revisar hoje à tarde");
    // A screen reader's button closes it too, and Escape. Not drawn, it is there for the focus.
    const close = composer.getByRole("button", {
      name: "Fechar a caixa de mensagem",
    });
    const unseen = (await close.boundingBox())!;
    assert(unseen.width <= 1 && unseen.height <= 1, "the button is drawn");
    await close.focus();
    await page.keyboard.press("Enter");
    await closed();
    await expect(pencil).toBeFocused();
    await press(pencil);
    await field.press("Escape");
    await closed();
    await press(pencil);
    await field.fill("");
    await page.goBack();
    await expect(line).toHaveAttribute("data-phone-bar-line", "normal");
  });

  await trial("the field over the Doc closes with no button", async () => {
    const draft = `Do Doc (${tag})`;
    await open(`/b/${room}?t=${thread}`);
    await openDoc();
    // The keyboard goes.
    await press(pencil);
    await composing();
    await keyboard(320);
    await expect(page.locator("html[data-keyboard]")).toHaveCount(1);
    await field.fill(draft);
    await keyboard(0);
    await closed();
    await expect(line).toHaveText(`Rascunho: ${draft}`);
    // A pull down on it.
    await press(pencil);
    await composing();
    await page.waitForTimeout(400);
    const box = (await field.boundingBox())!;
    await swipe({ x: box.x + box.width / 2, y: box.y + 10 }, 90);
    await closed();
    await expect(name).toHaveText("Doc");
    await press(pencil);
    await field.fill("");
    await page.goBack();
    await closed();
  });

  await trial("the field leaves the keyboard and stays", async () => {
    const here = `/b/${room}?t=${thread}`,
      up = page.locator("html[data-keyboard]"),
      draft = `Fecho o texto hoje (${tag})`;
    const write = async () => {
      await press(field);
      await composing();
      await keyboard(320);
      await expect(up).toHaveCount(1);
      // The keyboard takes the bar and its handle away, and the field stays.
      await expect(docked).toHaveCount(0);
      await expect(page.locator("[data-phone-bar-grip]:visible")).toHaveCount(
        0,
      );
    };
    const focused = () =>
      field.evaluate((node) => node === document.activeElement);
    /** Long enough for what must not come: the field keeps the focus, so a phone keeps its keyboard. */
    const stays = async (why: string) => {
      await page.waitForTimeout(600);
      assert(await field.isVisible(), `${why}: the field closed`);
      assert(await focused(), `${why}: the field lost the focus`);
      await at(here);
    };
    const shut = async () => {
      await keyboard(0);
      await leave();
      await resting();
      await at(here);
    };
    /** How far the conversation is from its end. */
    const scrolled = () =>
      page.evaluate(() => {
        const chat = document.querySelector("[data-room-chat]")!,
          node = [chat, ...chat.querySelectorAll("*")].find((one) =>
            /auto|scroll/.test(getComputedStyle(one).overflowY),
          )!;
        return {
          left: Math.round(
            node.scrollHeight - node.scrollTop - node.clientHeight,
          ),
          top: Math.round(node.scrollTop),
          height: node.scrollHeight,
          client: node.clientHeight,
          unread: !!node.querySelector("[data-unread-divider]"),
        };
      });
    await open(`/b/${room}?threads=1`);
    await row.tap();
    await at(here);
    await page.waitForTimeout(700);
    const rest = await scrolled();
    await resting();

    // The keyboard: of another height, for a moment, and gone.
    await write();
    await field.fill(draft);
    // The newest message stays over the field.
    await page.waitForTimeout(500);
    const typed = await scrolled();
    assert(
      typed.left <= 1,
      `the field covers the newest message: ${JSON.stringify({ rest, typed })}`,
    );
    await shot("31-field");
    await keyboard(240);
    await stays("a lower keyboard");
    await keyboard(0);
    await page.waitForTimeout(60);
    await keyboard(320);
    await stays("the keyboard of another field");
    await keyboard(0);
    await resting();
    await expect(field).toHaveValue(draft);
    assert((await scrolled()).left <= 1, "the conversation left its end");
    await at(here);
    await shot("32-field-closed");

    // Back to it: iOS's "Done" takes the focus too.
    await write();
    await expect(field).toHaveValue(draft);
    await leave();
    await keyboard(0);
    await resting();

    // No keyboard on the screen: a hardware one.
    await press(field);
    await composing();
    await field.press("End");
    await stays("a hardware keyboard");

    // A turn of the phone, and another app.
    await keyboard(320);
    await expect(up).toHaveCount(1);
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 740, height: size.width });
    await keyboard(0);
    await stays("a turn");
    await page.setViewportSize(size);
    await page.waitForTimeout(1200);
    await keyboard(320);
    await expect(up).toHaveCount(1);
    const visible = (state: string) =>
      page.evaluate((value) => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => value,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
    await visible("hidden");
    await keyboard(0);
    await stays("another app");
    await visible("visible");
    await stays("the app's return");

    // The @ list stays open to choose from, with its keyboard gone.
    await page.waitForTimeout(1200);
    await field.fill("");
    await field.focus();
    await keyboard(320);
    await expect(up).toHaveCount(1);
    await field.press("@");
    const list = composer.locator("[data-composer-suggestions]");
    await expect(list).toBeVisible();
    await keyboard(0);
    await stays("the @ list");
    await field.fill("");
    await expect(list).toHaveCount(0);

    // A message goes, and the field stays for the next one.
    await keyboard(320);
    await expect(up).toHaveCount(1);
    const text = `Sem botão (${tag})`;
    await field.fill(text);
    await press(send);
    await expect(
      page.locator("[data-chat-message]").filter({ hasText: text }),
    ).toHaveCount(1);
    await composing();
    await stays("a send");

    // The conversation: a scroll and a selected text stay what they are, and a tap takes the keyboard away.
    await field.fill(draft);
    await page.waitForTimeout(400);
    await swipe(await blank(), 80);
    await stays("a scroll");
    await page.evaluate(() => {
      const words = document
        .querySelector("[data-room-chat]")!
        .querySelector("[data-chat-message] p, [data-chat-message]")!;
      getSelection()!.selectAllChildren(words);
    });
    const calm = await blank();
    await page.touchscreen.tap(calm.x, calm.y);
    await page.waitForTimeout(600);
    await expect(field).toBeVisible();
    await at(here);
    await page.evaluate(() => getSelection()!.removeAllRanges());
    await field.focus();
    const plain = await blank();
    await page.touchscreen.tap(plain.x, plain.y);
    await resting();
    await at(here);
    await expect(field).toHaveValue(draft);
    await keyboard(0);

    // A control of the conversation does its own job.
    await write();
    await page.evaluate(() => {
      const link = document.createElement("a");
      link.href = "#";
      link.textContent = "link";
      link.dataset.trial = "";
      link.style.cssText =
        "position:sticky;top:120px;z-index:50;display:block;width:60px;height:44px";
      link.onclick = (event) => event.preventDefault();
      document.querySelector("[data-room-chat]")!.prepend(link);
    });
    // Playwright's own tap scrolls to it first, and a sticky link never comes to rest under that.
    const link = (await page.locator("[data-trial]").boundingBox())!;
    const middle = { x: link.x + link.width / 2, y: link.y + link.height / 2 };
    assert(
      await page.evaluate(
        ({ x, y }) =>
          !!document.elementFromPoint(x, y)?.closest("[data-trial]"),
        middle,
      ),
      "a message is over the trial's link",
    );
    await page.touchscreen.tap(middle.x, middle.y);
    await page.waitForTimeout(300);
    await expect(field).toBeVisible();
    await at(here);
    await shut();

    // A pull down on the field, in both motions. A short one goes back, and a long text scrolls first.
    for (const reducedMotion of [null, "reduce"] as const) {
      await page.emulateMedia({ reducedMotion, colorScheme: scheme });
      await write();
      const middle = async () => {
        const box = (await field.boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + 10 };
      };
      await swipe(await middle(), 22);
      await stays("a short pull");
      await field.fill(Array(30).fill("linha").join("\n"));
      await field.evaluate((node) => (node.scrollTop = 200));
      await swipe(await middle(), 90);
      await stays("a long text");
      await field.fill(draft);
      await page.waitForTimeout(300);
      await swipe(await middle(), 90);
      await resting();
      await at(here);
      await expect(field).toHaveValue(draft);
      await keyboard(0);
    }
    await page.emulateMedia({ reducedMotion: null, colorScheme: scheme });

    // The page goes while the keyboard is open, and while it closes: no Back of its own comes after.
    for (const closing of [false, true]) {
      await write();
      if (closing) await keyboard(0);
      await page.evaluate(() => history.go(-1));
      await at(`/b/${room}?threads=1`);
      await keyboard(0);
      await page.waitForTimeout(700);
      await at(`/b/${room}?threads=1`);
      await row.tap();
      await at(here);
      await resting();
    }
    await field.fill("");
  });

  await once(
    "the emoji list and the + menu take the keyboard's place",
    async () => {
      for (const control of ["[data-composer-emoji]", "[data-composer-more]"]) {
        await page.goto("about:blank");
        await open(`/b/${room}?t=${thread}`);
        await press(field);
        await composing();
        await keyboard(320);
        await expect(page.locator("html[data-keyboard]")).toHaveCount(1);
        await composer.locator(control).tap();
        await keyboard(0);
        await page.waitForTimeout(1500);
        await expect(field, control).toBeVisible();
        await expect(bar, control).toBeHidden();
      }
    },
  );

  await once("a voice message from the field", async () => {
    await open(`/b/${room}?t=${thread}`);
    await resting();
    await press(composer.locator("[data-voice-record]"));
    await expect(composer.locator("[data-voice-bar]")).toBeVisible();
    await page.waitForTimeout(1200);
    await shot("37-voice");
    await expect(docked).toBeVisible();
    await page.goBack();
    await page.goForward();
    await resting();
    await expect(composer.locator("[data-voice-bar]")).toHaveCount(0);
  });

  /** The text of the next dictation, which the server gives after `wait` ms. */
  const hears = async (text: string | null, wait: number) => {
    await page.unroute(/\/stt(\?|$)/);
    await page.route(/\/stt(\?|$)/, async (route) => {
      await new Promise((done) => setTimeout(done, wait));
      await route
        .fulfill(
          text === null
            ? { status: 500, json: { error: "stt" } }
            : { json: { ok: true, text } },
        )
        .catch(() => {});
    });
  };
  const dictate = async () => {
    await press(composer.locator("[data-composer-more]"));
    await press(page.locator("[data-composer-dictate]"));
    await page.waitForTimeout(1500);
  };
  /** The stop button, then a send while the text is still on its way: the send button comes back with the text, so this
   *  is the form's own submit, as a keyboard's. */
  const sendDictation = async () => {
    await composer.locator("[data-composer-dictate-stop]").tap();
    await composer
      .locator("form")
      .evaluate((form: HTMLFormElement) => form.requestSubmit());
  };
  await once("closed while a dictation is finished", async () => {
    await open(`/b/${room}?t=${thread}`);
    // In the conversation the words go to the field.
    await hears("vejo na sexta", 800);
    await press(field);
    await dictate();
    await composer.locator("[data-composer-dictate-stop]").tap();
    await expect(field).toHaveValue("vejo na sexta");
    await field.fill("");
    await openDoc();
    // Sent, then closed: it still goes.
    const kept = `Confirmado (${tag})`;
    await hears("pode publicar", 3000);
    await press(pencil);
    await composing();
    await field.fill(kept);
    await dictate();
    await sendDictation();
    await page.goBack();
    await closed();
    await expect(
      page
        .locator("[data-chat-message]")
        .filter({ hasText: `${kept} pode publicar` }),
    ).toHaveCount(1);
    await expect(line).toHaveAttribute("data-phone-bar-line", "normal");
    await closed();
    // Closed with nothing sent: the words go to the draft.
    await hears("amanhã eu vejo", 800);
    await press(pencil);
    await composing();
    await dictate();
    await composer.locator("[data-composer-close]").dispatchEvent("click");
    await closed();
    await expect(line).toHaveText("Rascunho: amanhã eu vejo");
    await expect(field).toBeHidden();
    // The text never came: what you had written stays, and the row says it.
    await hears(null, 3000);
    await press(pencil);
    await composing();
    await field.fill("Já escrito");
    await dictate();
    await sendDictation();
    await page.goBack();
    await closed();
    await expect(slot.locator("[data-slot-title]")).toBeVisible();
    await expect(line).toHaveText("Rascunho: Já escrito");
    await expect(
      page.locator("[data-chat-message]").filter({ hasText: "Já escrito" }),
    ).toHaveCount(0);
    await press(pencil);
    await field.fill("");
    await page.goBack();
    await closed();
    await page.unroute(/\/stt(\?|$)/);
  });

  await trial("the focus when the composer and the search close", async () => {
    await open(`/b/${room}?t=${thread}`);
    const focused = (selector: string) =>
      expect
        .poll(() =>
          page.evaluate(
            (one) => !!document.activeElement?.closest(one),
            selector,
          ),
        )
        .toBe(true);
    await openDoc();
    await press(pencil);
    await composing();
    await page.goBack();
    await closed();
    // A finger closed it: nothing has the focus, so no keyboard stays.
    assert.equal(
      await page.evaluate(() => document.activeElement?.tagName),
      "BODY",
    );
    await press(pencil);
    await composing();
    await field.press("Escape");
    await closed();
    await focused("[data-phone-bar-write]");
    await press(back);
    await resting();
    const chat = page.locator("[data-room-chat]"),
      scroll = () => chat.evaluate((node) => Math.round(node.scrollTop)),
      was = await scroll();
    await search();
    await expect(
      page.locator("[data-room-search-field] input:visible"),
    ).toBeFocused();
    // Escape in the field clears it (RoomSearchField); Voltar closes the search.
    await alone();
    await shot("33-search");
    await arrow.focus();
    await page.keyboard.press("Enter");
    await expect(layout).not.toHaveAttribute("data-sheet", "doc");
    await focused("[data-phone-bar-place]");
    assert.equal(await scroll(), was, "the conversation moved");
    // After a finger the focus shows nothing: no tooltip over the row, and no ring.
    const quiet = async () => {
      await page.waitForTimeout(400);
      await expect(
        page.locator('[data-slot="tooltip-content"]:visible'),
      ).toHaveCount(0);
      assert(
        !(await place.evaluate((node) => node.matches(":focus-visible"))),
        "the name shows a ring",
      );
    };
    // Closed by a finger or by the system's Back, the same: the focus does not fall to the page.
    for (const close of [() => press(arrow), () => page.goBack()]) {
      await search();
      await alone();
      await close();
      await expect(layout).not.toHaveAttribute("data-sheet", "doc");
      await resting();
      await focused("[data-phone-bar-place]");
      assert.equal(await scroll(), was, "the conversation moved");
      await quiet();
    }
    await shot("search-closed");
    // Over the room's threads list, the same.
    await open(`/b/${room}?threads=1`);
    for (const close of [() => press(arrow), () => page.goBack()]) {
      await search();
      await alone();
      await close();
      await expect(roomTab("threads")).toHaveAttribute("aria-current", "page");
      await focused("[data-phone-bar-place]");
      await quiet();
    }
  });

  await trial("an answer with the composer open keeps it open", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(field);
    await composing();
    // The sheet's own entry goes with one Back. The field must not wait for it: after the tap ended, an iPhone opens no
    // keyboard.
    const order = () =>
      page.evaluate(() => Reflect.get(window, "order") as string[]);
    await page.evaluate(() => {
      const seen: string[] = [];
      Reflect.set(window, "order", seen);
      addEventListener("popstate", () => seen.push("back"), true);
      const note = (name: string) => (event: FocusEvent) => {
        if (
          event.target instanceof HTMLTextAreaElement &&
          event.target.closest("[data-room-composer]")
        )
          seen.push(name);
      };
      document.addEventListener("focusin", note("field"));
      document.addEventListener("focusout", note("left"));
    });
    const said = page
      .locator("[data-chat-message]")
      .filter({ hasText: "Fechamos o que entra" })
      .first();
    await said.scrollIntoViewIfNeeded();
    const box = (await said.boundingBox())!;
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await page.waitForTimeout(700);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    // From here on: the sheet is up, and the field left the focus to it.
    await expect(page.locator("[data-message-sheet]")).toBeVisible();
    await page.waitForTimeout(700);
    await expect(field).not.toBeFocused();
    await page.evaluate(() => {
      (Reflect.get(window, "order") as string[]).length = 0;
    });
    await press(page.locator("[data-sheet-reply]"));
    await composing();
    await expect
      .poll(async () => (await order()).filter((one) => one === "back").length)
      .toBe(1);
    await page.waitForTimeout(500);
    // The sheet had the focus: the field takes it once, in the tap, and keeps it while the sheet's entry goes. A composer
    // that closes and opens again loses it, and takes it once more.
    assert.deepEqual(await order(), ["field", "back"]);
    await expect(field).toBeFocused();
    await expect(composer).toContainText("Fechamos o que entra");
    await shot("34-reply");
    const answer = `Combinado (${tag})`;
    await field.fill(answer);
    await press(send);
    const mine = page
      .locator("[data-chat-message]")
      .filter({ hasText: answer });
    await expect(mine).toHaveCount(1);
    // Your own message, edited where it is.
    await leave();
    await page.waitForTimeout(900);
    const own = (await mine.getByText(answer).first().boundingBox())!;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: own.x + own.width / 2, y: own.y + own.height / 2 }],
    });
    await page.waitForTimeout(700);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await press(page.locator("[data-sheet-edit]"));
    await expect(
      page.locator("[data-message-editor]").locator("textarea"),
    ).toBeFocused();
    await shot("35-edit");
    await press(page.locator("[data-message-editor-cancel]"));
    await expect(page.locator("[data-message-editor]")).toHaveCount(0);
    await expect(field).toBeVisible();
    await at(`/b/${room}?t=${thread}`);
  });

  await once("Back closes a dialog of the composer first", async () => {
    await open(`/b/${room}?t=${thread}`);
    await resting();
    const poll = page.getByRole("dialog").filter({
      has: page.locator("[data-poll-option]"),
    });
    const openPoll = async () => {
      await press(composer.locator("[data-composer-more]"));
      await press(page.getByRole("menuitem", { name: "Criar votação" }));
      await expect(poll).toBeVisible();
    };
    await openPoll();
    await page.goBack();
    await expect(poll).toHaveCount(0);
    await expect(field).toBeVisible();
    await expect(bar).toBeHidden();
    // Its own way out takes its entry too: nothing of it stays.
    await openPoll();
    await page.keyboard.press("Escape");
    await expect(poll).toHaveCount(0);
    await expect(field).toBeVisible();
    await page.waitForTimeout(400);
    await field.fill("Para depois");
    await press(composer.locator("[data-composer-more]"));
    await press(page.locator("[data-composer-schedule]"));
    await press(page.locator("[data-schedule-custom]"));
    const when = page.locator("[data-schedule-sheet]");
    await expect(when).toBeVisible();
    await page.goBack();
    await expect(when).toHaveCount(0);
    await expect(field).toHaveValue("Para depois");
    await expect(bar).toBeHidden();
    await field.fill("");
    await at(`/b/${room}?t=${thread}`);
  });

  await trial("a file that did not go, with the composer closed", async () => {
    await open(`/b/${room}?t=${thread}`);
    await resting();
    const files = /\/api\/books\/[^/]+\/files(\?|$)/;
    await page.route(files, async (route) => {
      if (route.request().method() === "GET") return route.fallback();
      await new Promise((done) => setTimeout(done, 1500));
      await route.fulfill({ status: 500, json: { error: "upload" } });
    });
    await composer.locator('input[type="file"]').setInputFiles({
      name: "plan.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 test"),
    });
    // The field has the file with its reason: the line at the top does not say it again. Over the Doc the bar does.
    await expect(composer).toContainText("plan.pdf");
    await page.waitForTimeout(2000);
    await expect(line).toHaveAttribute("data-phone-bar-line", "normal");
    await shot("36-upload-failed-field");
    await openDoc();
    await expect(line).toHaveAttribute("data-phone-bar-line", "failed");
    await expect(line).toContainText("plan.pdf");
    await shot("20-upload-failed");
    await page.unroute(files);
  });

  await once("a reload keeps the list under a pane", async () => {
    await open(`/b/${room}?threads=1`);
    await press(place);
    await press(map.locator('[data-phone-map-place="files"]'));
    await expect(name).toHaveText("Arquivos");
    await page.reload();
    await expect(place).toBeVisible();
    await expect(layout).toHaveAttribute("data-sheet", "doc");
    await page.goBack();
    await expect(roomTab("threads")).toHaveAttribute("aria-current", "page");
    await expect(row).toBeVisible();
    await at(`/b/${room}?threads=1`);
  });

  await once("a double tap on send", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(field);
    await composing();
    const text = `Fechado, publico às 18h (${tag})`;
    await field.fill(text);
    await page.waitForTimeout(700);
    const box = (await send.boundingBox())!,
      x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(120);
    await page.touchscreen.tap(x, y);
    const sent = page.locator("[data-chat-message]").filter({ hasText: text });
    await expect(sent).toHaveCount(1);
    await page.waitForTimeout(900);
    // One message; the second tap started no recording, and the field is still open for the next one.
    await expect(sent).toHaveCount(1);
    await expect(field).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(bar).toBeHidden();
    await expect(composer.locator("[data-voice-bar]")).toHaveCount(0);
    // A double tap on the conversation takes the keyboard away once, and stays in the thread.
    const { x: cx, y: cy } = await blank();
    await page.touchscreen.tap(cx, cy);
    await page.waitForTimeout(150);
    await page.touchscreen.tap(cx, cy);
    await page.waitForTimeout(700);
    await resting();
    await at(`/b/${room}?t=${thread}`);
    await expect(map).toHaveCount(0);
  });

  await trial("a permission answered from rest", async () => {
    await open(`/b/${room}`);
    const ask = async () => {
      const { id } = (await seed.agent("post", {
        room_id: room,
        text: "⏸ Seu Claude pede permissão: **Bash** · publicar\n`bun run publicar`\n\nSó vale a resposta da sua conta logada aqui.",
        choices: ["Aprovar", "Negar"],
      })) as { id?: number };
      assert(id && id > 0, "no question");
      return id;
    };
    const id = await ask();
    await expect(line).toHaveAttribute("data-phone-bar-line", "waiting");
    await resting();
    await shot("08-waiting");
    await press(slot.locator('[data-slot-action="open"]'));
    await expect(slot.locator("[data-ask-card]")).toBeVisible();
    await resting();
    await shot("09-question");
    await press(slot.locator('[data-ask-option="0"]'));
    await expect(line).toHaveAttribute("data-phone-bar-line", "normal");
    const { text } = (await seed.agent("permission_wait", {
      room_id: room,
      message_id: id,
      timeout_seconds: 8,
    })) as { text?: string };
    assert.equal(text, "Aprovar");
    await resting();
    // "Outra coisa…" is an answer you type: the field takes the focus for it.
    const typed = await ask();
    await press(slot.locator('[data-slot-action="open"]'));
    await press(
      slot.locator("[data-ask-option]").filter({ hasText: "Outra coisa" }),
    );
    await composing();
    await leave();
    await resting();
    await expect(line).toHaveAttribute("data-phone-bar-line", "waiting");
    await seed.agent("permission_close", { room_id: room, message_id: typed });
  });

  await trial("offline and an error at rest", async () => {
    await open(`/b/${room}?t=${thread}`);
    await drop(true);
    await expect(slot.locator("[data-slot-title]")).toHaveText("Sem conexão");
    await resting();
    await shot("10-offline");
    await drop(false);
    await expect(slot).toHaveCount(0);
    // What did not work, with the field at rest: the phone refuses the copy.
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(Error("no"));
      document.execCommand = () => false;
    });
    await press(place);
    await press(map.locator('[data-phone-map-action="link"]'));
    await expect(slot.locator("[data-slot-title]")).toBeVisible();
    await resting();
    const [note, foot] = [
      (await slot.boundingBox())!,
      (await field.boundingBox())!,
    ];
    assert(note.y + note.height <= foot.y + 1, "the row is over the field");
    await shot("11-error");
  });

  await once("somebody types while you read", async () => {
    await open(`/b/${room}?t=${thread}`);
    const them = await phone(seed.bia, { width: 390, scheme: "light" });
    try {
      await them.page.goto(`${base}/b/${room}?t=${thread}`);
      await them.page.getByRole("button", { name: "Pular" }).tap();
      const theirs = them.page
        .locator("[data-room-composer] [data-composer] textarea")
        .first();
      await theirs.tap();
      await theirs.pressSequentially("Estou escrevendo a resposta", {
        delay: 60,
      });
      const typing = page.locator("[data-typing-indicator]:visible");
      await expect(typing).toContainText("Bia");
      await resting();
      const [over, foot] = [
        (await typing.boundingBox())!,
        (await composer.boundingBox())!,
      ];
      assert(over.y + over.height <= foot.y + 1, "the line is over the field");
      await shot("16-typing");
    } finally {
      await them.context.close();
    }
  });

  await trial("the forward selection takes the composer's place", async () => {
    await open(`/b/${room}?t=${thread}`);
    const held = page
      .locator("[data-chat-message]")
      .filter({ hasText: "Fechamos o que entra" })
      .first();
    await held.scrollIntoViewIfNeeded();
    const box = (await held.boundingBox())!;
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await page.waitForTimeout(700);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await press(page.locator("[data-sheet-forward]"));
    await expect(
      page.locator("[data-forward-bar] [role=toolbar]"),
    ).toBeVisible();
    await expect(pencil).toHaveCount(0);
    await expect(field).toBeHidden();
    await expect(bar).toBeVisible();
    await shot("17-forward");
  });

  await trial("a group and a DM", async () => {
    await open(`/b/${group}`);
    await expect(name).toBeVisible();
    await resting();
    await press(place);
    assert.deepEqual(
      await map
        .locator("[data-phone-map-place]")
        .evaluateAll((all) =>
          all.map((one) => one.getAttribute("data-phone-map-place")),
        ),
      ["search", "reminders", "files", "apps"],
      "a group has no Threads, Doc, Equipe or Decisões",
    );
    await expect(map).toContainText("Bia");
    await shot("12-group");
    await press(map.locator(`[data-phone-map-room="${dm}"]`));
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/b/${dm}`);
    await expect(name).toHaveText("Bia Ramos");
    await press(field);
    await composing();
    await field.fill(`Olho agora (${tag})`);
    await page.waitForTimeout(700);
    await send.tap();
    await expect(
      page.locator("[data-chat-message]").filter({ hasText: `(${tag})` }),
    ).toHaveCount(1);
    await composing();
    await leave();
    await resting();
    await press(place);
    await shot("13-dm");
    await page.goBack();
    await press(back);
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/b/${group}`);
  });

  await trial("where nobody writes there is no field", async () => {
    /** A card in the field's place, as wide and at least as tall. */
    const reading = async (at: string, tabs: number) => {
      await expect(bar).toBeVisible();
      await expect(field).toBeHidden();
      await expect(pencil).toHaveCount(0);
      const box = (await page.locator(at).boundingBox())!,
        foot = (await bar.boundingBox())!,
        screen = page.viewportSize()!;
      assert.deepEqual(
        [box.x, screen.width - box.x - box.width],
        [16, 16],
        `${at}: the sides`,
      );
      assert(box.height >= 60, `${at}: ${box.height}px tall`);
      await expect(page.locator("[data-phone-room-tab]:visible")).toHaveCount(
        tabs,
      );
      assert(
        Math.abs(foot.y - (box.y + box.height) - 8) <= 0.5,
        `${at}: ${foot.y - box.y - box.height}px over the bar`,
      );
      assert.equal(screen.height - foot.y - foot.height, 12, `${at}: the foot`);
    };
    await open(`/b/${archived}`);
    await expect(page.locator("[data-archived-composer]")).toBeVisible();
    await reading("[data-archived-composer]", 2);
    await shot("14-archived");
    if (state) {
      await open(`/b/${channel}`);
      await expect(page.locator("[data-receive-only]")).toBeVisible();
      await reading("[data-receive-only]", 0);
      await shot("15-receive-only");
    }
  });

  await once("the drawer of the threads list starts a thread", async () => {
    await open(`/b/${room}?threads=1`);
    await expect(page.locator("[data-room-fab]:visible")).toHaveCount(0);
    await press(place);
    const start = map.locator('[data-phone-map-place="new"]');
    await expect(start).toHaveText("Nova thread");
    await press(start);
    await expect(map).toHaveCount(0);
    await expect(page.getByRole("dialog").locator("textarea")).toBeVisible();
  });

  await trial(
    "the room's tabs are in the bar of its conversations and of its list",
    async () => {
      await open(`/b/${room}?threads=1`);
      await expect(roomTab("threads")).toHaveAttribute("aria-current", "page");
      await shot("room-tabs-list");
      await press(roomTab("chat"));
      await at(`/b/${room}`);
      await expect(roomTab("chat")).toHaveAttribute("aria-current", "page");
      await expect(docked).toBeVisible();
      await shot("room-tabs-chat");
      await search();
      await alone();
      await press(arrow);
      await expect(roomTab("chat")).toHaveAttribute("aria-current", "page");
      await press(field);
      const keyboard = (covered: number) =>
        page.evaluate((px) => Reflect.get(window, "fakeKeyboard")(px), covered);
      await keyboard(300);
      await expect(field).toBeVisible();
      await expect(roomTab("chat")).toHaveCount(0);
      await keyboard(0);
      await expect(roomTab("chat")).toHaveAttribute("aria-current", "page");
      await press(roomTab("threads"));
      await at(`/b/${room}?threads=1`);
      await press(row);
      await at(`/b/${room}?t=${thread}`);
      await expect(roomTab("threads")).toHaveAttribute("aria-current", "page");
      await expect(field).toBeVisible();
      await shot("room-tabs-open-thread");
      await press(back);
      await at(`/b/${room}?threads=1`);
      await press(place);
      await press(map.locator('[data-phone-map-room="inbox"]'));
      await at("/");
      await expect(page.locator("[data-phone-tabs]")).toBeVisible();
    },
  );

  await context.close();
}

/** The narrowest phone, a phone on its side, and the largest text of the browser. */
async function sizes() {
  for (const [id, width, height, text] of [
    ["320", 320, 568, 16],
    ["landscape", 667, 375, 16],
    ["large-text", 390, 844, 24],
    ["320-large-text", 320, 568, 24],
    ["430", 430, 932, 16],
  ] as const) {
    const { context, page } = await phone(me.email, {
      width,
      height,
      scheme: "light",
    });
    try {
      if (text !== 16)
        await page.addInitScript((size) => {
          new MutationObserver((_, watch) => {
            if (!document.documentElement) return;
            document.documentElement.style.fontSize = `${size}px`;
            watch.disconnect();
          }).observe(document, { childList: true });
        }, text);
      await page.goto(`${base}/b/${room}?t=${thread}`);
      const title = page.locator("[data-phone-bar-title]:visible");
      await expect(title).toHaveText("Lançamento de janeiro");
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${output}/23-${id}.png` });
      pictures.push(`23-${id}.png`);
      assert.deepEqual(await under(page), [], id);
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert(wide <= 0, `${id}: ${wide}px wider than the screen`);
      assert(
        (await title.boundingBox())!.width > 60,
        `${id}: no room for the name`,
      );
      await page.waitForTimeout(700);
      const open = page.locator("[data-room-composer] [data-composer]"),
        words = open.locator("textarea").first();
      await words.tap();
      await expect(words).toBeFocused();
      // A phone with its keyboard has no bar.
      const covered = id === "landscape" ? 180 : 260,
        names = page.locator("[data-phone-room-bar]:visible"),
        keyboard = (px: number) =>
          page.evaluate(
            (value) => Reflect.get(window, "fakeKeyboard")(value),
            px,
          );
      await keyboard(covered);
      await expect(page.locator("html[data-keyboard]")).toHaveCount(1);
      await expect(names).toHaveCount(0);
      const box = (await open.boundingBox())!;
      assert(
        box.x >= 0 &&
          box.x + box.width <= width &&
          box.y >= 0 &&
          box.y + box.height <= height - covered,
        `${id}: the composer is out of the screen`,
      );
      await words.fill("Oi");
      const round = (await open.locator("[data-composer-send]").boundingBox())!;
      assert(
        Math.abs(round.width - round.height) < 1,
        `${id}: the send button is ${round.width}×${round.height}`,
      );
      await page.screenshot({ path: `${output}/24-${id}-writing.png` });
      await words.fill("");
      pictures.push(`24-${id}-writing.png`);
      await keyboard(0);
      await expect(words).not.toBeFocused();
      await expect(words).toBeVisible();
      await expect(names).toBeVisible();
      await page.waitForTimeout(700);
      await page.locator("[data-phone-bar-place]:visible").tap();
      await expect(page.locator("[data-phone-map]")).toBeVisible();
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${output}/25-${id}-map.png` });
      pictures.push(`25-${id}-map.png`);
      await statusesFit(page, id, text === 16 ? 2 : 1);
      await mapFits(page, id);
      if (id === "320-large-text") {
        // Twice the normal size, in the drawer that is open.
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "32px";
          document
            .querySelector("[data-phone-map] [role=radiogroup]")!
            .scrollIntoView({ block: "start" });
        });
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${output}/25-320-double-text-map.png` });
        pictures.push("25-320-double-text-map.png");
        await statusesFit(page, "320 at 200%", 1);
      }
    } catch (error) {
      broken.push(
        `size ${id}: ${String(error).split("\n").slice(0, 8).join(" ")}`,
      );
    }
    await context.close();
  }
}

/** The strip at the top: what a thread has, what a room pinned, and nothing where there is nothing. */
async function strip() {
  const phones = [
    [390, 844, "light"],
    [390, 844, "dark"],
    [320, 568, "light"],
    [320, 568, "dark"],
  ] as const;
  await Promise.all(
    phones.map(async ([width, height, scheme]) => {
      const id = `strip-${scheme}-${width}`,
        { context, page } = await phone(me.email, { width, height, scheme }),
        row = page.locator("[data-phone-strip]"),
        items = row.locator("[data-phone-strip-item]"),
        title = page.locator("[data-phone-bar-title]:visible");
      const shot = async (name: string) => {
        await page.waitForTimeout(700);
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
          0,
          `${id} ${name}: wider than the screen`,
        );
        for (const box of await items.evaluateAll((all) =>
          all.map((one) => {
            const { width, height } = one.getBoundingClientRect();
            return { width, height };
          }),
        ))
          assert(
            box.width >= 44 && box.height >= 44,
            `${id} ${name}: ${box.width}×${box.height}`,
          );
        await page.screenshot({ path: `${output}/${name}-${id}.png` });
        pictures.push(`${name}-${id}.png`);
      };
      try {
        await page.goto(`${base}/b/${other}?t=${files}`);
        await expect(title).toHaveText("Página de preços");
        await expect(items).toHaveText([
          "tabela.csv",
          "textos-da-pagina-de-precos-revisados.md",
          "simulador",
          "placar",
        ]);
        // The row over the chat that everybody else has is not here too.
        await expect(page.locator("[data-thread-files]")).toHaveCount(0);
        await shot("40-thread");
        await items.first().tap();
        await expect(page.getByText("plano").first()).toBeVisible();
        await page.goto(`${base}/b/${other}`);
        // A link that is pinned is no app.
        await expect(items).toHaveText(["Placar", "Simulador de preços"]);
        await shot("41-room");
        await page.goto(`${base}/b/${other}?threads=1`);
        await expect(items).toHaveText(["Placar", "Simulador de preços"]);
        await shot("42-threads");
        await items.first().tap();
        await expect(items.first()).toHaveAttribute("aria-current", "true");
        await expect(row).toBeVisible();
        await shot("43-app");
        // The picture that slides in has the strip at its place: the page does not move when the room comes.
        await page.goto(`${base}/`);
        const inbox = page.locator(
          `[data-thread-inbox-row="${other}/${files}"]`,
        );
        await expect(inbox).toBeVisible();
        await page.waitForTimeout(700);
        await page.evaluate(() => {
          const tops: (number | null)[] = [];
          Reflect.set(window, "stripTops", tops);
          const read = () => {
            const picture = document.querySelector("[data-page-preview]");
            if (picture)
              tops.push(
                picture
                  .querySelector("[data-phone-strip]")
                  ?.getBoundingClientRect().bottom ?? null,
              );
            requestAnimationFrame(read);
          };
          read();
        });
        await inbox.tap();
        await expect(page.locator("[data-page-preview]")).toHaveCount(0);
        await expect(items).toHaveCount(4);
        const end = await row.evaluate(
            (node) => node.getBoundingClientRect().bottom,
          ),
          tops = (await page.evaluate(() =>
            Reflect.get(window, "stripTops"),
          )) as (number | null)[];
        assert(tops.length, `${id}: no picture slid in`);
        assert.deepEqual([...new Set(tops)], [end], `${id}: the strip moved`);
        // Nothing to show: no empty row.
        for (const path of [
          `/b/${room}?t=${thread}`,
          `/b/${room}`,
          `/b/${dm}`,
        ]) {
          await page.goto(`${base}${path}`);
          await expect(title).toBeVisible();
          await expect(row).toHaveCount(0);
        }
      } catch (error) {
        broken.push(
          `${id}: ${String(error).split("\n").slice(0, 8).join(" ")}`,
        );
        await page
          .screenshot({ path: `${output}/broken-${id}.png` })
          .catch(() => {});
      }
      await context.close();
    }),
  );
}

/** Each list of the home at rest and with its drawer open, for the eye. */
async function homes() {
  const phones = [
    [390, 844, "light"],
    [390, 844, "dark"],
    [320, 568, "light"],
    [320, 568, "dark"],
  ] as const;
  await Promise.all(
    phones.map(async ([width, height, scheme]) => {
      const { context, page } = await phone(me.email, {
        width,
        height,
        scheme,
      });
      for (const [route, tab] of [
        ["56-home-inbox", "inbox"],
        ["57-home-rooms", "rooms"],
        ["58-home-dms", "dms"],
      ] as const) {
        const id = `${route}-${scheme}-${width}`,
          bar = page.locator("[data-phone-tabs]"),
          drawer = page.locator("[data-home-drawer]");
        try {
          await page.goto(`${base}/`);
          await bar.locator(`[data-phone-tab="${tab}"]`).tap();
          await page.waitForTimeout(900);
          assert.equal(
            await page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
            0,
            "wider than the screen",
          );
          const take = async (state: string) => {
            const file = `${route}-${state}-${scheme}-${width}.png`;
            await page.screenshot({ path: `${output}/${file}` });
            pictures.push(file);
          };
          await take("closed");
          const grip = (await bar
            .locator("[data-phone-bar-grip]")
            .boundingBox())!;
          await page.touchscreen.tap(grip.x + grip.width / 2, grip.y + 8);
          await expect(drawer).toBeVisible();
          await page.waitForTimeout(700);
          await take("open");
        } catch (error) {
          broken.push(
            `${id}: ${String(error).split("\n").slice(0, 8).join(" ")}`,
          );
          await page
            .screenshot({ path: `${output}/broken-${id}.png` })
            .catch(() => {});
        }
      }
      await context.close();
    }),
  );
}

/** Each page of a room at rest and with its drawer open, for the eye: what the drawer has is in the trials. */
async function routes() {
  const phones = [
    [390, 844, "light"],
    [390, 844, "dark"],
    [320, 568, "light"],
    [320, 568, "dark"],
  ] as const;
  await Promise.all(
    phones.map(async ([width, height, scheme]) => {
      const { context, page } = await phone(me.email, {
          width,
          height,
          scheme,
        }),
        map = page.locator("[data-phone-map]"),
        place = page.locator(
          "[data-phone-bar-place]:visible:not([data-phone-map] *)",
        );
      for (const [route, path, pane] of [
        ["50-thread", `/b/${other}?t=${files}`],
        ["51-room", `/b/${other}`],
        ["52-threads", `/b/${other}?threads=1`],
        ["53-pane", `/b/${other}?t=${files}`, "files"],
        ["54-dm", `/b/${dm}`],
        ["55-group", `/b/${group}`],
      ] as const) {
        const id = `${route}-${scheme}-${width}`;
        try {
          await page.goto(`${base}${path}`);
          await expect(place).toBeVisible();
          await page.waitForTimeout(900);
          if (pane) {
            await place.tap();
            await map.waitFor();
            await page.waitForTimeout(600);
            await map.locator(`[data-phone-map-place="${pane}"]`).tap();
            await expect(map).toHaveCount(0);
            await page.waitForTimeout(700);
          }
          assert.equal(
            await page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
            0,
            "wider than the screen",
          );
          assert.deepEqual(await under(page), []);
          const take = async (state: string) => {
            const file = `${route}-${state}-${scheme}-${width}.png`;
            await page.screenshot({ path: `${output}/${file}` });
            pictures.push(file);
          };
          await take("closed");
          await place.tap();
          await expect(map).toBeVisible();
          await page.waitForTimeout(600);
          await take("open");
          await mapFits(page, id);
          const conversation = path.endsWith(dm) || path.endsWith(group);
          await expect(map.getByText("Nesta conversa")).toHaveCount(
            conversation ? 1 : 0,
          );
          await expect(map.getByText("Copiar link da conversa")).toHaveCount(
            conversation ? 1 : 0,
          );
          if (conversation)
            await expect(map.getByText(/\bsala$/)).toHaveCount(0);
          if (width === 320) await take("open-end");
        } catch (error) {
          broken.push(
            `${id}: ${String(error).split("\n").slice(0, 8).join(" ")}`,
          );
          await page
            .screenshot({ path: `${output}/broken-${id}.png` })
            .catch(() => {});
        }
      }
      await context.close();
    }),
  );
}

/** The same room for a person without the flag: today's bars, and nothing of this one in the page. */
async function off() {
  const { context, page } = await phone(seed.bia, {
    width: 390,
    scheme: "light",
  });
  const as = (email: string) =>
    context.addCookies([
      { name: "dev_as", value: encodeURIComponent(email), url: base },
    ]);
  try {
    // The person with the flag used this browser before: their bar is not the next person's, not for one frame.
    await as(me.email);
    await page.goto(`${base}/b/${room}?t=${thread}`);
    await expect(page.locator("[data-phone-room-bar]:visible")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => localStorage.getItem("deco-phone-bar-server")),
      )
      .toBeTruthy();
    await as(seed.bia);
    await page.addInitScript(() => {
      const seen: string[] = [];
      Reflect.set(window, "seenBars", seen);
      new MutationObserver(() => {
        if (
          document.querySelector(
            "[data-phone-room-bar], [data-phone-field-skeleton]",
          )
        )
          seen.push(location.href);
      }).observe(document, { childList: true, subtree: true });
    });
    await page.route("**/api/me", async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      await route.continue().catch(() => {});
    });
    await page.goto(`${base}/b/${room}?t=${thread}`);
    // A person's first room opens the welcome over the page.
    await page.getByRole("button", { name: "Pular" }).tap();
    await expect(page.locator("[data-phone-thread-bar]")).toBeVisible();
    await expect(
      page.locator("[data-room-bar] [data-phone-back]"),
    ).toBeVisible();
    await expect(
      page.locator("[data-room-composer] [data-composer] textarea").first(),
    ).toBeVisible();
    await expect(
      page.locator(
        "[data-phone-room-bar], [data-phone-map], [data-composer-rest], [data-composer-close]",
      ),
    ).toHaveCount(0);
    // Nothing floats: the room keeps no place for a bar, and the chat ends over the composer.
    await expect(page.locator('[style*="--phone-bar"]')).toHaveCount(0);
    assert.equal(
      await page
        .locator("[data-room-chat]")
        .evaluate((node) => getComputedStyle(node).paddingBottom),
      "0px",
    );
    assert.deepEqual(
      await page.evaluate(() => Reflect.get(window, "seenBars")),
      [],
      "the bar of the person before showed",
    );
    // Their own answer takes the other one away.
    await expect
      .poll(() =>
        page.evaluate(() => localStorage.getItem("deco-phone-bar-server")),
      )
      .toBe("");
    // A pane's own entry is the only one that the page adds.
    await page.locator('[data-phone-thread-item="doc"]').tap();
    await expect(page.locator("[data-room-layout]")).toHaveAttribute(
      "data-sheet",
      "doc",
    );
    await page.goBack();
    await expect(page.locator("[data-room-layout]")).not.toHaveAttribute(
      "data-sheet",
      "doc",
    );
    await page.screenshot({ path: `${output}/18-flag-off.png` });
    // The files of a thread stay over their chat.
    await page.goto(`${base}/b/${other}?t=${files}`);
    await expect(page.locator("[data-thread-files]")).toBeVisible();
    await expect(page.locator("[data-phone-strip]")).toHaveCount(0);
    // Their home: the tabs on the screen's foot, from edge to edge, and Back does not know the sheet of the +.
    await page.goto(`${base}/`);
    const tabs = page.locator("[data-phone-tabs]");
    await expect(tabs).toBeVisible();
    await expect(page.locator("[data-home-new]")).toBeVisible();
    await expect(page.locator("[data-home-search]")).toBeVisible();
    await expect(tabs.locator("[data-phone-tab]")).toHaveCount(4);
    await expect(tabs.locator('[data-phone-tab="profile"]')).toBeVisible();
    await expect(
      page.locator("[data-phone-bar-grip], [data-home-drawer]"),
    ).toHaveCount(0);
    const flat = (await tabs.boundingBox())!;
    assert.deepEqual([flat.x, flat.width, flat.y + flat.height], [0, 390, 844]);
    const entries = await page.evaluate(() => history.length);
    await page.locator("[data-home-new]").tap();
    const sheet = page.locator("[data-new-message-sheet]");
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(600);
    const drawer = (await sheet.boundingBox())!;
    assert.deepEqual([drawer.x, drawer.width], [0, 390]);
    assert.equal(await page.evaluate(() => history.length), entries);
  } catch (error) {
    broken.push(`flag off: ${String(error).split("\n").slice(0, 8).join(" ")}`);
    await page.screenshot({ path: `${output}/broken-off.png` }).catch(() => {});
  }
  await context.close();
}

try {
  await off();
  await sizes();
  for (const [width, scheme] of [
    [390, "light"],
    [360, "dark"],
  ] as const) {
    await run(width, scheme);
    console.log(`phone bottom bar ${scheme}-${width}: done`);
  }
  // Last: they read the DM, and the home needs it unread.
  await homes();
  await strip();
  await routes();
  assert.equal(broken.length, 0, `\n${broken.join("\n")}`);
} finally {
  await writeFile(
    `${output}/results.json`,
    `${JSON.stringify({ pictures, broken, seconds }, null, 2)}\n`,
  );
  await browser.close();
}
console.log(`phone bottom bar: ${pictures.length} pictures`);
