// Presence moves nothing (docs/agents_deliberate_decisions.md, feat/presence-reserved-line), in real Chromium against
// a real loopback Worker. CI runs it with the composer-paste suite. Four pages of one person (1440 and 390 px, light
// and dark), and one more scrolled up, watch a room while others read, an agent works and ends, and a reaction comes.
// After each step every message must be where it was, within 1px. TEST_PRESENCE_MEASURE=1 only writes the numbers
// (to measure a commit before the change).
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect as baseExpect, type Page } from "@playwright/test";
import type { Ack } from "../shared/room";
import { openRoomPane } from "./browser-fixtures";
import { connectTestAgent } from "./test-agent";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-presence-line";
const measureOnly = process.env.TEST_PRESENCE_MEASURE === "1";
await mkdir(output, { recursive: true });

const ANA = "ana-presence@example.test",
  BRUNO = "bruno-presence@example.test",
  CARLA = "carla-presence@example.test",
  DAVI = "davi-presence@example.test";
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

type View = { name: string; page: Page };
/** Each message's place in the window and its height, and the composer's place. */
type Places = Record<string, { top: number; height: number }>;
const places = (page: Page) =>
  page.evaluate(() => {
    const found: Record<string, { top: number; height: number }> = {};
    const read = (key: string, node: Element | null) => {
      if (!node) return;
      const box = node.getBoundingClientRect();
      found[key] = { top: box.top, height: box.height };
    };
    for (const node of document.querySelectorAll(
      "[data-chat-timeline] [data-chat-message]",
    ))
      read(node.getAttribute("data-chat-message")!, node);
    read("composer", document.querySelector("[data-composer]"));
    return found;
  });
const moved = (before: Places, after: Places) =>
  Math.max(
    0,
    ...Object.keys(before).map((key) =>
      after[key]
        ? Math.max(
            Math.abs(after[key].top - before[key].top),
            Math.abs(after[key].height - before[key].height),
          )
        : Infinity,
    ),
  );
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const report: { step: string; px: Record<string, number> }[] = [];
const problems: string[] = [];
let send: Record<string, unknown> = {};

const open = async (
  path: string,
  email: string,
  width: number,
  scheme: "light" | "dark" = "light",
) => {
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 844 : 900 },
    locale: "pt-BR",
    colorScheme: scheme,
    deviceScaleFactor: 2,
    ...(width < 500 ? { isMobile: true, hasTouch: true } : {}),
  });
  await context.addCookies([
    { name: "dev_as", value: encodeURIComponent(email), url: base },
    { name: "vb_lang", value: "pt", url: base },
  ]);
  const page = await context.newPage();
  await page.goto(`${base}${path}`);
  await expect(page.locator("[data-composer] textarea").first()).toBeVisible();
  return page;
};

try {
  for (const [email, name] of [
    [ANA, "Ana Souza"],
    [BRUNO, "Bruno Lima"],
    [CARLA, "Carla Dias"],
    [DAVI, "Davi Rocha"],
  ])
    await post("/api/me", { name }, email);
  const { id: room } = await post("/api/books", { title: "Projeto Aurora" });
  for (const email of [BRUNO, CARLA, DAVI]) {
    await post(`/api/books/${room}/members`, { email });
    await post(`/api/books/${room}/invite`, { yes: true }, email);
  }
  const say = (text: string, email = ANA) =>
    post(`/api/books/${room}/post`, { text, thread: "main" }, email);
  for (let i = 0; i < 30; i++)
    await say(
      i % 2
        ? `Combinado, olho o item ${(i + 1) / 2} depois do almoço.`
        : `Item ${i / 2 + 1} da lista fechado: texto revisado, imagens no lugar e link testado nas duas versões da página.`,
      i % 2 ? BRUNO : ANA,
    );
  // Other people's agents: Ana's own would open a thread for her request in main, and a thread card is new content.
  const agent = await connectTestAgent(base, BRUNO, "Claude Code");
  await agent.switchOn(room!);
  const second = await connectTestAgent(base, CARLA, "Codex");
  await second.switchOn(room!);
  const idOf = async (text: string) => {
    const read = (await agent("read_room", { room_id: room })) as {
      messages?: { id: number; text: string }[];
    };
    const id = read.messages?.findLast((m) => m.text.includes(text))?.id;
    assert(id, `no message "${text}"`);
    return id;
  };
  const ack = async (
    tool: typeof agent,
    message_id: number,
    status: string,
    note?: string,
  ) => {
    const result = await tool("ack", {
      room_id: room,
      message_id,
      status,
      ...(note ? { note } : {}),
    });
    assert(result.ok !== false, `ack: ${JSON.stringify(result)}`);
  };
  /** Opening the room reads it. */
  const reads = async (email: string) => {
    const page = await open(`/b/${room}`, email, 1440);
    await page.waitForTimeout(2_000);
    // Leaves the room before the window closes: a person with the room open reads what comes next too.
    await page.goto("about:blank");
    await page.waitForTimeout(1_000);
    await page.context().close();
  };

  const views: View[] = [];
  for (const width of [1440, 390])
    for (const scheme of ["light", "dark"] as const)
      views.push({
        name: `${scheme}-${width}`,
        page: await open(`/b/${room}`, ANA, width, scheme),
      });
  const scrolled: View = {
    name: "scrolled-1440",
    page: await open(`/b/${room}`, ANA, 1440),
  };
  const all = [...views, scrolled];
  for (const view of all)
    await view.page.screenshot({ path: `${output}/start-${view.name}.png` });
  for (const { page } of all) {
    await page.waitForTimeout(1_000);
    const close = page
      .locator("[data-agent-banners]")
      .getByRole("button", { name: "Fechar" });
    for (let left = await close.count(); left > 0; left--)
      await close.first().click();
    await page.mouse.move(0, 0);
  }
  /** Up in the history: a person who reads old messages. */
  const scrollUp = () =>
    scrolled.page.evaluate(() => {
      let box = document.querySelector("[data-chat-timeline]")?.parentElement;
      while (box && box.scrollHeight <= box.clientHeight + 1)
        box = box.parentElement;
      if (!box) throw Error("The room does not scroll");
      box.scrollTop -= 260;
    });

  let known = new Map<View, Places>();
  const settle = async () => {
    // The room sends receipts at most every ~2s.
    await Bun.sleep(2_800);
  };
  const start = async (text: string) => {
    for (const { page } of all)
      await expect(
        page.locator("[data-chat-message]", { hasText: text }).last(),
      ).toBeAttached();
    await scrollUp();
    await settle();
    known = new Map();
    for (const view of all) known.set(view, await places(view.page));
  };
  const step = async (
    name: string,
    run: () => Promise<unknown>,
    /** What must be on screen before the measure, in every page. */
    shows?: (page: Page) => Promise<unknown>,
    /** The composer's slot opens or shuts its row here: what lasts moves the conversation once. */
    slot = false,
  ) => {
    await run();
    if (shows && !measureOnly) for (const { page } of all) await shows(page);
    await settle();
    const px: Record<string, number> = {};
    for (const view of all) {
      const now = await places(view.page);
      px[view.name] = Math.round(moved(known.get(view)!, now) * 10) / 10;
      if (px[view.name] > (slot ? 61 : 1))
        problems.push(`${name} ${view.name}: ${px[view.name]}px`);
      known.set(view, now);
    }
    report.push({ step: name, px });
    console.log(name, JSON.stringify(px));
    for (const view of views)
      await view.page.screenshot({
        path: `${output}/${name}-${view.name}.png`,
      });
  };
  const row = (page: Page, text: string) =>
    page.locator("[data-chat-message]", { hasText: text }).last();
  const faces = (text: string, n: number) => (page: Page) =>
    expect(row(page, text).locator("[data-reader-read]:visible")).toHaveCount(
      n,
    );
  /** Text on the message's line. */
  const line = (text: string, says: string | RegExp) => (page: Page) =>
    expect(
      row(page, text).locator("[data-message-footer] > [data-ack-state]"),
    ).toContainText(says);

  // 1. The last message.
  const LAST = "Subi a home nova. Alguém confere no celular?";
  await say(LAST);
  await start(LAST);
  await step(
    "last-1-first-read",
    () => reads(BRUNO),
    async (page) => {
      await expect(
        row(page, LAST).locator("[data-reader-read]:visible").first(),
      ).toBeVisible();
    },
  );
  await step("last-2-more-reads", async () => {
    await reads(CARLA);
    await reads(DAVI);
  });
  const last = await idOf(LAST);
  await step(
    "last-3-agent-starts",
    () => ack(agent, last, "doing"),
    line(LAST, "está fazendo isso"),
  );
  await step(
    "last-4-two-agents",
    () => ack(second, last, "doing"),
    line(LAST, "2 agentes"),
  );
  await step("last-5-agents-end", async () => {
    await ack(agent, last, "done");
    await ack(second, last, "done");
  });
  await step("last-6-reaction", async () => {
    const page = views[0].page;
    await row(page, LAST).hover();
    await row(page, LAST).locator("[data-quick-react]:visible").first().click();
    await page.mouse.move(0, 0);
  });

  // 2. Two messages in a row: one line, at the end of the run.
  const ONE = "Troca o título da home por “Projeto Aurora”.",
    TWO = "E confere se o menu abre no celular.";
  await say("Conferi, ficou ótimo.", BRUNO);
  await say(ONE);
  // Two that read only the first.
  await reads(CARLA);
  await second("read_room", { room_id: room });
  await say(TWO);
  await start(TWO);
  const one = await idOf(ONE);
  await step(
    "run-1-agent-starts-the-first",
    () => ack(agent, one, "doing"),
    line(TWO, "está fazendo a 1ª mensagem"),
  );
  if (!measureOnly)
    for (const { page } of all) {
      await expect(row(page, ONE).locator("[data-reaction-row]")).toHaveCount(
        0,
      );
    }
  if (!measureOnly) {
    const page = views[0].page;
    await row(page, TWO)
      .locator("[data-message-footer] button[aria-expanded]")
      .first()
      .hover();
    await expect(page.locator("[data-readers-popover]").first()).toContainText(
      "leu só a 1ª",
    );
    await page.screenshot({ path: `${output}/run-list-light-1440.png` });
    await page.mouse.move(0, 0);
  }
  await step("run-2-read", () => second("read_room", { room_id: room }));
  await step("run-3-agent-ends", () => ack(agent, one, "done"));

  // 3. An agent that stopped at a question (web/features/chat/stopped.ts). The notice comes and goes on the last line.
  const acksOf = async (email: string) => {
    const response = await fetch(
      `${base}/api/books/${room}/messages?thread=main&limit=50`,
      {
        headers: {
          origin: base,
          cookie: `dev_as=${encodeURIComponent(email)}`,
        },
      },
    );
    assert(response.ok, `messages: ${response.status}`);
    return ((await response.json()) as { acks: Ack[] }).acks;
  };
  const notice = (kind: string, says: string) => async (page: Page) => {
    const on = page.locator("[data-agent-notice]:visible");
    await expect(on).toHaveCount(1);
    await expect(on).toHaveAttribute("data-agent-notice", kind);
    await expect(on).toContainText(says);
    // The end of the text says what happened: it is not cut, on a phone too. The letters go a pixel or two over their
    // 12 px lines, and a line that is cut is 12 px more.
    const over = await on
      .locator("span[title]")
      .evaluate((el) => [
        el.scrollWidth - el.clientWidth,
        el.scrollHeight - el.clientHeight,
      ]);
    assert(over[0] <= 1 && over[1] < 6, `${says}: cut by ${over} px`);
  };
  /** A phone shows one pane at a time: back to the chat. */
  const toChat = async (page: Page) => {
    const layout = page.locator("[data-room-layout]");
    if ((await layout.getAttribute("data-sheet")) !== "doc") return;
    await page.goBack();
    await expect(layout).not.toHaveAttribute("data-sheet", "doc");
    await page.waitForTimeout(500);
  };
  /** Your own agent: the composer's slot says it, and only the slot. */
  const stuck = '[data-composer-slot="stuck"]:visible';
  const mine =
    (full: string, short: string, detail: string) => async (page: Page) => {
      const phone = page.viewportSize()!.width < 500;
      await expect(page.locator(stuck)).toHaveCount(1);
      await expect(
        page.locator(`${stuck} [data-slot-title] span:visible`),
      ).toHaveText(phone ? short : full);
      await expect(page.locator(`${stuck} [data-slot-detail]`)).toContainText(
        detail,
      );
      await expect(page.locator("[data-agent-notice]")).toHaveCount(0);
    };
  const quiet = async (page: Page) => {
    await expect(page.locator("[data-agent-notice]")).toHaveCount(0);
    await expect(page.locator(stuck)).toHaveCount(0);
  };
  // Another person's agent: it is paused, and nothing says why, on the screen or in what the server sends.
  const WHY = "posso apagar o título antigo dos três idiomas?";
  await step(
    "notice-1-other-person",
    () => ack(agent, one, "blocked", WHY),
    async (page) => {
      await notice("paused", "claude de Bruno Lima está em pausa")(page);
      await expect(page.locator("[data-agent-notice] button")).toHaveCount(0);
      assert(!(await page.content()).includes(WHY), "the page has the reason");
    },
  );
  if (!measureOnly) {
    const noteOf = async (email: string) =>
      (await acksOf(email)).find((a) => a.msg_id === one && a.email === BRUNO)
        ?.note;
    assert.equal(await noteOf(BRUNO), WHY, "its person gets the reason");
    assert.equal((await noteOf(ANA)) ?? null, null, "Ana got the reason");
  }
  await step(
    "notice-2-other-person-ends",
    () => ack(agent, one, "done"),
    quiet,
  );

  // Ana's own agents: one that her computer's runner opens, and one opened by hand.
  // By hand first: switchOn turns on every session of hers that is off, the runner's too.
  const byHand = await connectTestAgent(base, ANA, "Codex");
  await byHand.switchOn(room!);
  const runner = await connectTestAgent(base, ANA, "deco-chat", {
    "x-deco-chat-cli": "1.10.218",
  });
  const machine = {
    id: `m_${"ab".repeat(16)}`,
    name: "servidor-loja",
    kind: "herdr",
    kinds: { claude: "2.1.4" },
  };
  const checkIn = async () =>
    (await runner("claude_rooms", { machine, agents: [] })) as {
      desired?: {
        agent_id: string;
        room_id: string;
        token: string;
        epoch: number;
      }[];
    };
  await checkIn();
  await post(`/api/books/${room}/room-agents`, {
    machine: machine.id,
    kind: "claude",
    name: "claude",
  });
  const launch = (await checkIn()).desired?.find((d) => d.room_id === room);
  assert(launch, "the runner got no agent to open");
  const own = await connectTestAgent(base, ANA, "Claude Code", {
    "x-deco-chat-agent": launch.token,
    "x-deco-chat-machine": machine.id,
    "x-deco-chat-cli": "1.10.218",
  });
  await own("read_room", { room_id: room });
  const REQUEST = "Publica a versão nova no site de teste?";
  await say("Tudo pronto do meu lado.", BRUNO);
  const topic = (await own("start_thread", {
    room_id: room,
    title: "Site de teste: versão nova",
    why: "Publicar a versão nova para o time conferir.",
    tasks: ["Publicar a versão nova"],
  })) as { id?: string; epic_id?: string; thread?: string };
  const topicId = topic.epic_id ?? topic.thread ?? topic.id;
  assert(topicId, `start_thread: ${JSON.stringify(topic)}`);
  await say(REQUEST);
  await start(REQUEST);
  const request = await idOf(REQUEST);
  // An agent that starts a thread opens its doc for its person: a phone then shows the doc.
  for (const { page } of [views[2], views[3]]) await toChat(page);
  await settle();
  known = new Map();
  for (const view of all) known.set(view, await places(view.page));
  const needs = mine(
    "Seu agent precisa de você na tela dele",
    "Precisa de você",
    "@claude · servidor-loja",
  );
  await step(
    "notice-3-needs-you",
    // As the runner sends it: no reason.
    () => ack(own, request, "blocked"),
    async (page) => {
      await needs(page);
      await expect(
        page.locator(`${stuck} [data-slot-action="again"]`),
      ).toHaveCount(1);
    },
    true,
  );
  /** "Seus agents" with its row, on each page; closed after. */
  const list = async (name: string, says: string) => {
    for (const { name: view, page } of views) {
      const phone = view.endsWith("390");
      if (phone) {
        // Equipe, then your own row: your agents are in its sheet.
        await openRoomPane(page, "people");
        await page
          .locator('[data-pane-people] [data-self-agents="chevron"]')
          .click();
      } else await page.locator("[data-agent-summary]:visible").first().click();
      await expect(
        page
          .locator("[data-agent]:visible", { hasText: "@claude" })
          .getByText(says)
          .first(),
      ).toBeVisible();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${output}/${name}-${view}.png` });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      if (phone) await toChat(page);
    }
  };
  if (!measureOnly) {
    await list("notice-list-needs", "precisa de você na tela dele");
    const theirs = await open(`/b/${room}`, BRUNO, 390);
    await notice("paused", "claude de Ana Souza está em pausa")(theirs);
    assert(
      !(await theirs.content()).includes(machine.name),
      "Bruno's page has the machine's name",
    );
    await theirs.screenshot({
      path: `${output}/notice-3-seen-by-bruno-light-390.png`,
    });
    await theirs.context().close();
    // One agent's move clears only its own notice.
    await ack(byHand, request, "blocked");
    await own("ack", {
      room_id: room,
      message_id: request,
      status: "doing",
      unblock: true,
    });
    const statuses = Object.fromEntries(
      (await acksOf(ANA))
        .filter((a) => a.msg_id === request)
        .map((a) => [a.name, a.status]),
    );
    assert.deepEqual(statuses, { claude: "doing", codex: "blocked" });
    await ack(byHand, request, "idle");
    await ack(own, request, "blocked");
    await settle();
    for (const view of all) known.set(view, await places(view.page));
  }
  // Its question gets to the room, in another thread: "Responder" goes there.
  const QUESTION = "❓ Seu Claude pergunta: qual versão eu publico?";
  await step(
    "notice-4-question-in-room",
    async () => {
      const posted = await own("post", {
        room_id: room,
        thread: topicId,
        text: QUESTION,
        choices: ["A de hoje", "A de ontem"],
      });
      assert(posted.ok, `post: ${JSON.stringify(posted)}`);
      await ack(own, request, "blocked", WHY);
    },
    async (page) => {
      await mine(
        "Seu agent fez uma pergunta pra você",
        "Seu agent pergunta",
        "@claude",
      )(page);
      await expect(
        page.locator(`${stuck} [data-slot-action="reply"]`),
      ).toHaveCount(1);
    },
    true,
  );
  if (!measureOnly) {
    await list("notice-list-asked", "fez uma pergunta pra você na sala");
    for (const { name, page } of [views[0], views[2]]) {
      await page.locator(`${stuck} [data-slot-action="reply"]`).click();
      const open = page.locator(
        '[data-composer-slot="ask"] [data-slot-action="open"]:visible',
      );
      await open.waitFor();
      // A row that just came takes no press for 400 ms.
      await page.waitForTimeout(450);
      await open.click();
      await expect(page.locator("[data-ask-card]:visible")).toContainText(
        "A de ontem",
      );
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${output}/notice-answer-${name}.png` });
    }
    // Answered: the notice goes from every page.
    const option = views[0].page.locator("[data-ask-option]:visible").first();
    await option.click();
    for (const { page } of [views[1], views[3], scrolled]) await quiet(page);
    for (const { page } of [views[0], views[2]]) {
      await page.goto(`${base}/b/${room}`);
      await expect(row(page, REQUEST)).toBeVisible();
    }
    await settle();
    for (const view of all) known.set(view, await places(view.page));
    // "Tentar de novo": off and on again, a new launch, and no notice left behind.
    await step(
      "notice-5-again",
      () => ack(own, request, "blocked"),
      needs,
      true,
    );
    await step(
      "notice-6-retry",
      () =>
        views[0].page.locator(`${stuck} [data-slot-action="again"]`).click(),
      quiet,
      true,
    );
    const again = (await checkIn()).desired?.find(
      (d) => d.agent_id === launch.agent_id,
    );
    assert(again && again.epoch > launch.epoch, "no new launch after a retry");
  }

  // 4. Your own message, from the first frame to the room's copy.
  const page = views[0].page;
  const MINE = "Fechado, publico às 15h.";
  await page.evaluate((text) => {
    const frames: number[] = [];
    (window as unknown as { __frames: number[] }).__frames = frames;
    const look = () => {
      const node = [
        ...document.querySelectorAll("[data-chat-timeline] article"),
      ].findLast((row) => row.textContent?.includes(text));
      if (node) frames.push((node as HTMLElement).offsetHeight); // without the arrival's scale
      requestAnimationFrame(look);
    };
    look();
  }, MINE);
  const field = page.locator("[data-composer] textarea").first();
  await field.fill(MINE);
  await field.press("Enter");
  await expect(row(page, MINE)).toBeVisible();
  await settle();
  const heights = await page.evaluate(
    () => (window as unknown as { __frames: number[] }).__frames,
  );
  const spread = Math.max(...heights) - Math.min(...heights);
  send = {
    frames: heights.length,
    spread,
    heights: heights.filter((height, i) => height !== heights[i - 1]),
  };
  if (!heights.length || spread > 1)
    problems.push(`send: the row's height changed by ${spread}px`);
  console.log("send", JSON.stringify(send));
} finally {
  await writeFile(
    `${output}/results.json`,
    JSON.stringify({ report, send, problems }, null, 2) + "\n",
  );
  await browser.close();
}
if (!measureOnly) assert.equal(problems.length, 0, problems.join("\n"));
console.log(`PASS presence line (${problems.length} moves)`);
