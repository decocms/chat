// Agent chips from ids (refs plan, item 10), in real Chromium against a real loopback Worker (DEV_EMAIL). CI runs it
// with the composer-paste suite (`bun scripts/application-ci.ts --suite composer-paste`, job browser-composer-paste),
// on pull requests and on main.
//
// Cases:
// An agent is mentioned only by its full form `<handle>-<agent>`, by everyone, its own human too (Gimenes): a bare
// `@claude` is no agent anywhere.
//  a  a person's @<handle>-claude to their own agent is a chip of that agent (from the message's refs)
//  b  after the agent is renamed, the same message's chip shows its new name (the refs name it by id)
//  c  a message without refs (as an old cached one has none) still draws its chip from the text's full form
//  d  another person sees Ana's agent in the @ list under its full form `<handle>-<agent>`, found by her handle and by
//     the agent's name; picking it sends `mentions` with the agent's id
//  e  the purple chip (bg-brand-purple) for an agent named by `<handle>-<agent>`, your own and another person's; a
//     bare short name is text from Bia, who has no revisor, and a link from its own human (stored as a link to its id); live (sent while the page is open,
//     before its refs are written) and with no refs at all
//  f  the same is purple inside the composer while typing, before the send (ChatField's mention tint): the full form
//     is purple, a bare `@revisor` is not, for Ana and for Bia
//  g  one avatar per kind (Gimenes): the same Claude agent shows the same tile (data-agent-kind="claude", the shared
//     agent Avatar) in another person's @ list (by its full form), as a message's author and in the room's agent list; a
//     Codex agent shows "codex" in all three
//  k  a pick from the @ list is a chip in the field, goes out as the link to its id, is a chip in the chat, and an edit of
//     that message shows the @name and keeps the chip
//  l  copy gives text/plain with the @name and text/markdown with the link; pasting that markdown brings the chip back
//  m  the Home's composer (an Inbox item open in its workspace) offers the room's agents in its @ list
//  n  an avatar or a mention: a click opens the card, a popover on a computer and a bottom drawer on a phone (Escape,
//     focus, a card over a card, the DM button and the browser's history)
//  q  on a phone the card is the drawer: as wide as it, on one surface with no edge where the card starts and ends
//     (the pixels on both sides), no jump when the profile comes, and its button on a small screen; a person, an agent
//     and a bot, light and dark
//  r  a bot's card that stays open asks the server for the room's bots once: three new messages in the room, which give
//     the page a new room each time, neither ask again nor make the card's "Criado por" line again
//  i  a link to an agent ([@label](/a/<id>)) is a chip under its current full form, after a rename too
//  j  hovering an author's name opens their card (the avatar's), with no layout shift; Escape closes it
//  p  a rename (PATCH room-agents) reaches another member's open tab with no reload: their @ list has the new name
// The agent seat is written straight into the Worker's local D1 (TEST_WORKER_STATE): the app has no way to add one
// without a machine. Every case runs; the script fails at the end if any failed, and writes results.json and a
// screenshot per case.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  chromium,
  expect as baseExpect,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const state = process.env.TEST_WORKER_STATE;
assert(state, "TEST_WORKER_STATE: the Worker's --persist-to directory");
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-refs-chips";
await mkdir(output, { recursive: true });

/** One statement on the Worker's local D1 (the same files `wrangler dev --persist-to` uses). The Worker writes that
 *  file too (its rooms write the Inbox's for_you rows in the background, src/forYou.ts): a busy file is tried again. */
function d1(sql: string) {
  for (let attempt = 1; ; attempt++) {
    const run = d1Once(sql);
    if (
      run.exitCode === 0 ||
      attempt >= 6 ||
      !/SQLITE_BUSY/.test(run.stderr.toString())
    )
      return void assert.equal(
        run.exitCode,
        0,
        `d1: ${run.stderr.toString().slice(0, 400)}`,
      );
    Bun.sleepSync(250 * attempt);
  }
}
function d1Once(sql: string) {
  return Bun.spawnSync(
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
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const results: Record<
  string,
  { ok: boolean; error?: string; detail?: unknown }
> = {};

async function person(email: string, look: BrowserContextOptions = {}) {
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width: 1440, height: 900 },
    ...look,
  });
  context.setDefaultTimeout(30_000);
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

async function open(page: Page, id: string) {
  await page.goto(`${base}/b/${id}`);
  await expect(page.locator("[data-composer] textarea").first()).toBeVisible();
  await page.waitForTimeout(500);
  if (await page.getByRole("dialog").count()) {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
}

/** Takes every message's refs out, as an old cached message has none: in HTTP JSON and in socket frames. */
function stripRefs(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripRefs);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "refs")
      .map(([key, inner]) => [key, stripRefs(inner)]),
  );
}

/** Pages with a route handler: their requests still in flight must not fail after the browser closes. */
const routed: Page[] = [];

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
  const email = "ana-chips@example.com";
  // Ana's @handle as her agents' full forms use it (no users.handle: the email's local part).
  const anaTag = "ana-chips";
  const ana = await person(email);
  const room = JSON.parse(
    await post(ana, "/api/books", { title: "Agent chips" }),
  ).id as string;
  assert(room, "no room");
  const agent = `a_chips${Date.now().toString(36)}`;
  d1(
    `INSERT INTO agents (id, email, client, kind, state, created_at, seen_at) VALUES ('${agent}', '${email}', 'claude-code', 'claude', 'live', ${Date.now()}, ${Date.now()})`,
  );
  d1(
    `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('ra_${agent}', '${email}', '${room}', '${agent}', 'claude', 'claude', 0)`,
  );
  const sent = JSON.parse(
    await post(ana, `/api/books/${room}/post`, {
      text: `@${anaTag}-claude olha o deploy`,
      client_id: `chips-${Date.now()}`,
    }),
  );
  assert(sent.ok, `post: ${JSON.stringify(sent)}`);
  const chip = (page: Page, name: string) =>
    page.locator(`[data-rich-agent-mention="${name}"]`).first();

  /** A fresh browser (no replica) whose every read comes without refs, as an old cached message has none. */
  async function withoutRefs(who: string) {
    const page = await person(who);
    routed.push(page);
    await page.route(`${base}/api/**`, async (route) => {
      const response = await route.fetch();
      const type = response.headers()["content-type"] ?? "";
      if (!type.includes("application/json"))
        return route.fulfill({ response });
      const body = stripRefs(await response.json());
      await route.fulfill({ response, json: body });
    });
    await page.routeWebSocket(/.*/, (ws) => {
      const server = ws.connectToServer();
      server.onMessage((message) => {
        if (typeof message !== "string") return ws.send(message);
        try {
          ws.send(JSON.stringify(stripRefs(JSON.parse(message))));
        } catch {
          ws.send(message);
        }
      });
      ws.onMessage((message) => server.send(message));
    });
    return page;
  }

  await run("a-chip-from-refs", async () => {
    await open(ana, room);
    await expect(chip(ana, `${anaTag}-claude`)).toBeVisible();
    await expect(chip(ana, `${anaTag}-claude`)).toHaveAttribute(
      "data-agent-owner",
      email,
    );
    await expect(chip(ana, `${anaTag}-claude`)).toHaveClass(/bg-brand-purple/);
    // Its full form, never the short name (Gimenes: "@gimenes-bugmachine", not "@bugmachine").
    await expect(chip(ana, `${anaTag}-claude`)).toHaveText(`@${anaTag}-claude`);
    await ana.screenshot({ path: `${output}/a.png` });
  });

  await run("b-chip-after-rename", async () => {
    d1(`UPDATE room_agents SET name = 'revisor' WHERE id = 'ra_${agent}'`);
    await open(ana, room);
    await expect(chip(ana, `${anaTag}-revisor`)).toBeVisible();
    await expect(chip(ana, `${anaTag}-revisor`)).toHaveText(
      `@${anaTag}-revisor`,
    );
    // The stored text is unchanged.
    await expect(ana.getByText("olha o deploy").first()).toBeVisible();
    await ana.screenshot({ path: `${output}/b.png` });
  });

  await run("c-old-message-without-refs", async () => {
    await post(ana, `/api/books/${room}/post`, {
      text: `@${anaTag}-revisor confere`,
      client_id: `chips-c-${Date.now()}`,
    });
    // A fresh browser (no replica) whose every read comes without refs.
    const page = await withoutRefs(email);
    await open(page, room);
    // Its text decides: `@ana-chips-revisor` is Ana's agent by its full form.
    const row = page
      .locator("[data-message-row]")
      .filter({ hasText: "confere" })
      .last();
    await expect(
      row.locator(`[data-rich-agent-mention="${anaTag}-revisor"]`),
    ).toHaveCount(1);
    await page.screenshot({ path: `${output}/c.png` });
  });

  await run("d-other-persons-agent-in-autocomplete", async () => {
    const other = "bia-chips@example.com";
    await post(ana, `/api/books/${room}/members`, { email: other });
    const bia = await person(other);
    await post(bia, `/api/books/${room}/invite`, { yes: true });
    const frames: string[] = [];
    await bia.routeWebSocket(/.*/, (ws) => {
      const server = ws.connectToServer();
      server.onMessage((message) => ws.send(message));
      ws.onMessage((message) => {
        if (typeof message === "string") frames.push(message);
        server.send(message);
      });
    });
    // A send may also go over HTTP when the socket is not open yet.
    bia.on("request", (request) => {
      const body = request.postData();
      if (body && body.includes("olha isso")) frames.push(body);
    });
    await open(bia, room);
    const field = bia.locator("[data-composer] textarea").first();
    const option = bia.locator(
      `[role="option"][data-mention-agent="${agent}"]`,
    );
    // By the agent's name, then by its human's handle (ownerHandle: no users.handle = the email's local part).
    await field.click();
    await field.pressSequentially("@revis");
    await expect(option).toBeVisible();
    // Someone else's agent wears its kind's tile too, not a muted glyph.
    await expect(
      option.locator('[data-avatar="agent"]').first(),
    ).toHaveAttribute("data-agent-kind", "claude");
    const handle = (await option.locator("b").first().textContent())!.trim();
    assert.match(handle, /^@[a-z0-9._-]+-revisor$/, `option: ${handle}`);
    assert(!handle.startsWith("@revisor-"), `old order: ${handle}`);
    await field.fill("");
    await field.pressSequentially(`@${handle.slice(1, 5)}`);
    await expect(option).toBeVisible();
    await option.click();
    await expect(field).toHaveValue(new RegExp(`^${handle} `));
    await field.pressSequentially("olha isso");
    await field.press("Enter");
    // The msg command, wherever the frame nests it (JSON-RPC batches of room.command, or an HTTP body): the object
    // whose text is the one sent.
    type Sent = { text?: string; mentions?: { agents?: unknown } };
    const find = (v: unknown): Sent | null => {
      if (!v || typeof v !== "object") return null;
      const text = (v as Sent).text;
      if (typeof text === "string" && text.includes("olha isso")) return v;
      for (const inner of Object.values(v)) {
        const hit = find(inner);
        if (hit) return hit;
      }
      return null;
    };
    const sentMsg = () => {
      for (const f of frames)
        try {
          const hit = find(JSON.parse(f));
          if (hit) return { params: hit };
        } catch {}
      return undefined;
    };
    await bia.screenshot({ path: `${output}/d.png` });
    await expect
      .poll(
        () =>
          !!sentMsg() ||
          `no msg; sent: ${frames.map((f) => f.slice(0, 400)).join(" | ")}`,
      )
      .toBe(true);
    const frame = sentMsg()?.params;
    // The pick went in as the link to the agent's id (mentions-as-links PR 2): no picks on the side.
    assert(
      new RegExp(
        `^\\[${handle}\\]\\(https?://[^)]+/a/${agent}\\) olha isso`,
      ).test(frame?.text ?? ""),
      `sent text: ${frame?.text}`,
    );
    assert.equal(frame?.mentions, undefined);
    return { handle };
  });

  await run("e-purple-chip-every-form", async () => {
    // Ana's page is open (live) when Bia posts; the message's refs are written after it is sent.
    const live = await person(email);
    await open(live, room);
    const bia = await person("bia-chips@example.com");
    const handle =
      (
        results["d-other-persons-agent-in-autocomplete"]?.detail as {
          handle?: string;
        }
      )?.handle?.slice(1, -"-revisor".length) ?? "ana-chips";
    const said = JSON.parse(
      await post(bia, `/api/books/${room}/post`, {
        text: `forms: @${handle}-revisor and bare @revisor ok`,
        client_id: `chips-e-${Date.now()}`,
      }),
    );
    assert(said.ok, `post: ${JSON.stringify(said)}`);
    // Ana names her own agent by its full form, and by the bare short name (hers: a link to it too).
    await post(ana, `/api/books/${room}/post`, {
      text: `own: @${anaTag}-revisor ok, bare @revisor no`,
      client_id: `chips-e2-${Date.now()}`,
    });
    const purple = (page: Page, needle: string) =>
      page
        .locator("[data-message-row]")
        .filter({ hasText: needle })
        .last()
        .locator(
          `[data-rich-agent-mention="${anaTag}-revisor"][data-agent-owner="${email}"]`,
        );
    const check = async (page: Page, where: string) => {
      const others = purple(page, "forms:");
      await expect(others, `${where}: another person's full form`).toHaveCount(
        1,
      );
      await expect(others).toHaveClass(/bg-brand-purple/);
      // Her own bare @revisor is her agent too (Gimenes, thread c9941b41: the author's own short tag links by id).
      const own = purple(page, "own:");
      await expect(
        own,
        `${where}: own full form and own short tag`,
      ).toHaveCount(2);
      for (const chip of await own.all())
        await expect(chip).toHaveClass(/bg-brand-purple/);
    };
    await check(live, "live");
    await live.screenshot({ path: `${output}/e-live.png` });
    const stripped = await withoutRefs(email);
    await open(stripped, room);
    await check(stripped, "no refs");
    await open(ana, room);
    await check(ana, "with refs");
    await stripped.screenshot({ path: `${output}/e-norefs.png` });
  });

  await run("f-purple-in-composer", async () => {
    const handle =
      (
        results["d-other-persons-agent-in-autocomplete"]?.detail as {
          handle?: string;
        }
      )?.handle?.slice(1, -"-revisor".length) ?? "ana-chips";
    // Bia has no revisor: her full form of Ana's is purple, her bare @revisor is not.
    const bia = await person("bia-chips@example.com");
    await open(bia, room);
    const biaField = bia.locator("[data-composer] textarea").first();
    await biaField.click();
    await biaField.pressSequentially(`@${handle}-revisor e @revisor x`);
    await bia.keyboard.press("Escape");
    const biaMarks = bia.locator("[data-field-mention]");
    const full = biaMarks.filter({
      hasText: new RegExp(`^@${handle.replace(/[.-]/g, "\\$&")}-revisor$`),
    });
    await expect(full, "composer tint: full form").toHaveCount(1);
    await expect(full).toHaveClass(/bg-brand-purple/);
    await expect(biaMarks.filter({ hasText: /^@revisor$/ })).toHaveCount(0);
    await biaField.fill("");
    await bia.screenshot({ path: `${output}/f-other.png` });
    // Ana's own agent by its full form: purple; her bare @revisor is not. (The @ list offers her agents that are
    // switched on here, and the server turns a seat with no machine off, so the pick of her own agent is covered by
    // scripts/composer.test.ts: it inserts `@<you>-<agent>`.)
    await open(ana, room);
    const field = ana.locator("[data-composer] textarea").first();
    await field.click();
    await field.pressSequentially(`@${anaTag}-revisor e @revisor x`);
    await ana.keyboard.press("Escape");
    const marks = ana.locator("[data-field-mention]");
    const own = marks.filter({ hasText: `@${anaTag}-revisor` });
    await expect(own).toHaveCount(1);
    await expect(own).toHaveClass(/bg-brand-purple/);
    await expect(marks.filter({ hasText: /^@revisor$/ })).toHaveCount(0);
    await ana.screenshot({ path: `${output}/f-own.png` });
    await field.fill("");
  });
  await run("g-one-avatar-per-kind", async () => {
    const codex = `a_codex${Date.now().toString(36)}`;
    d1(
      `INSERT INTO agents (id, email, client, kind, state, created_at, seen_at) VALUES ('${codex}', '${email}', 'codex', 'codex', 'live', ${Date.now()}, ${Date.now()})`,
    );
    d1(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('ra_${codex}', '${email}', '${room}', '${codex}', 'codex', 'codex', 1)`,
    );
    // Your own agent is in your @ list only while it is on here (callableAgents).
    d1(`UPDATE room_agents SET on_ = 1 WHERE id = 'ra_${agent}'`);
    // Each agent posts once, through the upload link an agent's MCP hands out (the one agent post a test can make
    // without a machine): the message's via is the agent's client.
    for (const [id, model] of [
      [agent, "claude-code"],
      [codex, "codex"],
    ] as const) {
      const token = `tok_${id}`;
      d1(
        `INSERT INTO upload_links (token, email, agent, book_id, filename, type, message, thread, model, expires_at) VALUES ('${token}', '${email}', '${id}', '${room}', 'nota-${model}.txt', 'text/plain', 'relatório ${model}', 'main', '${model}', ${Date.now() + 600_000})`,
      );
      const put = await ana.request.put(`${base}/api/upload/${token}`, {
        data: `oi de ${model}`,
        headers: { "content-type": "text/plain" },
      });
      assert(put.ok(), `upload ${model}: ${put.status()} ${await put.text()}`);
    }
    // A fresh page: the agents list is read on open, after the seats above switched on.
    const ana2 = await person(email);
    await open(ana2, room);
    // Bia's @ list: Ana's agents by their full form `<handle>-<agent>` (found by Ana's handle), the rule every agent
    // is listed by.
    const bia = await person("bia-chips@example.com");
    await open(bia, room);
    const kinds: Record<string, unknown> = {};
    for (const [id, kind, text, name] of [
      [agent, "claude", "relatório claude-code", "ana-chips-revis"],
      [codex, "codex", "relatório codex", "ana-chips-codex"],
    ] as const) {
      // The @ list.
      const field = bia.locator("[data-composer] textarea").first();
      await field.click();
      await field.fill("");
      await field.pressSequentially(`@${name}`);
      await bia.waitForTimeout(800);
      await bia.screenshot({ path: `${output}/g-${kind}-list.png` });
      const option = bia.locator(
        `[role="option"][data-mention-agent="${id}"] [data-avatar="agent"]`,
      );
      await expect(option.first()).toHaveAttribute("data-agent-kind", kind);
      const tile = await option
        .first()
        .locator("[data-agent-tile]")
        .getAttribute("class");
      await field.fill("");
      await bia.keyboard.press("Escape");
      // The message's author, on Ana's page.
      const message = ana2
        .locator("[data-chat-row]")
        .filter({ hasText: text })
        .last();
      const author = message.locator(
        '[data-message-avatar] [data-avatar="agent"]',
      );
      await expect(author.first()).toHaveAttribute("data-agent-kind", kind);
      // The room's agent list ("Seus agents" at the sidebar's foot, always in view).
      const listed = ana2.locator(`[data-agent="${id}"] [data-avatar="agent"]`);
      await expect(listed.first()).toHaveAttribute("data-agent-kind", kind);
      // The same tile classes everywhere (the one kind map).
      assert.equal(
        await author.first().locator("[data-agent-tile]").getAttribute("class"),
        tile,
      );
      kinds[kind] = tile;
    }
    await ana2.screenshot({ path: `${output}/g.png` });
    return kinds;
  });

  // Mentions as links (PR 1b): a link to an agent is a chip under its current full form; the stored label never shows,
  // and a rename shows at once.
  // PR 2 (write side): the pick is a chip in the field, sent as a link, a chip in the chat; editing it keeps the chip.
  await run("k-pick-chip-send-edit", async () => {
    const bia = await person("bia-chips@example.com");
    await open(bia, room);
    const field = bia.locator("[data-composer] textarea").first();
    await field.click();
    await field.pressSequentially("@revis");
    await bia.locator(`[role="option"][data-mention-agent="${agent}"]`).click();
    const chipInField = bia.locator('[data-field-chip="agent"]');
    await expect(chipInField).toHaveText(`@${anaTag}-revisor`);
    await field.pressSequentially("kcase ida");
    await field.press("Enter");
    const row = () =>
      bia.locator("[data-message-row]").filter({ hasText: "kcase" }).last();
    await expect(row().locator("[data-rich-agent-mention]")).toHaveText(
      `@${anaTag}-revisor`,
    );
    await expect(row()).not.toContainText("chat.decocms.com");
    // Edit it (ArrowUp in the empty composer edits your last message): it shows the @name, and stays a chip.
    // Its edit action (hover the row, then "Editar mensagem").
    await row().hover();
    await bia.locator("[data-edit-message]:visible").last().click();
    const editor = bia.locator("[data-message-editor] textarea");
    await expect(editor).toHaveValue(`@${anaTag}-revisor kcase ida`);
    await editor.press("End");
    await editor.pressSequentially(" e volta");
    await editor.press("Enter");
    await expect(row()).toContainText("kcase ida e volta");
    await expect(row().locator("[data-rich-agent-mention]")).toHaveText(
      `@${anaTag}-revisor`,
    );
    await bia.screenshot({ path: `${output}/k.png` });
  });

  // Copy gives text/plain with the @name and text/markdown with the link; a paste of that brings the chip back.
  await run("l-copy-paste-keeps-the-link", async () => {
    const bia = await person("bia-chips@example.com");
    await open(bia, room);
    const field = bia.locator("[data-composer] textarea").first();
    await field.click();
    await field.pressSequentially("@revis");
    await bia.locator(`[role="option"][data-mention-agent="${agent}"]`).click();
    await field.pressSequentially("lcase");
    const copied = await field.evaluate((node: HTMLTextAreaElement) => {
      node.focus();
      node.setSelectionRange(0, node.value.length);
      const data = new DataTransfer();
      node.dispatchEvent(
        new ClipboardEvent("copy", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
      return {
        plain: data.getData("text/plain"),
        markdown: data.getData("text/markdown"),
      };
    });
    assert.equal(copied.plain, `@${anaTag}-revisor lcase`);
    assert.match(
      copied.markdown,
      new RegExp(
        `^\\[@${anaTag}-revisor\\]\\(https?://[^)]+/a/${agent}\\) lcase$`,
      ),
    );
    await field.fill("");
    await expect(bia.locator('[data-field-chip="agent"]')).toHaveCount(0);
    await field.evaluate((node: HTMLTextAreaElement, markdown: string) => {
      node.focus();
      const data = new DataTransfer();
      data.setData("text/plain", "ignored");
      data.setData("text/markdown", markdown);
      node.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, copied.markdown);
    await expect(bia.locator('[data-field-chip="agent"]')).toHaveText(
      `@${anaTag}-revisor`,
    );
    await expect(field).toHaveValue(`@${anaTag}-revisor lcase`);
    await bia.screenshot({ path: `${output}/l.png` });
    await field.fill("");
  });

  // The room the Home's list opens (beside the list, `?inbox=1`) offers the room's agents in its @ list too.
  await run("m-home-composer-offers-agents", async () => {
    // A thread of the room (the Inbox lists threads, never a room's main), opened over the room's socket as the
    // composer does.
    const thread = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
    await ana.evaluate(
      async ({ room, list }) => {
        const ws = new WebSocket(
          `${location.origin.replace(/^http/, "ws")}/ws/${room}`,
        );
        await new Promise((ok, fail) => {
          ws.onopen = ok;
          ws.onerror = fail;
        });
        for (const [id, command] of list.entries()) {
          const { t, ...params } = command;
          const answer = new Promise<void>((ok, fail) => {
            const listen = (event: MessageEvent) => {
              const frame = JSON.parse(String(event.data)) as {
                id?: number;
                error?: { message: string };
              };
              if (frame.id !== id) return;
              ws.removeEventListener("message", listen);
              if (frame.error) fail(new Error(`${t}: ${frame.error.message}`));
              else ok();
            };
            ws.addEventListener("message", listen);
          });
          ws.send(JSON.stringify({ jsonrpc: "2.0", id, method: t, params }));
          await answer;
        }
        ws.close();
      },
      {
        room,
        list: [
          { t: "epic", title: "mcase", id: thread },
          {
            t: "msg",
            thread,
            text: "mcase olha a home",
            client_id: `chips-m-${Date.now()}`,
          },
        ] as { t: string; [key: string]: unknown }[],
      },
    );
    // An Inbox thread for Bia (the room writes these, src/forYou.ts; here, straight into D1).
    d1(
      `INSERT INTO for_you (book_id, thread, email, why, topic, creator, creator_agent, last_id, last_author, last_text, ts, done, status, tasks_done, tasks_total) VALUES ('${room}', '${thread}', 'bia-chips@example.com', '["mentioned"]', 'mcase', '${email}', 0, 1, '${email}', 'mcase olha a home', ${Date.now()}, 0, 'todo', 0, 0)`,
    );
    const bia = await person("bia-chips@example.com");
    // The Inbox's list is in the sidebar at `/?inbox` (Inbox v3; `/` shows the DM list).
    await bia.goto(`${base}/?inbox`);
    // The thread opens beside the list on a click (nothing opens by itself).
    const workspaceField = bia.locator(
      "[data-home-workspace] [data-composer] textarea",
    );
    const item = bia
      .locator("[data-thread-inbox-row]")
      .filter({ hasText: "mcase" })
      .first();
    await expect(workspaceField.or(item).first()).toBeVisible();
    await bia.screenshot({ path: `${output}/m-inbox.png` });
    if (!(await workspaceField.count())) await item.click();
    await expect(bia).toHaveURL(/inbox=1/);
    const field = bia
      .locator("[data-home-workspace] [data-composer] textarea")
      .first();
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("@revis");
    await expect(
      bia.locator(`[role="option"][data-mention-agent="${agent}"]`),
    ).toBeVisible();
    await bia.screenshot({ path: `${output}/m.png` });
    await bia.keyboard.press("Escape");
    await field.fill("");
  });

  // Gimenes (thread 01699c39): a hover opens nothing; a click on an avatar opens the card (a person's has "Send a
  // message"), and a click on an agent's chip opens the agent's own card, with no message button.
  await run("n-avatar-click-card", async () => {
    const bia = await person("bia-chips@example.com");
    // Bia speaks first, so Ana's line starts a run and shows her avatar.
    await post(bia, `/api/books/${room}/post`, {
      text: "n-antes",
      client_id: `chips-n0-${Date.now()}`,
    });
    const said = JSON.parse(
      await post(ana, `/api/books/${room}/post`, {
        text: `ncase oi [@x](${base}/a/${agent}), veja`,
        client_id: `chips-n-${Date.now()}`,
      }),
    ) as { ok: boolean };
    assert(said.ok, "post");
    await open(bia, room);
    const row = bia
      .locator("[data-message-row]")
      .filter({ hasText: "ncase" })
      .last();
    const avatar = row.locator(
      `[data-message-avatar] [data-card-trigger="${email}"]`,
    );
    await expect(avatar).toBeVisible();
    const card = bia.locator(`[data-card-content="${email}"]`);
    await avatar.hover();
    await bia.waitForTimeout(700);
    await expect(card).toHaveCount(0);
    const box = await avatar.boundingBox();
    await avatar.click();
    await expect(card).toBeVisible();
    await expect(card.locator(`[data-card-dm="${email}"]`)).toBeVisible();
    expect(await avatar.boundingBox()).toEqual(box);
    await expect(bia).not.toHaveURL(/\/b\/dm[0-9a-f]{20}/);
    await bia.waitForTimeout(500);
    await bia.screenshot({ path: `${output}/n-card.png` });
    await bia.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    const chip = row.locator("[data-rich-agent-mention]");
    // The card's trigger adds no space to the sentence.
    await expect(row).toContainText("-revisor, veja");
    await chip.hover();
    await bia.waitForTimeout(700);
    await expect(bia.locator("[data-card-content]")).toHaveCount(0);
    await chip.click();
    const agentCard = bia.locator("[data-card-content] [data-agent-card]");
    await expect(agentCard).toBeVisible();
    await expect(agentCard.locator("[data-agent-full]")).toContainText(
      "revisor",
    );
    await expect(bia.locator("[data-card-content] [data-card-dm]")).toHaveCount(
      0,
    );
    await bia.waitForTimeout(500);
    await bia.screenshot({ path: `${output}/n-agent-card.png` });
    // A click outside closes it.
    await bia.mouse.click(5, 5);
    await expect(agentCard).toHaveCount(0);

    await bia.setViewportSize({ width: 390, height: 844 });
    await avatar.click();
    await expect(card).toHaveAttribute("data-slot", "drawer-content");
    await expect(card).toHaveAttribute("data-side", "bottom");
    await expect(card.locator(`[data-card-dm="${email}"]`)).toBeVisible();
    await bia.waitForTimeout(500);
    await bia.screenshot({ path: `${output}/n-card-phone.png` });
    await bia.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await expect(avatar).toBeFocused();

    // The person's card opens over the agent's: Escape closes only the one on top.
    await chip.click();
    await expect(agentCard).toBeVisible();
    await bia.waitForTimeout(500);
    await bia.screenshot({ path: `${output}/n-agent-card-phone.png` });
    const owner = agentCard.locator(`[data-card-trigger="${email}"]`);
    await owner.click();
    await expect(card).toBeVisible();
    await bia.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await expect(agentCard).toBeVisible();
    await expect(owner).toBeFocused();
    // Their DM closes both.
    await owner.click();
    await card.locator(`[data-card-dm="${email}"]`).click();
    await expect(bia).toHaveURL(/\/b\/dm[0-9a-f]{20}/);
    await expect(bia.locator("[data-card-content]")).toHaveCount(0);
    // A move in the history (Back, Forward) leaves no drawer over the next page, and that page scrolls and clicks.
    await bia.goBack();
    await expect(avatar).toBeVisible();
    await avatar.click();
    await expect(card).toBeVisible();
    await bia.goForward();
    await expect(bia).toHaveURL(/\/b\/dm[0-9a-f]{20}/);
    await expect(bia.locator("[data-card-content]")).toHaveCount(0);
    await expect
      .poll(() => bia.evaluate(() => document.body.style.pointerEvents))
      .not.toBe("none");
  });

  await run("q-card-is-the-drawer", async () => {
    const other = "bia-chips@example.com";
    const bia = await person(other);
    await post(bia, `/api/books/${room}/post`, {
      text: "qcase pessoa",
      client_id: `chips-q0-${Date.now()}`,
    });
    const bot = JSON.parse(
      await post(ana, `/api/books/${room}/bots`, {
        name: "Deploy bot",
        url: "https://bot.example.com/deco",
      }),
    ) as { id: string; token: string };
    assert(bot.id && bot.token, "no bot");
    const line = await fetch(`${base}/bot/${bot.id}/rooms/${room}/post`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${bot.token}`,
      },
      body: JSON.stringify({ text: "qcase bot" }),
    });
    assert(line.ok, `bot post: ${line.status}`);
    await post(ana, `/api/books/${room}/post`, {
      text: `qcase agent [@x](${base}/a/${agent})`,
      client_id: `chips-q1-${Date.now()}`,
    });

    const seen: Record<string, unknown> = {};
    for (const colorScheme of ["light", "dark"] as const) {
      const page = await person(email, {
        colorScheme,
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      });
      // A profile waits here while `hold` is set: the drawer of the loading state is measured.
      let release = () => {};
      let gate = Promise.resolve();
      const hold = () => {
        gate = new Promise((done) => (release = done));
      };
      await page.route("**/auth/profile/**", async (route) => {
        await gate;
        await route.continue();
      });
      // Ana's own agent with all that a card can say: its plan usage, its context and its machine.
      const at = Date.now();
      const full = {
        machine_name: "studio-1",
        context: { tokens: 62_000, window: 200_000, at, limits: null },
        usage: {
          five_hour: { pct: 42, resets_at: Math.round(at / 1000) + 7_200 },
          seven_day: { pct: 17, resets_at: Math.round(at / 1000) + 259_200 },
          at,
          account: { email: "dev@example.com", plan: "Max 5x", org: "Acme" },
        },
      };
      await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
        const response = await route.fetch();
        const data = (await response.json()) as { mine?: object[] };
        await route.fulfill({
          response,
          json: {
            ...data,
            mine: data.mine?.map((row) => ({ ...row, ...full })),
          },
        });
      });
      const row = (text: string) =>
        page.locator("[data-message-row]").filter({ hasText: text }).last();
      const drawer = page.locator("[data-card-content]").last();
      const surface = drawer.locator("[data-drawer-surface]");
      const box = async (what: Locator) => {
        const got = await what.boundingBox();
        assert(got, "no box");
        return got;
      };
      const settle = () => page.waitForTimeout(600);
      /** The card is as wide as the drawer, and the rows of pixels around its two ends are the same. */
      const oneSurface = async (card: Locator) => {
        const outer = await box(surface),
          inner = await box(card);
        assert(
          Math.abs(inner.width - outer.width) <= 1 &&
            Math.abs(inner.x - outer.x) <= 1,
          `card ${inner.width} px in a drawer of ${outer.width} px`,
        );
        const png = (await page.screenshot()).toString("base64");
        const edges = [inner.y, inner.y + inner.height].filter(
          (y) => y > outer.y + 8 && y < outer.y + outer.height - 8,
        );
        assert(edges.length, "no edge of the card is in the drawer");
        const steps = await page.evaluate(
          async ([data, ys]) => {
            const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
            const image = await createImageBitmap(new Blob([bytes]));
            const canvas = new OffscreenCanvas(image.width, image.height);
            const context = canvas.getContext("2d")!;
            context.drawImage(image, 0, 0);
            const scale = image.width / innerWidth;
            return ys.map((y) => {
              const at = (offset: number) =>
                context.getImageData(
                  0,
                  Math.round((y + offset) * scale),
                  image.width,
                  1,
                ).data;
              // Every row of pixels from 6 px over the edge to 6 px under it, against the first.
              const first = at(-6);
              let worst = 0;
              for (let offset = -6; offset <= 6; offset += 1 / scale) {
                const line = at(offset);
                const gaps: number[] = [];
                for (let x = 0; x < line.length; x += 4)
                  gaps.push(
                    Math.max(
                      ...[0, 1, 2].map((i) =>
                        Math.abs(first[x + i]! - line[x + i]!),
                      ),
                    ),
                  );
                // A sparkle of the foil is a few pixels: an edge is on all of the line.
                gaps.sort((a, b) => a - b);
                worst = Math.max(worst, gaps[Math.floor(gaps.length * 0.8)]!);
              }
              return worst;
            });
          },
          [png, edges] as const,
        );
        assert(
          steps.every((step) => step <= 6),
          `an edge shows: ${steps.join(", ")}`,
        );
        return { width: inner.width, height: outer.height, steps };
      };
      const shot = (name: string) =>
        page.screenshot({ path: `${output}/q-${name}-${colorScheme}.png` });
      const shut = async () => {
        await page.keyboard.press("Escape");
        await expect(page.locator("[data-card-content]")).toHaveCount(0);
      };

      await open(page, room);
      hold();
      const trigger = row("qcase pessoa").locator(
        `[data-message-avatar] [data-card-trigger="${other}"]`,
      );
      await trigger.tap();
      await expect(drawer.locator("[data-card-skeleton]")).toBeVisible();
      await settle();
      const loading = await box(surface);
      await shot("person-loading");
      release();
      const profile = drawer.locator("[data-profile-card]");
      await expect(profile).toBeVisible();
      await settle();
      const loaded = await box(surface);
      assert(
        Math.abs(loaded.height - loading.height) <= 1,
        `the drawer jumped: ${loading.height} to ${loaded.height} px`,
      );
      await expect(drawer.locator("[data-card-dm]")).toBeInViewport({
        ratio: 1,
      });
      seen[`person ${colorScheme}`] = await oneSurface(profile);
      await shot("person");
      await shut();

      await row("qcase bot")
        .locator("[data-message-avatar] [data-card-trigger]")
        .tap();
      const agentCard = drawer.locator("[data-agent-card]");
      await expect(drawer.locator("[data-bot-created-at]")).toBeVisible();
      await settle();
      await expect(drawer.locator("[data-card-manage]")).toBeInViewport({
        ratio: 1,
      });
      seen[`bot ${colorScheme}`] = await oneSurface(agentCard);
      await shot("bot");
      await shut();

      hold();
      await row("qcase agent").locator("[data-rich-agent-mention]").tap();
      await expect(agentCard).toBeVisible();
      await settle();
      const before = await box(surface);
      release();
      await settle();
      await expect(drawer.locator("[data-agent-usage]")).toBeVisible();
      const after = await box(surface);
      assert(
        Math.abs(after.height - before.height) <= 1,
        `the agent's drawer jumped: ${before.height} to ${after.height} px`,
      );
      seen[`agent ${colorScheme}`] = await oneSurface(agentCard);
      await shot("agent");
      // Its person's card over it.
      await drawer.locator("[data-card-trigger]").tap();
      await expect(profile).toBeVisible();
      await settle();
      await oneSurface(profile);
      await shot("person-over-agent");
      await page.keyboard.press("Escape");
      await expect(profile).toHaveCount(0);
      await shut();

      for (const [width, height] of [
        [360, 667],
        [430, 932],
        [768, 900],
      ] as const) {
        await page.setViewportSize({ width, height });
        await trigger.tap();
        await expect(profile).toBeVisible();
        await settle();
        seen[`person ${colorScheme} ${width}`] = await oneSurface(profile);
        await expect(drawer.locator("[data-card-dm]")).toBeInViewport({
          ratio: 1,
        });
        await shot(`person-${width}`);
        await shut();
      }
      // A card taller than a small phone: it scrolls to its end.
      await page.setViewportSize({ width: 360, height: 480 });
      await row("qcase agent").locator("[data-rich-agent-mention]").tap();
      const end = drawer.locator("[data-card-trigger]");
      await end.scrollIntoViewIfNeeded();
      await expect(end).toBeInViewport({ ratio: 1 });
      await settle();
      await shot("agent-small");
      await shut();
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.context().close();
    }
    return seen;
  });

  await run("r-bot-card-asks-once", async () => {
    const bia = await person("bia-chips@example.com");
    const bot = JSON.parse(
      await post(ana, `/api/books/${room}/bots`, {
        name: "Once bot",
        url: "https://bot.example.com/once",
      }),
    ) as { id: string; token: string };
    const line = await fetch(`${base}/bot/${bot.id}/rooms/${room}/post`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${bot.token}`,
      },
      body: JSON.stringify({ text: "rcase bot" }),
    });
    assert(line.ok, `bot post: ${line.status}`);

    const page = await person(email);
    await open(page, room);
    const row = (text: string) =>
      page.locator("[data-message-row]").filter({ hasText: text }).last();
    await row("rcase bot")
      .locator("[data-message-avatar] [data-card-trigger]")
      .click();
    const made = page.locator("[data-card-content] [data-bot-created-at]");
    await expect(made).toBeVisible();
    const first = await made.elementHandle();
    const asked: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (pathname === `/api/books/${room}/bots`) asked.push(request.method());
    });
    for (const n of [1, 2, 3]) {
      await post(bia, `/api/books/${room}/post`, {
        text: `rcase update ${n}`,
        client_id: `chips-r${n}-${Date.now()}`,
      });
      await expect(row(`rcase update ${n}`)).toBeVisible();
      await page.waitForTimeout(500);
    }
    await expect(made).toBeVisible();
    assert.deepEqual(asked, [], "the open card asked for the bots again");
    assert(
      await first?.evaluate((node) => node.isConnected),
      "the card's line was made again",
    );
  });

  await run("i-link-chip-current-name", async () => {
    await post(ana, `/api/books/${room}/post`, {
      text: `linkcase [@old-label](${base}/a/${agent}) veja`,
      client_id: `chips-i-${Date.now()}`,
    });
    await open(ana, room);
    const row = ana
      .locator("[data-message-row]")
      .filter({ hasText: "linkcase" })
      .last();
    const linked = row.locator("[data-rich-agent-mention]");
    await expect(linked).toHaveText(`@${anaTag}-revisor`);
    await expect(row).not.toContainText("old-label");
    d1(`UPDATE room_agents SET name = 'auditor' WHERE id = 'ra_${agent}'`);
    await open(ana, room);
    await expect(
      ana
        .locator("[data-message-row]")
        .filter({ hasText: "linkcase" })
        .last()
        .locator("[data-rich-agent-mention]"),
    ).toHaveText(`@${anaTag}-auditor`);
    await ana.screenshot({ path: `${output}/i.png` });
  });

  // A click on an author's name opens the same card as the avatar (Gimenes); Escape closes it.
  await run("j-card-on-author-name", async () => {
    await open(ana, room);
    const name = ana.locator("[data-message-author]").last();
    const box = await name.boundingBox();
    await name.hover();
    const card = ana.locator("[data-card-content]");
    await ana.waitForTimeout(700);
    await expect(card).toHaveCount(0);
    await name.click();
    await expect(card).toBeVisible();
    // No layout shift: the name did not move.
    expect(await name.boundingBox()).toEqual(box);
    await ana.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await ana.screenshot({ path: `${output}/j.png` });
  });

  // Gimenes (thread c9941b41): a rename reaches every member's open tab at once (the poke goes to the whole room), so
  // Bia's @ list, with no reload, offers Ana's agent under its new name only.
  await run("p-rename-reaches-other-members-live", async () => {
    const bia = await person("bia-chips@example.com");
    await open(bia, room);
    const option = bia.locator(
      `[role="option"][data-mention-agent="${agent}"]`,
    );
    const field = bia.locator("[data-composer] textarea").first();
    const renamed = JSON.parse(
      await ana.evaluate(
        async (to) =>
          (
            await fetch(to, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ name: "redator" }),
            })
          ).text(),
        `/api/books/${room}/room-agents/${agent}`,
      ),
    );
    assert(renamed.ok, `rename: ${JSON.stringify(renamed)}`);
    await expect
      .poll(
        async () => {
          await field.fill("");
          await field.pressSequentially("@redat");
          return option.count();
        },
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);
    await expect(option.locator("b").first()).toHaveText(`@${anaTag}-redator`);
    await bia.screenshot({ path: `${output}/p.png` });
  });
} finally {
  await writeFile(
    `${output}/results.json`,
    JSON.stringify(results, null, 2) + "\n",
  );
  for (const page of routed)
    await page.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {});
  await browser.close();
}
console.log(JSON.stringify(results, null, 2));
const failed = Object.entries(results).filter(([, r]) => !r.ok);
assert.equal(
  failed.length,
  0,
  `Failed: ${failed.map(([name]) => name).join(", ")}`,
);
