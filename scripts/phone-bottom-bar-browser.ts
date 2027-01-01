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
const { room, thread, long, other, group, dm, archived } = seed;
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
/** The bar floats over the room: what of the room is under it, where it must be over it. Empty: nothing. */
const under = (page: Page) =>
  page.evaluate(() => {
    const shown = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].filter((node) =>
        // A closed pane keeps its place and is `visibility: hidden`.
        node.checkVisibility({ visibilityProperty: true }),
      );
    const bar = shown("[data-phone-room-bar]")[0];
    if (!bar) return ["no bar"];
    const foot = bar.getBoundingClientRect(),
      found: string[] = [];
    if (foot.left < 0 || foot.right > innerWidth || foot.bottom > innerHeight)
      found.push("the bar is out of the screen");
    for (const selector of [
      "[data-chat-latest]",
      "[data-chat-mention-next]",
      "[data-typing-indicator]",
      "[data-composer-slot]",
      "[data-archived-composer]",
      "[data-receive-only]",
      "[data-forward-bar] [role=toolbar]",
      "[data-room-document]",
    ])
      for (const node of shown(selector)) {
        const box = node.getBoundingClientRect();
        if (box.height && box.bottom > foot.top + 0.5)
          found.push(`${selector} ends ${box.bottom - foot.top}px under it`);
      }
    // At the end of the conversation the last message is all over the bar and over the card on it.
    const chat = shown("[data-room-chat]")[0];
    if (chat && !chat.inert) {
      if (chat.getBoundingClientRect().bottom < innerHeight - 1)
        found.push("the conversation does not go on behind the bar");
      const card = document.querySelector("[data-room-composer]")!,
        top = Math.min(foot.top, card.getBoundingClientRect().top),
        last = [...chat.querySelectorAll("[data-chat-message]")].at(-1);
      if (chat.scrollHeight - chat.scrollTop - chat.clientHeight < 2 && last) {
        const end = last.getBoundingClientRect().bottom;
        if (end > top + 0.5)
          found.push(`the last message ends ${end - top}px under it`);
      }
    }
    return found;
  });
const broken: string[] = [],
  pictures: string[] = [];
/** The open map: a place has one line, and the field at its foot is all in view. Where the screen is too small for all of
 *  it, the foot fades until you are at the end. `whole`: it must fit, with the small places in two rows. */
async function mapFits(page: Page, id: string, whole: boolean) {
  const search = page.locator("[data-phone-map-search]"),
    read = () =>
      search.evaluate((field) => {
        const scroller = field.closest<HTMLElement>(".overflow-y-auto")!,
          places = [
            ...document.querySelectorAll<HTMLElement>("[data-phone-map-place]"),
          ].filter((node) => node.dataset.phoneMapPlace !== "thread"),
          small = [
            ...places.filter((node) => !node.querySelector(".break-words")),
            ...document.querySelectorAll("[data-phone-map-agents]"),
          ];
        return {
          folded: places
            .filter(
              (node) =>
                (node.querySelector(".break-words")?.getBoundingClientRect()
                  .height ?? 0) >
                1.6 * parseFloat(getComputedStyle(node).lineHeight),
            )
            .map((node) => node.innerText),
          rows: new Set(
            small.map((node) => Math.round(node.getBoundingClientRect().top)),
          ).size,
          cut:
            field.getBoundingClientRect().bottom >
            scroller.getBoundingClientRect().bottom + 0.5,
          fades: getComputedStyle(scroller).maskImage !== "none",
        };
      });
  const first = await read();
  assert.deepEqual(first.folded, [], `${id}: a place has two lines`);
  if (whole)
    assert.deepEqual(
      [first.cut, first.rows],
      [false, 2],
      `${id}: the map does not fit`,
    );
  assert.equal(first.fades, first.cut, `${id}: the foot fades when it is cut`);
  await search.evaluate((field) => {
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
  const bar = page.locator("[data-room-tabbar] [data-phone-room-bar]"),
    place = page.locator("[data-phone-bar-place]"),
    name = place.locator("[data-phone-bar-title]"),
    line = place.locator("[data-phone-bar-line]"),
    back = page.locator("[data-phone-bar-back]:visible"),
    pencil = page.locator("[data-phone-bar-write]:visible"),
    map = page.locator("[data-phone-map]"),
    composer = page.locator("[data-room-composer] [data-composer]"),
    field = composer.locator("textarea").first(),
    send = composer.locator("[data-composer-send]"),
    slot = page.locator("[data-room-composer] [data-composer-slot]"),
    layout = page.locator("[data-room-layout]");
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
    // Every button of the bar and of the map takes a finger. The drawer's own handle is the design system's.
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "[data-phone-room-bar] button, [data-phone-tabs] button, [data-phone-map] button:not([data-drawer-handle])",
        ),
      ]
        .filter((node) => node.checkVisibility())
        .map((node) => {
          const box = node.getBoundingClientRect();
          return { text: node.innerText, w: box.width, h: box.height };
        })
        .filter((box) => box.w < 44 || box.h < 44),
    );
    assert.deepEqual(small, [], `${id}: under 44 px`);
    if (await bar.isVisible())
      assert.deepEqual(await under(page), [], `${id}: covered by the bar`);
    const file = `${id}-${tag}.png`;
    await page.screenshot({ path: `${output}/${file}` });
    pictures.push(file);
  };
  /** At rest: the bar, and the composer without a field. */
  const resting = async () => {
    await expect(bar).toBeVisible();
    await expect(field).toBeHidden();
  };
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
  const swipe = async (from: { x: number; y: number }, dy: number) => {
    const touch = await context.newCDPSession(page),
      send = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
        touch.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: y === undefined ? [] : [{ x: from.x, y }],
        });
    await send("touchStart", from.y);
    for (let step = 1; step <= 6; step++)
      await send("touchMove", from.y + (dy * step) / 6);
    await send("touchEnd");
    await touch.detach();
  };
  const trial = async (id: string, body: () => Promise<void>) => {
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
  };

  await trial("one bar, no other", async () => {
    await open(`/b/${room}?t=${thread}`);
    await resting();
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

  await trial("the bar floats and does not move", async () => {
    // Where the bar is at each frame of a load: the room that still loads has it in the same place.
    await page.addInitScript(() => {
      const places = new Set<string>();
      Reflect.set(window, "barPlaces", places);
      const look = () => {
        for (const node of document.querySelectorAll<HTMLElement>(
          "[data-phone-room-bar]",
        ))
          if (node.checkVisibility()) {
            const { x, y, width, height } = node.getBoundingClientRect();
            places.add([x, y, width, height].map(Math.round).join(" "));
          }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await open(`/b/${room}?t=${thread}`);
    await page.waitForTimeout(1000);
    const box = (await bar.boundingBox())!,
      screen = page.viewportSize()!;
    assert.deepEqual(
      [box.x, screen.width - box.x - box.width, box.height],
      [16, 16, 60],
      "the sides and the height",
    );
    assert.equal(screen.height - box.y - box.height, 12, "the foot");
    assert.equal(
      await page.evaluate(
        () => (Reflect.get(window, "barPlaces") as Set<string>).size,
      ),
      1,
      "the bar moved while the room loaded",
    );
    // Open, the composer is in the same place, with the same size.
    await press(pencil);
    await composing();
    assert.deepEqual(await composer.boundingBox(), box, "the composer's place");
    await page.goBack();
    await resting();
    // Away from the end: ↓ is over the bar, it takes the tap, and the end is all in view again.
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
    const box = (await bar.boundingBox())!,
      panel = page.locator("[data-drawer-surface]"),
      foot = box.y + box.height;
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
      Math.abs(up[0]! - box.y) <= 24,
      `the map starts at ${up[0]}, the bar is at ${box.y}`,
    );
    assert(
      up.every((top, i) => !i || top <= up[i - 1]! + 1),
      `the map goes only up: ${up}`,
    );
    assert.deepEqual(
      [high.x, high.width, high.y + high.height],
      [box.x, box.width, foot],
      "the map has the bar's place",
    );
    await mapFits(page, tag, true);
    await watch();
    await page.goBack();
    await expect(map).toHaveCount(0);
    const down = await tops();
    assert(
      Math.abs(down.at(-1)! - box.y) <= 12,
      `the map ends at ${down.at(-1)}, the bar is at ${box.y}`,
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
    await press(pencil);
    await composing();
    await page.evaluate(() => history.back());
    await resting();
    await press(pencil);
    await composing();
    await page.goBack();
    await resting();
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
    await press(pencil);
    await composing();
    assert.equal(
      await composer.evaluate((node) => getComputedStyle(node).animationName),
      "none",
    );
    await page.goBack();
    await resting();
    await page.emulateMedia({ reducedMotion: null, colorScheme: scheme });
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
    await expect(name).toHaveText("Threads");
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
      plus = page.locator("[data-home-new]"),
      sheet = page.locator("[data-new-message-sheet]");
    await seed.say(dm, `Viu a mensagem nova? ${tag}`, seed.bia);
    await page.goto(`${base}/`);
    await expect(tabs).toBeVisible();
    await expect(plus).toBeVisible();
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
    // The round button is where a room has its pencil, and nothing floats over the list.
    await expect(tabs.locator("[data-home-new]")).toHaveCount(1);
    await expect(page.locator("[data-home-fab]")).toHaveCount(0);
    const round = (await plus.locator("span").boundingBox())!;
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
    await expect(pencil).toBeVisible();
    await page.waitForTimeout(700);
    assert.deepEqual(
      [
        await bar.boundingBox(),
        await pencil.locator("span").first().boundingBox(),
      ],
      [box, round],
      "the room's bar is another object",
    );
    await press(back);
    await at("/");
    await expect(tab("rooms")).toHaveAttribute("aria-current", "page");
    assert.deepEqual(await tabs.boundingBox(), box, "the bar moved");
    // "chat", with the day's summary: the room's bar.
    await tab("inbox").tap();
    await page.locator("[data-chat-pinned] button:visible").first().tap();
    await expect(place).toBeVisible();
    await expect(tabs).toHaveCount(0);
    await page.waitForTimeout(700);
    assert.deepEqual(await bar.boundingBox(), box, "the bar of chat");
    await shot("30-home-chat");
    await press(back);
    await at("/");
    await expect(tabs).toBeVisible();
    // The keyboard takes its place (keyboard.ts sets the mark; Chromium has no keyboard here).
    await page.evaluate(() =>
      document.documentElement.toggleAttribute("data-keyboard", true),
    );
    await expect(tabs).toBeHidden();
    await page.evaluate(() =>
      document.documentElement.toggleAttribute("data-keyboard", false),
    );
    await expect(tabs).toBeVisible();
    // The + grows from the bar, and Back closes it and stays here.
    await plus.tap();
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(500);
    const grown = (await sheet.boundingBox())!;
    assert.deepEqual(
      [grown.x, grown.width, Math.round(grown.y + grown.height)],
      [box.x, box.width, box.y + box.height],
      "the sheet's place",
    );
    await shot("29-home-new");
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await at("/");
    await expect(tabs).toBeVisible();
    // Closed on the scrim, it leaves no entry: the page before is one Back away.
    await plus.tap();
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(500);
    await page.touchscreen.tap(screen.width / 2, 20);
    await expect(sheet).toHaveCount(0);
    // What each of its rows opens stays there. A page that it opens is one Back from the home, and Forward goes to it
    // again: no entry of the sheet is between the two.
    const field = sheet.getByRole("textbox"),
      more = async (act: () => Promise<void>) => {
        await page.waitForTimeout(700);
        await plus.tap();
        await expect(sheet).toBeVisible();
        await page.waitForTimeout(400);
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
    await dialog("Nova sala").locator("#new-room").fill(`Sala nova ${tag}`);
    await dialog("Nova sala").locator('[type="submit"]').tap();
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
    await expect(
      map.locator('[data-phone-map-place="thread"]'),
    ).toHaveAttribute("aria-current", "page");
    assert.deepEqual(
      await map
        .locator("[data-phone-map-place]")
        .evaluateAll((all) =>
          all.map((one) => one.getAttribute("data-phone-map-place")),
        ),
      [
        "thread",
        "threads",
        "chat",
        "doc",
        "people",
        "files",
        "apps",
        "decisions",
        "reminders",
      ],
    );
    await shot("03-map");
    await press(map.locator('[data-phone-map-place="doc"]'));
    await expect(layout).toHaveAttribute("data-sheet", "doc");
    await expect(name).toHaveText("Doc");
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
    await resting();
    await expect(layout).toHaveAttribute("data-sheet", "doc");
    await page.goBack();
    await expect(layout).not.toHaveAttribute("data-sheet", "doc");
    await at(`/b/${room}?t=${thread}`);
    await press(place);
    await press(map.locator('[data-phone-map-place="chat"]'));
    await at(`/b/${room}`);
    await expect(name).toHaveText("Produto");
    await press(place);
    await press(map.locator('[data-phone-map-place="threads"]'));
    await at(`/b/${room}?threads=1`);
    // A pane over the threads list closes to it.
    await press(place);
    await press(map.locator('[data-phone-map-place="files"]'));
    await expect(name).toHaveText("Arquivos");
    await press(back);
    await expect(name).toHaveText("Threads");
    await expect(row).toBeVisible();
    await press(place);
    await press(map.locator("[data-phone-map-search]"));
    await expect(layout).toHaveAttribute("data-pane", "search");
    // The room's one search: its field alone at the top, with the focus, and threads by title.
    const words = page.locator("[data-room-search-field] input:visible");
    await expect(words).toBeFocused();
    await expect(page.locator("[data-phone-back]:visible")).toHaveCount(0);
    await words.fill("lancamento");
    await expect(
      page.locator(`[data-room-search] [data-search-thread="${thread}"]`),
    ).toBeVisible();
    await shot("19-search");
    await press(back);
    await expect(name).toHaveText("Threads");
    await expect(row).toBeVisible();
    await press(place);
    await press(map.locator("[data-phone-map-search]"));
    await words.fill("lancamento");
    await press(
      page.locator(`[data-room-search] [data-search-thread="${thread}"]`),
    );
    await at(`/b/${room}?t=${thread}`);
    await press(back);
    await at(`/b/${room}?threads=1`);
    await press(place);
    await press(map.locator("[data-phone-map-search]"));
    await expect(words).toBeFocused();
    await page.goBack();
    await expect(name).toHaveText("Threads");
    await press(place);
    await press(map.locator(`[data-phone-map-room="${other}"]`));
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/b/${other}`);
  });

  await trial("the actions of a thread", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(place);
    await press(map.locator("[data-phone-map-more]"));
    await expect(map).toHaveAttribute("data-phone-map", "actions");
    await shot("05-actions");
    await press(map.locator('[data-phone-map-action="link"]'));
    await expect(map).toHaveCount(0);
    await expect(slot.locator("[data-slot-title]")).toContainText("Copiado");
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      `${base}/b/${room}?t=${thread}`,
    );
    await press(place);
    await press(map.locator("[data-phone-map-more]"));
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
    await press(map.locator("[data-phone-map-more]"));
    await expect(map).toHaveAttribute("data-phone-map", "actions");
    await page.goBack();
    await expect(map).toHaveAttribute("data-phone-map", "map");
    await page.goBack();
    await expect(map).toHaveCount(0);
    await at(`/b/${room}?t=${thread}`);
    await press(pencil);
    await composing();
    await page.goBack();
    await resting();
    await at(`/b/${room}?t=${thread}`);
    // Search opens over the conversation.
    await press(place);
    await press(map.locator("[data-phone-map-search]"));
    await expect(layout).toHaveAttribute("data-sheet", "doc");
    await page.goBack();
    await expect(layout).not.toHaveAttribute("data-sheet", "doc");
    await at(`/b/${room}?t=${thread}`);
    await page.goBack();
    await at(`/b/${room}?threads=1`);
    // Forward comes to the thread, with nothing open over it.
    await page.goForward();
    await at(`/b/${room}?t=${thread}`);
    await resting();
    await expect(map).toHaveCount(0);
  });

  await trial("the draft is kept", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(pencil);
    await composing();
    await field.fill("Vou revisar hoje à tarde");
    await shot("06-writing");
    await page.goBack();
    await resting();
    await expect(line).toHaveAttribute("data-phone-bar-line", "draft");
    await expect(line).toHaveText("Rascunho: Vou revisar hoje à tarde");
    await expect(page.locator("[data-phone-bar-draft]")).toBeVisible();
    await shot("07-draft");
    await press(place);
    await press(map.locator('[data-phone-map-place="threads"]'));
    await at(`/b/${room}?threads=1`);
    await row.tap();
    await expect(line).toHaveAttribute("data-phone-bar-line", "draft");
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
    await resting();
    await expect(pencil).toBeFocused();
    await press(pencil);
    await field.press("Escape");
    await resting();
    await press(pencil);
    await field.fill("");
    await page.goBack();
    await expect(line).toHaveAttribute("data-phone-bar-line", "normal");
  });

  await trial("the field closes with no button", async () => {
    const here = `/b/${room}?t=${thread}`,
      up = page.locator("html[data-keyboard]"),
      draft = `Fecho o texto hoje (${tag})`;
    const write = async () => {
      await press(pencil);
      await composing();
      await keyboard(320);
      await expect(up).toHaveCount(1);
    };
    /** Long enough for a close that must not come. */
    const stays = async (why: string) => {
      await page.waitForTimeout(600);
      assert(await field.isVisible(), `${why}: the field closed`);
      await at(here);
    };
    const shut = async () => {
      await keyboard(0);
      await page.goBack();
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
          unread: !!node.querySelector("[data-chat-unread]"),
        };
      });
    await open(`/b/${room}?threads=1`);
    await row.tap();
    await at(here);
    await page.waitForTimeout(700);
    const rest = await scrolled();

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
    await expect(line).toHaveText(`Rascunho: ${draft}`);
    await expect(page.locator("[data-phone-bar-draft]")).toBeVisible();
    await at(here);
    await shot("32-field-closed");

    // Back to it: iOS's "Done" takes the focus too.
    await write();
    await expect(field).toHaveValue(draft);
    await field.evaluate((node: HTMLElement) => node.blur());
    await keyboard(0);
    await resting();

    // No keyboard on the screen: a hardware one.
    await press(pencil);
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

    // The conversation: a scroll and a selected text stay what they are, and a tap closes the field.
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
    await stays("a tap that drops the selection");
    await page.evaluate(() => getSelection()!.removeAllRanges());
    const plain = await blank();
    await page.touchscreen.tap(plain.x, plain.y);
    await resting();
    await at(here);
    await expect(line).toHaveText(`Rascunho: ${draft}`);
    await keyboard(0);

    // A control of the conversation does its own job.
    await write();
    await page.evaluate(() => {
      const link = document.createElement("a");
      link.href = "#";
      link.textContent = "link";
      link.dataset.trial = "";
      link.style.cssText =
        "position:sticky;top:120px;display:block;width:60px;height:44px";
      link.onclick = (event) => event.preventDefault();
      document.querySelector("[data-room-chat]")!.prepend(link);
    });
    await page.locator("[data-trial]").tap();
    await keyboard(0);
    await stays("a link");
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
      await expect(line).toHaveText(`Rascunho: ${draft}`);
      await keyboard(0);
    }
    await page.emulateMedia({ reducedMotion: null, colorScheme: scheme });

    // The page goes while the field is open, and while it closes: no Back of its own comes after.
    for (const closing of [false, true]) {
      await write();
      if (closing) await keyboard(0);
      await page.evaluate(() => history.go(-2));
      await at(`/b/${room}?threads=1`);
      await keyboard(0);
      await page.waitForTimeout(700);
      await at(`/b/${room}?threads=1`);
      await row.tap();
      await at(here);
      await resting();
    }
    await press(pencil);
    await field.fill("");
    await page.goBack();
    await expect(line).toHaveAttribute("data-phone-bar-line", "normal");
  });

  await trial(
    "the emoji list and the + menu take the keyboard's place",
    async () => {
      for (const control of ["[data-composer-emoji]", "[data-composer-more]"]) {
        // A reload with the field open opens it again: start from no page.
        await page.goto("about:blank");
        await open(`/b/${room}?t=${thread}`);
        await press(pencil);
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
  await trial("closed while a dictation is finished", async () => {
    await open(`/b/${room}?t=${thread}`);
    // Sent, then closed: it still goes.
    const kept = `Confirmado (${tag})`;
    await hears("pode publicar", 3000);
    await press(pencil);
    await composing();
    await field.fill(kept);
    await dictate();
    await sendDictation();
    await page.goBack();
    await resting();
    await expect(
      page
        .locator("[data-chat-message]")
        .filter({ hasText: `${kept} pode publicar` }),
    ).toHaveCount(1);
    await expect(line).toHaveAttribute("data-phone-bar-line", "normal");
    await resting();
    // Closed with nothing sent: the words go to the draft.
    await hears("amanhã eu vejo", 800);
    await press(pencil);
    await composing();
    await dictate();
    await composer.locator("[data-composer-close]").dispatchEvent("click");
    await resting();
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
    await resting();
    await expect(slot.locator("[data-slot-title]")).toBeVisible();
    await expect(line).toHaveText("Rascunho: Já escrito");
    await expect(
      page.locator("[data-chat-message]").filter({ hasText: "Já escrito" }),
    ).toHaveCount(0);
    await press(pencil);
    await field.fill("");
    await page.goBack();
    await resting();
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
    await press(pencil);
    await composing();
    await page.goBack();
    await resting();
    // A finger closed it: nothing has the focus, so no keyboard stays.
    assert.equal(
      await page.evaluate(() => document.activeElement?.tagName),
      "BODY",
    );
    await press(pencil);
    await composing();
    await field.press("Escape");
    await resting();
    await focused("[data-phone-bar-write]");
    await press(place);
    await press(map.locator("[data-phone-map-search]"));
    await expect(layout).toHaveAttribute("data-pane", "search");
    await expect(
      page.locator("[data-room-search-field] input:visible"),
    ).toBeFocused();
    // Escape in the field clears it (RoomSearchField); Voltar closes the search.
    await back.focus();
    await page.keyboard.press("Enter");
    await expect(layout).not.toHaveAttribute("data-sheet", "doc");
    await focused("[data-phone-bar-place]");
  });

  await trial("an answer with the composer open keeps it open", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(pencil);
    await composing();
    // Closed and opened again is a Back of the history: the field would take the focus after the tap ended.
    await page.evaluate(() => {
      const native = history.back.bind(history);
      Reflect.set(window, "backs", 0);
      history.back = () => {
        Reflect.set(window, "backs", Number(Reflect.get(window, "backs")) + 1);
        native();
      };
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
    await press(page.locator("[data-sheet-reply]"));
    await composing();
    assert.equal(
      await page.evaluate(() => Reflect.get(window, "backs")),
      0,
      "the composer closed and opened again",
    );
    await expect(composer).toContainText("Fechamos o que entra");
    await page.goBack();
    await resting();
    await at(`/b/${room}?t=${thread}`);
  });

  await trial("Back closes a dialog of the composer first", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(pencil);
    await composing();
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
    // Its own way out takes its entry too: the next Back closes the composer.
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
    await page.goBack();
    await resting();
    await at(`/b/${room}?t=${thread}`);
  });

  await trial("a file that did not go, with the composer closed", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(pencil);
    await composing();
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
    await page.goBack();
    await resting();
    await expect(line).toHaveAttribute("data-phone-bar-line", "failed");
    await expect(line).toContainText("plan.pdf");
    await shot("20-upload-failed");
    await page.unroute(files);
  });

  await trial("a reload keeps the list under a pane", async () => {
    await open(`/b/${room}?threads=1`);
    await press(place);
    await press(map.locator('[data-phone-map-place="files"]'));
    await expect(name).toHaveText("Arquivos");
    await page.reload();
    await expect(place).toBeVisible();
    await expect(layout).toHaveAttribute("data-sheet", "doc");
    await page.goBack();
    await expect(name).toHaveText("Threads");
    await expect(row).toBeVisible();
    await at(`/b/${room}?threads=1`);
  });

  await trial("a double tap on send", async () => {
    await open(`/b/${room}?t=${thread}`);
    await press(pencil);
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
    // A double tap on the conversation closes it once, and stays in the thread.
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
    // "Outra coisa…" is an answer you type: the composer opens for it.
    const typed = await ask();
    await press(slot.locator('[data-slot-action="open"]'));
    await press(
      slot.locator("[data-ask-option]").filter({ hasText: "Outra coisa" }),
    );
    await composing();
    await page.goBack();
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
    // What did not work, with the composer closed: the phone refuses the copy.
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(Error("no"));
      document.execCommand = () => false;
    });
    await press(place);
    await press(map.locator("[data-phone-map-more]"));
    await press(map.locator('[data-phone-map-action="link"]'));
    await expect(slot.locator("[data-slot-title]")).toBeVisible();
    await resting();
    const [note, foot] = [
      (await slot.boundingBox())!,
      (await bar.boundingBox())!,
    ];
    assert(note.y + note.height <= foot.y + 1, "the row is over the bar");
    await shot("11-error");
  });

  await trial("somebody types while you read", async () => {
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
        (await bar.boundingBox())!,
      ];
      assert(over.y + over.height <= foot.y + 1, "the line is over the bar");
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
      ["chat", "files", "apps", "reminders"],
      "a group has no Threads, Doc, Equipe or Decisões",
    );
    await expect(map).toContainText("Bia");
    await shot("12-group");
    await press(map.locator(`[data-phone-map-room="${dm}"]`));
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/b/${dm}`);
    await expect(name).toHaveText("Bia Ramos");
    await press(pencil);
    await composing();
    await field.fill(`Olho agora (${tag})`);
    await page.waitForTimeout(700);
    await send.tap();
    await expect(
      page.locator("[data-chat-message]").filter({ hasText: `(${tag})` }),
    ).toHaveCount(1);
    await expect(field).toBeVisible();
    await page.goBack();
    await resting();
    await press(place);
    await shot("13-dm");
    await page.goBack();
    await press(back);
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/b/${group}`);
  });

  await trial("where nobody writes there is no pencil", async () => {
    await open(`/b/${archived}`);
    await expect(page.locator("[data-archived-composer]")).toBeVisible();
    await expect(bar).toBeVisible();
    await expect(pencil).toHaveCount(0);
    await shot("14-archived");
    if (state) {
      await open(`/b/${channel}`);
      await expect(page.locator("[data-receive-only]")).toBeVisible();
      await expect(bar).toBeVisible();
      await expect(pencil).toHaveCount(0);
      await shot("15-receive-only");
    }
  });

  await trial("the pencil over the threads list starts a thread", async () => {
    await open(`/b/${room}?threads=1`);
    await expect(page.locator("[data-room-fab]:visible")).toHaveCount(0);
    await expect(pencil).toHaveAccessibleName("Nova thread");
    await press(pencil);
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").locator("textarea")).toBeVisible();
  });

  await context.close();
}

/** The narrowest phone, a phone on its side, and the largest text of the browser. */
async function sizes() {
  for (const [id, width, height, text] of [
    ["320", 320, 568, 16],
    ["landscape", 667, 375, 16],
    ["large-text", 390, 844, 24],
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
        (await title.boundingBox())!.width > 90,
        `${id}: no room for the name`,
      );
      await page.waitForTimeout(700);
      await page.locator("[data-phone-bar-write]:visible").tap();
      const open = page.locator("[data-room-composer] [data-composer]");
      await expect(open.locator("textarea").first()).toBeFocused();
      const box = (await open.boundingBox())!;
      assert(
        box.x >= 0 &&
          box.x + box.width <= width &&
          box.y + box.height <= height,
        `${id}: the composer is out of the screen`,
      );
      await page.screenshot({ path: `${output}/24-${id}-writing.png` });
      pictures.push(`24-${id}-writing.png`);
      await page.goBack();
      await page.waitForTimeout(700);
      await page.locator("[data-phone-bar-place]:visible").tap();
      await expect(page.locator("[data-phone-map-search]")).toBeVisible();
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${output}/25-${id}-map.png` });
      pictures.push(`25-${id}-map.png`);
      await mapFits(page, id, id === "430");
    } catch (error) {
      broken.push(
        `size ${id}: ${String(error).split("\n").slice(0, 8).join(" ")}`,
      );
    }
    await context.close();
  }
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
    await expect(page.locator("[data-phone-room-bar]")).toBeVisible();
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
        if (document.querySelector("[data-phone-room-bar]"))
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
    // Their home: the tabs on the screen's foot, from edge to edge, and Back does not know the sheet of the +.
    await page.goto(`${base}/`);
    const tabs = page.locator("[data-phone-tabs]");
    await expect(tabs).toBeVisible();
    await expect(page.locator("[data-home-new]")).toBeVisible();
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
  assert.equal(broken.length, 0, `\n${broken.join("\n")}`);
} finally {
  await writeFile(
    `${output}/results.json`,
    `${JSON.stringify({ pictures, broken }, null, 2)}\n`,
  );
  await browser.close();
}
console.log(`phone bottom bar: ${pictures.length} pictures`);
