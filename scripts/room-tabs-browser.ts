// The switch among a room's views (a phone's foot bar: Doc, Threads, Chat, Apps, Arquivos; a computer's threads bar),
// frame by frame, in real Chromium against the real local Worker. The new view comes in as one surface: no frame has
// its background without its rows. CI runs it (scripts/application-ci.ts). The times are of a CI machine with the CPU
// 4x slower: compare two runs, do not read them as what a person sees.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  chromium,
  expect as baseExpect,
  type CDPSession,
  type Page,
} from "@playwright/test";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-room-tabs";
/** How many times a phone does each switch, for the median. */
const TURNS = Number(process.env.TEST_TABS_TURNS ?? 1);
const CPU = 4,
  PEER = "bruno-tabs@example.test";
await mkdir(output, { recursive: true });

/** What one frame has, as the page's own code sees it. */
type Frame = {
  /** ms from the tap. */
  t: number;
  /** The threads surface is drawn, and how opaque it is. */
  shown: boolean;
  surface: number;
  /** The rows that show, in the surface or without it, and how opaque they are inside it (1: as the surface). */
  rows: number;
  inside: number;
  /** The + is this far over the screen's foot (px). A phone. */
  fab: number | null;
  /** The panes drawn in the sheet: the open one, and the one under it while it comes in. */
  panes: number;
  /** The transitions of `visibility` that hold a part of the surface back. */
  late: string[];
};
type Sample = {
  /** First and last change of the pixels of the content, from the tap (ms). */
  moves: number | null;
  ends: number | null;
  /** The frames the browser drew between the two, and the longest time between two frames (ms). */
  drawn: number;
  gap: number;
  /** Frames with the threads' background without its rows, or the rows without it. */
  bare: Frame[];
  /** The most panes drawn at once. */
  panes: number;
  /** Where the + was. */
  fab: number[];
  /** The parts that transition the visibility they take from their panel. */
  late: string[];
};
declare global {
  interface Window {
    __tabs: { tap: number; epoch: number; frames: Frame[]; ticks: number[] };
  }
}

let step = "start";
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const report: Record<string, unknown> = {
  status: "running",
  cpu: CPU,
  revision: process.env.TEST_APP_REVISION ?? null,
};
const samples: Record<string, Sample[]> = {},
  errors: string[] = [];

const json = (page: Page, path: string, body: unknown) =>
  page.evaluate(
    async ([to, data]) => {
      for (let attempt = 0; ; attempt++) {
        const response = await fetch(to as string, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(data),
        });
        if (response.status !== 429 || attempt > 8) return response.json();
        await new Promise((done) => setTimeout(done, 8_000));
      }
    },
    [path, body] as const,
  );

/** In the page, from its start: what each frame after a tap has. */
function watch() {
  try {
    localStorage.setItem("vb:preview-welcome", "0");
    localStorage.setItem("vb:welcome-done", "1");
  } catch {
    /* about:blank has no storage. */
  }
  window.__tabs = { tap: 0, epoch: 0, frames: [], ticks: [] };
  const opacity = (from: Element | null, to: Element | null) => {
    let value = 1;
    for (let node = from; node && node !== to; node = node.parentElement)
      value *= Number(getComputedStyle(node).opacity);
    return value;
  };
  addEventListener(
    "click",
    (event) => {
      const mine = {
        tap: event.timeStamp,
        epoch: performance.timeOrigin + event.timeStamp,
        frames: [] as Frame[],
        ticks: [] as number[],
      };
      window.__tabs = mine;
      const frame = (now: number) => {
        if (window.__tabs !== mine) return;
        const t = Math.round(now - mine.tap);
        mine.ticks.push(t);
        const surface = document.querySelector(
            "[data-room-sidebar], [data-room-threads-kept]",
          ),
          shown =
            !!surface?.checkVisibility({ visibilityProperty: true }) &&
            surface.getBoundingClientRect().width > 0;
        const rows = [
            ...(surface?.querySelectorAll("[data-inbox-row]") ?? []),
          ].filter((row) => row.checkVisibility({ visibilityProperty: true })),
          fab = surface?.querySelector("[data-room-fab]");
        mine.frames.push({
          t,
          shown,
          surface: shown ? opacity(surface, surface!.parentElement) : 0,
          rows: rows.length,
          inside: rows[0] ? opacity(rows[0], surface) : 0,
          fab:
            shown && fab
              ? Math.round(innerHeight - fab.getBoundingClientRect().bottom)
              : null,
          panes: [
            ...document.querySelectorAll(
              "[data-room-document-content] > div > div",
            ),
          ].filter((pane) => pane.firstElementChild?.checkVisibility()).length,
          late:
            mine.frames.length < 3
              ? document
                  .getAnimations()
                  .filter(
                    (one): one is CSSTransition =>
                      one instanceof CSSTransition &&
                      one.transitionProperty === "visibility" &&
                      !!surface?.contains(
                        (one.effect as KeyframeEffect).target,
                      ) &&
                      (one.effect as KeyframeEffect).target !== surface,
                  )
                  .slice(0, 4)
                  .map(
                    (one) =>
                      (one.effect as KeyframeEffect).target!.className || "?",
                  )
              : [],
        });
        if (t < 900) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    { capture: true },
  );
}

type Shot = { data: string; at: number };
/** Every frame the browser puts on the screen while `act` runs. */
async function film(page: Page, cdp: CDPSession, act: () => Promise<unknown>) {
  const shots: Shot[] = [];
  const seen = (event: {
    data: string;
    sessionId: number;
    metadata: { timestamp?: number };
  }) => {
    shots.push({
      data: event.data,
      at: (event.metadata.timestamp ?? 0) * 1_000,
    });
    void cdp
      .send("Page.screencastFrameAck", { sessionId: event.sessionId })
      .catch(() => {});
  };
  const size = page.viewportSize()!;
  cdp.on("Page.screencastFrame", seen);
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 80,
    maxWidth: size.width,
    maxHeight: size.height,
    everyNthFrame: 1,
  });
  await page.waitForTimeout(300);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  await act();
  await page.waitForTimeout(1_300);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await cdp.send("Page.stopScreencast");
  cdp.off("Page.screencastFrame", seen);
  return shots;
}

/** When the content's pixels first and last changed. Decoded in a page of its own. */
async function compare(
  reader: Page,
  shots: Shot[],
  tap: number,
  phone: boolean,
) {
  return reader.evaluate(
    async ({ shots, tap, phone }) => {
      const pixels = async (data: string) => {
        const image = new Image();
        image.src = `data:image/jpeg;base64,${data}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const draw = canvas.getContext("2d", { willReadFrequently: true })!;
        draw.drawImage(image, 0, 0);
        // The content, not the bars: they mark the tap.
        const top = phone ? 70 : 60,
          foot = phone ? 70 : 20;
        return draw.getImageData(0, top, image.width, image.height - top - foot)
          .data;
      };
      const differ = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
        let count = 0;
        for (let index = 0; index < a.length; index += 4)
          if (
            Math.abs(a[index]! - b[index]!) +
              Math.abs(a[index + 1]! - b[index + 1]!) +
              Math.abs(a[index + 2]! - b[index + 2]!) >
            36
          )
            count++;
        return count / (a.length / 4);
      };
      const all = [];
      for (const shot of shots)
        all.push({ at: shot.at - tap, data: await pixels(shot.data) });
      const before = all.filter((one) => one.at <= 0).at(-1) ?? all[0]!,
        after = all.filter((one) => one.at > 0),
        last = after.at(-1);
      if (!last) return { moves: null, ends: null, drawn: 0 };
      const first = after.find((one) => differ(one.data, before.data) > 0.002);
      let end = after.length - 1;
      while (end > 0 && differ(after[end - 1]!.data, last.data) <= 0.002) end--;
      return {
        moves: first ? Math.round(first.at) : null,
        ends: first ? Math.round(after[end]!.at) : null,
        drawn: first
          ? after.filter(
              (one) => one.at >= first.at && one.at <= after[end]!.at,
            ).length
          : 0,
      };
    },
    { shots, tap, phone },
  );
}

try {
  const seed = await browser.newContext();
  const page = await seed.newPage();
  await page.goto(`${base}/api/dev/as?email=ana-tabs@example.test`);
  await page.evaluate(() => fetch("/api/me").then((answer) => answer.json()));
  const other = await (await browser.newContext()).newPage();
  await other.goto(`${base}/api/dev/as?email=${encodeURIComponent(PEER)}`);
  const room = (await json(page, "/api/books", { title: "Sala das abas" }))
    .id as string;
  await json(page, `/api/books/${room}/members`, { email: PEER });
  await json(other, `/api/books/${room}/invite`, { yes: true });
  const command = async (body: unknown) => {
    const [answer] = await json(page, "/api/rpc", [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "room.command",
        params: { room, command: body },
      },
    ]);
    assert(!answer.error, `Refused: ${JSON.stringify(answer)}`);
  };
  const say = async (from: Page, thread: string, text: string) =>
    assert((await json(from, `/api/books/${room}/post`, { thread, text })).ok);
  await command({
    t: "doc",
    text: "# Lançamento\n\nO plano da semana, com as datas.\n\n- Preparar o texto\n- Revisar as telas\n- Publicar na sexta\n",
  });
  for (let index = 0; index < 16; index++)
    await say(
      index % 3 ? page : other,
      "main",
      `Mensagem ${index}: uma linha um pouco mais longa para quebrar no telefone.`,
    );
  const threads: string[] = [];
  for (let index = 0; index < 24; index++) {
    const id = crypto.randomUUID().slice(0, 8);
    await command({ t: "epic", id, title: `Thread número ${index + 1}` });
    await say(page, id, `Primeira linha da thread ${index + 1}`);
    threads.push(id);
  }
  const open = threads.at(-1)!;
  for (let index = 0; index < 14; index++)
    await say(
      index % 2 ? page : other,
      open,
      `Resposta ${index}: o texto da conversa que está na tela antes da troca.`,
    );
  const state = await seed.storageState();
  const reader = await (await browser.newContext()).newPage();

  for (const width of [390, 1440])
    for (const colorScheme of ["light", "dark"] as const)
      for (let turn = 0; turn < (colorScheme === "light" ? TURNS : 1); turn++) {
        const phone = width === 390,
          look = `${width}-${colorScheme}`;
        const context = await browser.newContext({
          storageState: state,
          locale: "pt-BR",
          colorScheme,
          viewport: { width, height: phone ? 844 : 900 },
          ...(phone
            ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true }
            : {}),
        });
        context.setDefaultTimeout(30_000);
        await context.addCookies([{ name: "vb_lang", value: "pt", url: base }]);
        await context.addInitScript(watch);
        const view = await context.newPage();
        view.on("pageerror", (error) =>
          errors.push(`${step}: ${error.stack || error.message}`),
        );
        const cdp = await context.newCDPSession(view);
        const measure = async (name: string, act: () => Promise<unknown>) => {
          step = `${look} ${name}`;
          await view.waitForTimeout(700);
          const shots = await film(view, cdp, act),
            got = await view.evaluate(() => window.__tabs),
            seen = await compare(reader, shots, got.epoch, phone);
          const during = got.ticks.filter(
              (t) => t <= Math.max(seen.ends ?? 0, 60),
            ),
            sample: Sample = {
              ...seen,
              gap: Math.max(
                0,
                ...during.slice(1).map((t, index) => t - during[index]!),
              ),
              panes: Math.max(0, ...got.frames.map((one) => one.panes)),
              // Not while it rises with its panel.
              fab: got.frames
                .filter((one) => one.shown && one.surface === 1)
                .flatMap((one) => one.fab ?? []),
              late: [...new Set(got.frames.flatMap((one) => one.late))],
              bare: got.frames.filter((one) =>
                // The background without its rows, or the rows without it.
                one.shown
                  ? one.surface > 0 && (!one.rows || one.inside < 0.99)
                  : one.rows > 0,
              ),
            };
          (samples[`${look} ${name}`] ??= []).push(sample);
          console.log(
            step,
            JSON.stringify({
              ...sample,
              bare: sample.bare.length,
              fab: undefined,
            }),
          );
          if (turn) return;
          const folder = `${output}/${look}/${name.replace(/[^\w]+/g, "-")}`;
          await mkdir(folder, { recursive: true });
          const from = shots.filter((one) => one.at <= got.epoch).length - 1;
          for (const shot of shots.slice(Math.max(0, from))) {
            const t = Math.round(shot.at - got.epoch);
            if (t < 700)
              await writeFile(
                `${folder}/${t < 0 ? "before" : String(t).padStart(4, "0")}.jpg`,
                Buffer.from(shot.data, "base64"),
              );
          }
          await writeFile(
            `${folder}/frames.json`,
            JSON.stringify(got.frames, null, 1),
          );
        };
        await view.goto(`${base}/b/${room}?t=${open}`);
        await expect(
          view.locator("[data-room-chat] [data-chat-row]").first(),
        ).toBeVisible();
        await view.waitForTimeout(1_500);
        if (phone) {
          const tab = (name: string) =>
              view.locator(`[data-phone-thread-item="${name}"]`).tap(),
            go = async (from: string, to: string, name: string) => {
              await measure(`${from} > ${to}${name}`, () => tab(to));
              await expect(
                view.locator(`[data-phone-thread-item="${to}"]`),
              ).toHaveAttribute("aria-current", "page");
            };
          await go("chat", "threads", ", first");
          await go("threads", "chat", "");
          await go("chat", "threads", "");
          await go("threads", "doc", "");
          await go("doc", "threads", "");
          await go("threads", "chat", "");
          await go("chat", "doc", "");
          await go("doc", "apps", ", first");
          await go("apps", "files", ", first");
          await go("files", "doc", "");
          await go("doc", "files", "");
          await go("files", "chat", "");
          // The room's main chat: its threads list is the room's page.
          await view.goto(`${base}/b/${room}`);
          const chat = view.locator('[data-phone-thread-item="chat"]');
          await expect(chat).toBeVisible();
          await view.waitForTimeout(1_500);
          if ((await chat.getAttribute("aria-current")) !== "page")
            await chat.tap();
          await go("chat", "threads", ", main");
          await go("threads", "chat", ", main");
          if (turn || colorScheme === "dark") {
            await context.close();
            continue;
          }
          // What the motion must not break: the list's place, Back, a second tap in the middle, the focus, Esc.
          step = `${look} the list's place`;
          await view.goto(`${base}/b/${room}?t=${open}`);
          const panel = view.locator("[data-room-threads-panel]"),
            list = panel.locator("[data-inbox-scroll]"),
            marked = (name: string) =>
              expect(
                view.locator(`[data-phone-thread-item="${name}"]`),
              ).toHaveAttribute("aria-current", "page");
          await expect(chat).toBeVisible();
          await view.waitForTimeout(1_000);
          await tab("threads");
          await expect(panel).toBeVisible();
          const place = await list.evaluate(
            (node) => (node.scrollTop = 120) && node.scrollTop,
          );
          assert(place > 0, "The list scrolls");
          await view.waitForTimeout(300);
          await tab("chat");
          await marked("chat");
          await view.waitForTimeout(400);
          await tab("threads");
          await view.waitForTimeout(400);
          assert.equal(await list.evaluate((node) => node.scrollTop), place);
          step = `${look} Back`;
          await view.evaluate(() => history.back());
          await marked("chat");
          await expect(panel).toHaveCount(0);
          await expect(view.locator("[data-room-threads-kept]")).toBeHidden();
          step = `${look} a second tap in the middle`;
          await view.evaluate(() => {
            const tap = (name: string) =>
              document
                .querySelector<HTMLElement>(
                  `[data-phone-thread-item="${name}"]`,
                )!
                .click();
            tap("threads");
            setTimeout(() => tap("doc"), 60);
            setTimeout(() => tap("threads"), 120);
            setTimeout(() => tap("files"), 180);
          });
          await marked("files");
          await view.waitForTimeout(900);
          await expect(panel).toHaveCount(0);
          await expect(view.locator("[data-room-document]")).toHaveCSS(
            "opacity",
            "1",
          );
          step = `${look} the focus`;
          await tab("chat");
          await marked("chat");
          await view.waitForTimeout(400);
          await view.locator('[data-phone-thread-item="doc"]').focus();
          await view.keyboard.press("Enter");
          await marked("doc");
          await view
            .locator("[data-room-document] button:visible")
            .first()
            .focus();
          await view.keyboard.press("Escape");
          await marked("chat");
          await expect(
            view.locator('[data-phone-thread-item="doc"]'),
          ).toBeFocused();
          step = `${look} reduced motion`;
          await view.emulateMedia({ reducedMotion: "reduce" });
          await tab("threads");
          await expect(panel).toBeVisible();
          await view.waitForTimeout(300);
          assert.deepEqual(
            await view.evaluate(() =>
              window.__tabs.frames.filter(
                (one) => one.shown && one.surface !== 1,
              ),
            ),
            [],
          );
        } else {
          const toggle = view.locator("[data-threads-toggle]");
          await measure("threads bar closes", () => toggle.click());
          await measure("threads bar opens", () => toggle.click());
          await measure("another thread", () =>
            view
              .locator(
                `[data-room-sidebar] [data-inbox-row="${threads.at(-3)}"]`,
              )
              .first()
              .click(),
          );
          const card = view.locator(
            '[data-side-panel-card] [data-room-pane-button="doc"]',
          );
          if (await card.isVisible())
            await measure("doc opens", () => card.click());
        }
        await context.close();
      }
  report.bare = Object.fromEntries(
    Object.entries(samples)
      .map(([name, list]) => [name, list.flatMap((one) => one.bare)] as const)
      .filter(([, bare]) => bare.length),
  );
  assert.deepEqual(errors, []);
  // A pane comes in over the pane that you leave, not over an empty sheet.
  const inSheet = (name: string) =>
    / (doc|apps|files) > (doc|apps|files)\b/.test(name);
  assert.deepEqual(
    Object.entries(samples)
      .filter(
        ([name, list]) => inSheet(name) && list.some((one) => one.panes !== 2),
      )
      .map(([name]) => name),
    [],
    "The pane that you leave stays under the new one",
  );
  // What a view covers does not show again when it goes (viewMotion.ts LEAVING_MS).
  assert.deepEqual(
    Object.entries(samples)
      .filter(
        ([name, list]) =>
          name.startsWith("390") &&
          // Between two panes the text is drawn again, less than a pixel away, when the one under it goes.
          !inSheet(name) &&
          list.some((one) => (one.ends ?? 0) - (one.moves ?? 0) > 400),
      )
      .map(([name]) => name),
    [],
    "A switch is over when its motion is",
  );
  report.fab = [
    ...new Set(
      Object.values(samples)
        .flat()
        .flatMap((one) => one.fab),
    ),
  ];
  assert.deepEqual(report.fab, [72], "The + keeps its place");
  assert.deepEqual(
    Object.keys(report.bare as object),
    [],
    "The threads and their background come and go together",
  );
  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.failure = `${step}: ${error instanceof Error ? error.message : String(error)}`;
  console.log(report.failure);
  process.exitCode = 1;
  for (const [index, context] of browser.contexts().entries())
    for (const page of context.pages())
      await page
        .screenshot({ path: `${output}/failure-${index}.png` })
        .catch(() => {});
} finally {
  const median = (values: (number | null)[]) => {
    const known = values
      .filter((value) => value !== null)
      .sort((a, b) => a - b);
    return known.length ? known[(known.length - 1) >> 1]! : null;
  };
  report.summary = Object.fromEntries(
    Object.entries(samples).map(([name, list]) => [
      name,
      {
        moves: median(list.map((one) => one.moves)),
        ends: median(list.map((one) => one.ends)),
        drawn: median(list.map((one) => one.drawn)),
        gap: median(list.map((one) => one.gap)),
        bare: median(list.map((one) => one.bare.length)),
        runs: list.length,
      },
    ]),
  );
  report.samples = samples;
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
