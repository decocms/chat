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
//     bare short name is text, from its own human and from Bia who has no revisor; live (sent while the page is open,
//     before its refs are written) and with no refs at all
//  f  the same is purple inside the composer while typing, before the send (ChatField's mention tint): the full form
//     is purple, a bare `@revisor` is not, for Ana and for Bia
//  g  one avatar per kind (Gimenes): the same Claude agent shows the same tile (data-agent-kind="claude", the shared
//     AgentMark) in another person's @ list (by its full form), as a message's author and in the room's agent list; a
//     Codex agent shows "codex" in all three
//  i  a link to an agent ([@label](/a/<id>)) is a chip under its current full form, after a rename too
//  j  hovering an author's name opens their card (the avatar's), with no layout shift; Escape closes it
// The agent seat is written straight into the Worker's local D1 (TEST_WORKER_STATE): the app has no way to add one
// without a machine. Every case runs; the script fails at the end if any failed, and writes results.json and a
// screenshot per case.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect as baseExpect, type Page } from "@playwright/test";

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

/** One statement on the Worker's local D1 (the same files `wrangler dev --persist-to` uses). */
function d1(sql: string) {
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
  assert.equal(run.exitCode, 0, `d1: ${run.stderr.toString().slice(0, 400)}`);
}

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
    assert.deepEqual(frame?.mentions?.agents, [
      { agent_id: agent, start: 0, end: handle.length },
    ]);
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
    // Ana names her own agent by its full form, and by the bare short name (no agent).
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
      const own = purple(page, "own:");
      await expect(own, `${where}: own full form only`).toHaveCount(1);
      await expect(own).toHaveClass(/bg-brand-purple/);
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
      // The room's agent list ("Seus agents" at the sidebar's foot, opened).
      const summary = ana2.locator("[data-agent-summary]").first();
      if ((await summary.getAttribute("aria-expanded")) !== "true")
        await summary.click();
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

  // Resting the mouse on an author's name opens the same card as the avatar (Gimenes); Escape closes it.
  await run("j-hover-card-on-author-name", async () => {
    await open(ana, room);
    const name = ana.locator("[data-message-author]").last();
    const box = await name.boundingBox();
    await name.hover();
    const card = ana.locator("[data-hover-card-content]");
    await expect(card).toBeVisible();
    // No layout shift: the name did not move.
    expect(await name.boundingBox()).toEqual(box);
    await ana.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await ana.screenshot({ path: `${output}/j.png` });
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
