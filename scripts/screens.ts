// Screens of a change, taken on local development, for its pull request (Gui #4723: no UI change ships without them).
// Needs `bun run dev` with DEV_EMAIL set (docs/workflow.md, "Screens"). It makes a new test room with test data,
// takes the room and the home at 1440 and 390 px, and a hovered message. With --publish it pushes the files to the
// orphan branch `pr-screens` (no workflow runs there) and prints the Markdown to paste in the pull request.
//
//   bun scripts/screens.ts [--publish] [--hover] [--landing] [--react] [--popin] [--new-messages] [--link] [--dm] [--people] [--threads] [--resume] [--marks] [--settings] [--center] [--forward] [--audio] [--search] [--search-empty] [--threadmenu] [--thread-parity] [--kill-thread] [--webhooks] [--main-actions] [--thread-actions] [--favorite-menus] [--webhook-message] [--webhook-identity] [--bot-avatar] [--agent-picture] [--bot-existing] [--topbar] [--topbar-cls] [--phone-cls] [--back] [--pwa-nav] [--choices] [--pills] [--receipts] [--system-lines] [--footer] [--spacing] [--agentchip] [--enter] [--optimistic] [--rename] [--agents-wizard] [--agents-folder] [--agent-seats] [--agent-stages] [--agent-opening] [--agent-remove] [--agent-usage] [--composer-ask] [--ask-dismiss] [--permission-card] [--approval-run] [--auto-approve] [--dmunread] [--searchlink] [--searchrecent] [--msgref] [--threadlink] [--moved] [--callnotes] [--digits] [--top-bar-pills] [--new-thread-launcher] [--dm-search] [--sidebar-search] [--inbox-crumb-video] [--dock-video] [--for-you-empty] [--drafts] [--sent-via] [--favorites] [--pinned] [--folders] [--quiet-rooms] [--livepin] [--emoji] [--typing] [--longmd] [--inbox-invites] [--inbox-tabs] [--inbox-room] [--mention-badge] [--release-notes] [--phone-tabs] [--phone-thread-bar] [--phone-threads-panel] [--avatar-parity] [--inbox-waits] [--mention-search] [--mention-me] [--smart-inbox] [--inbox-brief] [--broadcast] [--broadcast-tracking] [--org-rooms] [--inbox-chat] [--archive] [--hidden-read] [--one-count] [--mention-read] [--list-settle] [--one-rows] [--stays] [--for-you-heads] [--home-search-inline] [--one-threads] [--thread-bold] [--thread-card-news] [--one-intents] [--one-read-point] [--cold-cache] [--name <folder>]
import { chromium, type Locator, type Page } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, cp, mkdtemp, rm, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { galleryPath, serveBuiltGallery } from "./browser-static-gallery";
import { dmId } from "../src/dm";
import { MIN_CLI } from "../src/minCli";
import { switchOn } from "./test-mcp";
import { fakeHooksFetch } from "../web/features/hooks/fake";

const base = process.env.SCREENS_ORIGIN ?? "http://127.0.0.1:8797";
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const branch = (await $`git rev-parse --abbrev-ref HEAD`.text()).trim();
const name = (value("name") ?? branch).replace(/[^\w.-]+/g, "-");
const out = join(".screens", name);
await mkdir(out, { recursive: true });

const me = await fetch(`${base}/api/me`);
if (!me.ok)
  throw new Error(
    `${base}/api/me answered ${me.status}: start \`bun run dev\` with DEV_EMAIL in .dev.vars`,
  );
const made = await fetch(`${base}/api/books`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ title: "Sala de teste" }),
});
if (!made.ok) throw new Error(`create room: ${made.status}`);
const { id: room } = (await made.json()) as { id: string };

const long = Array.from(
  { length: 12 },
  (_, i) => `Linha ${i + 1} de uma mensagem longa de teste.`,
).join("\n");
async function send(page: Page, text: string) {
  const editor = page.locator('[contenteditable="true"], textarea').first();
  await editor.click();
  await editor.fill(text);
  await page.keyboard.press("Enter");
  // Sent when it is a message in the list, not only text in the composer.
  await page
    .locator("[data-chat-message]", { hasText: text.split("\n").at(-1)! })
    .first()
    .waitFor();
}

/** Desktop: ⌥⌘B opens the panel with no pick (the bar has no ◫: the card, or ⋮ in a narrow room, picks an item). */
async function openPanel(page: Page) {
  await page.keyboard.press("ControlOrMeta+Alt+KeyB");
}
/** Desktop: the panel's ✕, when the panel is open. */
async function closePanel(page: Page) {
  const close = page.locator(
    "[data-side-panel-header] [data-side-panel-close]",
  );
  if (!(await close.count())) return;
  await close.click();
  // The top bar takes no hover until the pointer moves after ✕ (RoomScene's closePanel): move it.
  await page.mouse.move(600, 400, { steps: 2 });
}

/** A message action from its hover bar, or from its ⋯ menu when the bar does not keep it (Valls). */
async function act(message: Locator, attr: string) {
  const inBar = message.locator(`[data-message-toolbar] [${attr}]`).first();
  if (await inBar.count()) return inBar.click();
  await message.locator("[data-more-actions]").first().click();
  await message.page().locator(`[data-message-menu] [${attr}]`).first().click();
}
/** Phone, the foot bar's room: ⋮ has Link with this copy, and a pick says "Copiado" (Gimenes, 08810332 msg 4125). */
async function phoneMoreLink(
  page: Page,
  label: string,
  where: string,
  shot?: string,
) {
  assert.equal(
    await page.locator('[data-phone-thread-item="link"]').count(),
    0,
    `${where}: Link is in the foot bar`,
  );
  await page.locator("[data-room-bar] [data-phone-more]").click();
  const link = page.locator('[data-phone-more-item="link"]');
  await link.waitFor();
  assert.equal((await link.innerText()).trim(), label, `${where}: ⋮'s Link`);
  if (shot) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: shot });
  }
  await link.click();
  await page.getByText("Copiado").first().waitFor({ timeout: 3000 });
  await page.waitForTimeout(300);
}
/** Room commands over the room's own socket (JSON-RPC, shared/jsonRpc.ts), from the page: it has the session. */
async function commands(page: Page, room: string, list: object[]) {
  await page.evaluate(
    async ({ room, list }) => {
      const ws = new WebSocket(
        `${location.origin.replace(/^http/, "ws")}/ws/${room}`,
      );
      await new Promise((ok, fail) => {
        ws.onopen = ok;
        ws.onerror = fail;
      });
      for (const [id, command] of list.entries()) {
        const { t, ...params } = command as { t: string };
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
    { room, list },
  );
}
/** A room with test threads: `mine` are the test email's, `theirs` a colleague's (a member of the room); `done` are marked done. */
async function threadRoom(
  title: string,
  threads: {
    id: string;
    title: string;
    theirs?: boolean;
    done?: boolean;
    status?: string;
    pinned?: boolean;
  }[],
  page: Page,
  colleague: string,
) {
  const made = await fetch(`${base}/api/books`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({ title }),
  });
  if (!made.ok) throw new Error(`create room: ${made.status}`);
  const { id } = (await made.json()) as { id: string };
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO members (book_id, email) VALUES ('${id}', '${colleague}')`}`.quiet();
  await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  await commands(
    page,
    id,
    threads.flatMap((thread) => [
      { t: "epic", title: thread.title, id: thread.id },
      ...(thread.theirs
        ? [{ t: "epic.owner", id: thread.id, owner: colleague }]
        : []),
      ...(thread.status
        ? [{ t: "epic.status", id: thread.id, status: thread.status }]
        : []),
      ...(thread.pinned
        ? [{ t: "epic.pin", id: thread.id, pinned: true }]
        : []),
      ...(thread.done ? [{ t: "epic.done", id: thread.id, done: true }] : []),
    ]),
  );
  return id;
}

const browser = await chromium.launch();
const shots: string[] = [];
const videos: string[] = [];
try {
  const desk = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await send(desk, "Primeira mensagem curta de teste.");
  await send(desk, long);
  await send(desk, "Última mensagem curta de teste.");
  const target = desk
    .locator("[data-chat-message]", { hasText: "Linha 12 de uma" })
    .first();
  await desk.mouse.move(0, 0);
  await desk.waitForTimeout(400);
  await desk.screenshot({ path: join(out, "room-1440.png") });
  shots.push("room-1440.png");
  if (flag("chat-identity")) {
    // A historical system mention keeps its original text on the server.
    const post = async (path: string, data: object, email?: string) => {
      const response = await fetch(base + path, {
        method: "POST",
        headers: {
          origin: base,
          "content-type": "application/json",
          ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
        },
        body: JSON.stringify(data),
      });
      assert(response.ok, `${path} returned ${response.status}`);
      return response.json() as Promise<{ id: string }>;
    };
    const other = "bruno@example.test";
    const { id } = await post("/api/books", { title: "Identidade do sistema" });
    console.log(`Preview: ${base}/b/${id}`);
    const path = `/api/books/${id}`;
    await post(path + "/members", { email: other });
    await post(path + "/invite", { yes: true }, other);
    await post(
      path + "/post",
      { thread: "main", text: "Obrigado, @vibe!" },
      other,
    );
    await post(path + "/request", {}, "bia@example.test");
    const page = await browser.newPage({ locale: "pt-BR" });
    const owner = ((await me.clone().json()) as { email: string }).email;
    for (const viewer of [other, owner]) {
      await page.goto(`${base}/api/dev/as?email=${encodeURIComponent(viewer)}`);
      await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
      const skip = page.getByRole("button", { name: "Pular", exact: true });
      if (await skip.isVisible()) await skip.click();
      const row = page
        .locator("[data-chat-message]")
        .filter({ hasText: "pediu pra entrar" });
      await row.waitFor({ timeout: 7000 });
      assert.equal(
        (await row.locator("[data-message-author]").innerText()).trim(),
        "chat",
      );
      assert.equal(await row.locator(`[data-avatar="chat"]`).count(), 1);
      assert(
        await row
          .locator('[data-avatar="chat"] img:visible')
          .evaluate(
            (img) =>
              img instanceof HTMLImageElement &&
              img.naturalWidth > 0 &&
              img.getAttribute("src") === "/icon-192.png?v=deco",
          ),
      );
      assert.equal(
        await page
          .locator("[data-chat-message]")
          .filter({ hasText: "Obrigado, chat!" })
          .count(),
        1,
      );
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 850 });
        await page.waitForTimeout(600);
        const file = `identity-${viewer === other ? "member" : "chat"}-${width}.png`;
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
        const mention = page.locator('[data-rich-mention="ai"]').first();
        assert.equal((await mention.innerText()).trim(), "chat");
        await mention.click();
        const profile = page.locator("[data-chat-profile]");
        await profile.waitFor({ timeout: 5000 });
        await profile
          .locator('img[src="/icon-192.png?v=deco"]')
          .waitFor({ timeout: 5000 });
        await page.mouse.move(0, 0);
        await page.waitForTimeout(400);
        const opened = file.replace(".png", "-card.png");
        await page.screenshot({ path: join(out, opened) });
        shots.push(opened);
        await page.keyboard.press("Escape");
        await profile.waitFor({ state: "hidden", timeout: 5000 });
        for (const trigger of [
          "[data-message-author]",
          '[data-avatar="chat"]',
        ]) {
          await row.locator(trigger).click({ timeout: 5000 });
          await profile.waitFor({ timeout: 5000 });
          await page.keyboard.press("Escape");
          await profile.waitFor({ state: "hidden", timeout: 5000 });
        }
      }
    }
    await page.close();
  }
  if (flag("hover")) {
    await target.hover();
    await desk.waitForTimeout(400);
    await desk.screenshot({ path: join(out, "hover-1440.png") });
    shots.push("hover-1440.png");
  }
  if (flag("landing")) {
    // The welcome's end (web/features/welcome/WelcomeLanding.svelte): a new person picks Claude, makes a room, and lands
    // in it under one dialog, "Sua sala está pronta" (mock v3, Pamela, deco.chat thread 88c30e5a). Your agent is faked
    // online (a used grant and a seat that is on in the room, test data only), so the request is posted for real and the
    // dialog follows it. Each scheme: the dialog, then with the e-mail row open and an invite sent; then the dialog
    // closes and the room has no "Começando a sala" banner.
    const run = Date.now().toString(36);
    for (const scheme of ["light", "dark"] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.grantPermissions(["clipboard-read", "clipboard-write"], {
        origin: base,
      });
      await context.addCookies([
        { name: "vb_lang", value: "pt", url: base },
        {
          name: "dev_as",
          value: `landing-${scheme}-${run}@example.test`,
          url: base,
        },
      ]);
      const named = await context.request.post(`${base}/api/me`, {
        data: { name: "Ana Teste" },
        headers: { origin: base },
      });
      assert(named.ok(), `landing: /api/me ${named.status()}`);
      await context.route(/\/api\/agents$/, (route) =>
        route.request().method() === "GET"
          ? route.fulfill({
              json: {
                agents: [
                  {
                    id: "g_test",
                    client: "Claude Code",
                    connected_at: Date.now(),
                    used_at: Date.now(),
                  },
                ],
                last_used: Date.now(),
              },
            })
          : route.continue(),
      );
      await context.route(/\/api\/books\/[^/]+\/agents$/, async (route) => {
        const response = await route.fetch();
        const json = (await response.json()) as Record<string, unknown>;
        json.mine = [
          {
            id: "a_test",
            name: "Claude",
            kind: "claude",
            machine: "m_" + "a".repeat(32),
            machine_name: "Mac de teste",
            managed: true,
            online: true,
            on: true,
            listening: false,
          },
        ];
        await route.fulfill({ response, json });
      });
      const page = await context.newPage();
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      const chat = page.locator("[data-welcome]");
      await chat
        .locator('[data-welcome-title="welcome"]')
        .waitFor({ timeout: 20_000 });
      await chat
        .getByRole("button", { name: /Claude Code/ })
        .first()
        .click();
      const idea = chat.getByRole("textbox", { name: /sala/i }).last();
      await idea.waitFor({ timeout: 30_000 });
      await idea.fill("lançamento do Q1 com o time de marketing");
      await chat.getByRole("button", { name: "Criar", exact: true }).click();
      await page.waitForURL(/\/b\/[^/?#]+/, { timeout: 30_000 });
      const dialog = page.locator("[data-welcome-landing]");
      await dialog
        .locator('[data-welcome-landing-agent="called"]')
        .waitFor({ timeout: 20_000 });
      // The app comes in around the room (REVEAL_STEPS_MS), then the dialog is still.
      await page.waitForTimeout(3_000);
      const still = `landing-1440-${scheme}.png`;
      await page.screenshot({ path: join(out, still) });
      shots.push(still);
      await dialog.locator("[data-welcome-copy]").click();
      await dialog
        .locator('[data-welcome-copy="done"]')
        .waitFor({ timeout: 3_000 });
      assert.equal(
        await page.evaluate(() => navigator.clipboard.readText()),
        page.url().split("?")[0],
        "landing: the room's link is copied",
      );
      await dialog
        .locator('[data-welcome-copy="idle"]')
        .waitFor({ timeout: 4_000 });
      await dialog.locator("[data-welcome-mail]").click();
      const field = dialog.getByRole("textbox", { name: "E-mails" });
      await field.fill("bia@example.test, caio@example.test");
      await page.waitForTimeout(400);
      const typed = `landing-email-1440-${scheme}.png`;
      await page.screenshot({ path: join(out, typed) });
      shots.push(typed);
      await dialog.getByRole("button", { name: "Enviar", exact: true }).click();
      await dialog
        .getByText("2 convites enviados.")
        .waitFor({ timeout: 15_000 });
      const sent = `landing-email-sent-1440-${scheme}.png`;
      await page.screenshot({ path: join(out, sent) });
      shots.push(sent);
      await dialog.locator("[data-welcome-go]").click();
      await dialog.waitFor({ state: "hidden", timeout: 5_000 });
      await page.mouse.move(0, 0);
      await page.waitForTimeout(600);
      assert.equal(
        await page
          .locator("[data-agent-banners]")
          .getByText("Começando a sala")
          .count(),
        0,
        "landing: no Começando a sala after the dialog",
      );
      const closed = `landing-closed-1440-${scheme}.png`;
      await page.screenshot({ path: join(out, closed) });
      shots.push(closed);
      await context.close();
    }
  }
  if (flag("rename")) {
    // Rename wave 2 (Gimenes #6527): the commands that the app shows say deco-chat. An agent that is on, on a machine
    // that is offline, says the computer sleeps and comes back on its own, with no command (Pamela, thread 7320b629;
    // faked agents answer, test data only); a profile without a plan reading names `deco-chat statusline`.
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
      const response = await route.fetch();
      const data = (await response.json()) as Record<string, unknown>;
      await route.fulfill({
        response,
        json: {
          ...data,
          callable: undefined,
          agents: [],
          mine: [
            {
              id: "a_offline",
              name: "claude",
              kind: "claude",
              machine: "m_" + "b".repeat(32),
              machine_name: "bugmac",
              managed: true,
              online: false,
              on: true,
              listening: false,
              switched_at: Date.now() - 3 * 3600_000,
            },
          ],
          machines: [
            {
              id: "m_" + "b".repeat(32),
              name: "bugmac",
              kind: "herdr-app",
              online: false,
              seen_at: Date.now() - 3 * 3600_000,
              on: true,
              kinds: { claude: "2.1.332" },
            },
          ],
        },
      });
    });
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await page.locator("[data-agent-summary]").first().click();
    // The computer sleeps and comes back on its own: a grey line, no command (Pamela, thread 7320b629).
    const status = page.locator('[data-agent="a_offline"] [data-agent-status]');
    await status.waitFor();
    if (!/computador dormindo|computer asleep/.test(await status.innerText()))
      throw new Error(
        `rename: the offline machine says "${await status.innerText()}", not that the computer sleeps`,
      );
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, "rename-offline-1440.png") });
    shots.push("rename-offline-1440.png");
    const me = (
      (await (await page.request.get(`${base}/api/me`)).json()) as {
        email: string;
      }
    ).email;
    await page.goto(`${base}/u/${encodeURIComponent(me)}`, {
      waitUntil: "networkidle",
    });
    await page.getByText("deco-chat statusline").waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: join(out, "rename-profile-1440.png"),
      fullPage: true,
    });
    shots.push("rename-profile-1440.png");
    // Rename wave 4: the setup alternatives (claude mcp add … deco-chat), the freestyle.sh token command, the
    // `deco-chat login --paste` page without a code and the page of a mention e-mail link.
    await page.goto(`${base}/settings#agents`, { waitUntil: "networkidle" });
    const mcpAdd = page.getByText("claude mcp add --transport http deco-chat");
    await page
      .getByText(/Claude\.ai (or another client|ou outro cliente)/)
      .click();
    await mcpAdd.waitFor();
    await mcpAdd.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, "rename-mcp-add-1440.png") });
    shots.push("rename-mcp-add-1440.png");
    await page.route("**/api/books/*/sandboxes", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({
            json: {
              connected: false,
              claude: false,
              sandboxes: [],
            },
          })
        : route.fallback(),
    );
    await page.goto(`${base}/settings?room=${room}#cloud`, {
      waitUntil: "networkidle",
    });
    const token = page.getByText(
      "npx freestyle@latest tokens create deco-chat",
    );
    await token.waitFor();
    await token.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, "rename-freestyle-1440.png") });
    shots.push("rename-freestyle-1440.png");
    await page.goto(`${base}/oauth/code`);
    await page.getByText("deco-chat login --paste").waitFor();
    await page.screenshot({ path: join(out, "rename-login-paste-1440.png") });
    shots.push("rename-login-paste-1440.png");
    const secret = /^SESSION_SECRET=(.*)$/m
      .exec(await Bun.file(".dev.vars").text())?.[1]
      ?.trim();
    if (!secret)
      throw new Error("rename: SESSION_SECRET is missing in .dev.vars");
    // src/mentionmail reaches the Worker runtime (src/person.ts): stub it, as the worker tests do.
    const { mock } = await import("bun:test");
    mock.module("cloudflare:workers", () => ({ DurableObject: class {} }));
    const { unsubscribeUrl } = await import("../src/mentionmail");
    await page.goto(await unsubscribeUrl(secret, base, me));
    await page
      .getByText(/menções no deco\.chat|mentions on deco\.chat/)
      .waitFor();
    await page.screenshot({ path: join(out, "rename-mail-off-1440.png") });
    shots.push("rename-mail-off-1440.png");
    // Back on, so the test email gets mention e-mails again.
    await page.locator('a[href^="/mail/on"]').click();
    await page.waitForLoadState("networkidle");
    await page.close();
  }
  if (flag("agents")) {
    // The "Seus agents nesta sala" list with a session opened by hand: it shows under its computer, like an agent
    // (Gimenes #6444, #6453). The room's agents answer is faked here (test data only).
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
      const response = await route.fetch();
      const data = (await response.json()) as Record<string, unknown>;
      const me = (
        (await (await page.request.get(`${base}/api/me`)).json()) as {
          email: string;
        }
      ).email;
      const now = Date.now();
      const machine = "m_" + "a".repeat(32);
      const agent = (id: string, name: string, of: string | null) => ({
        email: me,
        who: "claude-opus-5-5",
        repo: null,
        seen_at: now,
        listening: true,
        all_rooms: false,
        context: null,
        id,
        client: "claude-code",
        machine,
        agent: of,
        delivery: true,
        room: null,
        role: null,
        name,
      });
      await route.fulfill({
        response,
        json: {
          ...data,
          // The rows are rebuilt from the lists below (shared/callable.ts), not the server's.
          callable: undefined,
          agents: [
            agent("s_" + "1".repeat(32), "claude", "a_main"),
            agent("s_" + "2".repeat(32), "claude-3", "a_hand3"),
            {
              ...agent("s_" + "4".repeat(32), "claude-4", "a_hand4"),
              delivery: false,
            },
          ],
          machines: [
            {
              id: machine,
              name: "bugmac",
              kind: "herdr-app",
              online: true,
              seen_at: now,
              on: true,
              kinds: { claude: "2.1.332" },
            },
          ],
          // Every agent of yours here, each with rename and remove: the runner's (managed) and the ones a session
          // opened by hand. A hand session switched off here: the list shows it grey, the @ list does not offer it.
          mine: [
            {
              id: "a_main",
              name: "claude",
              kind: "claude",
              machine,
              machine_name: "bugmac",
              managed: true,
              online: true,
              on: true,
              listening: true,
              process: "s_" + "1".repeat(32),
            },
            {
              id: "a_hand3",
              name: "claude-3",
              kind: "claude",
              machine,
              machine_name: "bugmac",
              managed: false,
              online: true,
              on: true,
              listening: true,
              process: "s_" + "2".repeat(32),
            },
            {
              id: "a_hand4",
              name: "claude-4",
              kind: "claude",
              machine,
              machine_name: "bugmac",
              managed: false,
              online: true,
              on: false,
              listening: false,
            },
          ],
        },
      });
    });
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await page.locator("[data-agent-summary]").first().click();
    await page.locator('[data-agent="a_hand3"]').first().waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, "agents-1440.png") });
    shots.push("agents-1440.png");
    // Rename and remove show on hover, no ⋮ (Gimenes #6487).
    await page.locator('[data-agent="a_hand3"]').first().hover();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, "agents-hover-1440.png") });
    shots.push("agents-hover-1440.png");
    await page.close();
    // The @ list has every agent you call here (Gimenes #6546): the agent claude with no process listening, next to the
    // claude-3 opened by hand. The claude-4 opened by hand is switched off, so it is not offered.
    const solo = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await solo.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
      const response = await route.fetch();
      const data = (await response.json()) as Record<string, unknown>;
      const me = (
        (await (await solo.request.get(`${base}/api/me`)).json()) as {
          email: string;
        }
      ).email;
      const machine = "m_" + "a".repeat(32);
      await route.fulfill({
        response,
        json: {
          ...data,
          callable: undefined,
          agents: [
            {
              email: me,
              who: "claude-opus-5-5",
              repo: null,
              seen_at: Date.now(),
              listening: true,
              all_rooms: false,
              context: null,
              id: "s_" + "2".repeat(32),
              client: "claude-code",
              machine,
              agent: "a_hand3",
              delivery: true,
              room: null,
              role: null,
              name: "claude-3",
            },
            {
              email: me,
              who: "claude-opus-5-5",
              repo: null,
              seen_at: Date.now(),
              listening: true,
              all_rooms: false,
              context: null,
              id: "s_" + "4".repeat(32),
              client: "claude-code",
              machine,
              agent: "a_hand4",
              delivery: false,
              room: null,
              role: null,
              name: "claude-4",
            },
          ],
          mine: [
            {
              id: "a_main",
              name: "claude",
              kind: "claude",
              machine,
              machine_name: "bugmac",
              managed: true,
              online: true,
              on: true,
              listening: false,
            },
            {
              id: "a_hand3",
              name: "claude-3",
              kind: "claude",
              machine,
              machine_name: "bugmac",
              managed: false,
              online: true,
              on: true,
              listening: true,
              process: "s_" + "2".repeat(32),
            },
            {
              id: "a_hand4",
              name: "claude-4",
              kind: "claude",
              machine,
              machine_name: "bugmac",
              managed: false,
              online: true,
              on: false,
              listening: false,
            },
          ],
        },
      });
    });
    await solo.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await solo.locator("[contenteditable], textarea").last().click();
    await solo.keyboard.type("@cla");
    const list = solo.locator('[role="listbox"]:visible');
    await list.waitFor();
    const names = await list.innerText();
    if (!/claude-3/.test(names) || !/(^|\s)@?claude(\s|$)/m.test(names))
      throw new Error(`agents: the @ list misses an agent (${names})`);
    // claude-4 is switched off here: the @ list offers only the names the agents list shows on (Gimenes #6809).
    if (/claude-4/.test(names))
      throw new Error(
        `agents: the @ list offers an agent that is off (${names})`,
      );
    await solo.waitForTimeout(300);
    await solo.screenshot({ path: join(out, "agents-mention-1440.png") });
    shots.push("agents-mention-1440.png");
    await solo.close();
  }
  if (flag("agents-wizard")) {
    // "Seus agents" opens in place (an accordion), and "Adicionar agent" is a dialog in two steps (a bottom drawer on
    // a phone): the computers with their agents (an offline one and one with no agent are disabled, at the end), the
    // name, the other ways to connect, the new agent growing into the list, and its error after a minute without
    // listening. The room's agents and the add answer are faked here (test data only).
    const me = (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email;
    for (const [width, height, tag, scheme] of [
      [1440, 900, "1440", "light"],
      [1440, 900, "1440-dark", "dark"],
      // No 390: these steps drive the sidebar's foot; a phone opens the same rows from your row in Equipe (--team).
    ] as const) {
      const phone = width < 900;
      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: scheme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      await page.clock.install();
      const now = Date.now();
      const id = (c: string) => "m_" + c.repeat(32);
      const machine = (
        c: string,
        name: string,
        online: boolean,
        kinds: Record<string, string>,
      ) => ({
        id: id(c),
        name,
        kind: "herdr-app",
        online,
        seen_at: online ? now : now - 2 * 86400_000,
        on: true,
        kinds,
      });
      const own = (
        aid: string,
        name: string,
        kind: string,
        c: string,
        machineName: string,
        listening: boolean,
        managed = true,
      ) => ({
        id: aid,
        name,
        kind,
        machine: id(c),
        machine_name: machineName,
        managed,
        online: true,
        on: true,
        listening,
      });
      const proc = (sid: string, name: string, of: string | null) => ({
        email: me,
        who: "claude-opus-5-5",
        repo: null,
        seen_at: now,
        listening: true,
        all_rooms: false,
        context: null,
        id: sid,
        client: "claude-code",
        machine: id("b"),
        agent: of,
        delivery: true,
        room: null,
        role: null,
        name,
      });
      let added: ReturnType<typeof own> | null = null;
      await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
        const response = await route.fetch();
        const data = (await response.json()) as Record<string, unknown>;
        await route.fulfill({
          response,
          json: {
            ...data,
            claude_on: true,
            callable: undefined,
            agents: [
              proc("s_" + "1".repeat(32), "claude", "a_claude"),
              proc("s_" + "3".repeat(32), "claude-2", "a_hand"),
            ],
            machines: [
              machine("d", "dev-box", false, { codex: "0.68.2" }),
              machine("a", "MacBook de Ana", true, {
                claude: "2.1.4",
                codex: "0.71.0",
              }),
              machine("c", "Mac Studio", true, {}),
              machine("b", "Mac mini", true, { claude: "2.0.9" }),
            ],
            mine: [
              {
                ...own(
                  "a_claude",
                  "claude",
                  "claude",
                  "a",
                  "MacBook de Ana",
                  true,
                ),
                process: "s_" + "1".repeat(32),
              },
              own("a_codex", "codex", "codex", "a", "MacBook de Ana", false),
              // Off here: the wizard offers to turn it on in one click, before any new agent (Gui #5221).
              {
                ...own("a_off", "codex-2", "codex", "b", "Mac mini", false),
                on: false,
              },
              {
                ...own(
                  "a_hand",
                  "claude-2",
                  "claude",
                  "b",
                  "Mac mini",
                  true,
                  false,
                ),
                process: "s_" + "3".repeat(32),
              },
              ...(added ? [added] : []),
            ],
          },
        });
      });
      await page.route(/\/api\/books\/[^/]+\/room-agents$/, async (route) => {
        const body = route.request().postDataJSON() as {
          name: string;
          kind: string;
          machine: string;
        };
        added = own("a_new", body.name, body.kind, "b", "Mac mini", false);
        await route.fulfill({
          json: { ok: true, id: "a_new", name: body.name },
        });
      });
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      if (phone) {
        // Phones: your agents are under your name in Equipe (no Agents pane).
        await page.locator('[data-room-pane-button="people"]:visible').click();
      }
      const foot = page.locator("[data-agent-footer]");
      const shot = async (step: string) => {
        await page.waitForTimeout(450);
        await page.screenshot({ path: join(out, `agents-${step}-${tag}.png`) });
        shots.push(`agents-${step}-${tag}.png`);
      };
      if (!phone) {
        await foot.locator("[data-agent-summary]").waitFor();
        await shot("collapsed");
        await foot.locator("[data-agent-summary]").click();
      }
      await foot.locator('[data-agent="a_codex"]').waitFor();
      await shot("expanded");
      await foot.locator("[data-agent-new]").click();
      const wizard = page.locator("[data-agent-wizard]");
      await wizard.locator("[data-agent-wizard-machines]").waitFor();
      const states = await wizard
        .locator("[data-agent-wizard-machine-state]")
        .evaluateAll((els) =>
          els.map((el) => el.getAttribute("data-agent-wizard-machine-state")),
        );
      assert.deepEqual(
        states,
        ["ready", "ready", "offline", "empty"],
        "agents-wizard: the computers you can use come first",
      );
      assert.equal(
        await wizard
          .locator(
            `[data-agent-wizard-machine="${id("b")}"] [data-agent-wizard-kind="codex"]`,
          )
          .isDisabled(),
        true,
        "agents-wizard: an agent that is not installed is disabled",
      );
      await shot("step1");
      await wizard
        .locator(
          `[data-agent-wizard-machine="${id("b")}"] [data-agent-wizard-kind="claude"]`,
        )
        .click();
      const name = wizard.locator("[data-agent-add-name]");
      await name.waitFor();
      assert.equal(
        await name.inputValue(),
        "claude-3",
        "agents-wizard: the name is the next free one",
      );
      await shot("name");
      await wizard.locator("[data-agent-wizard-back]").click();
      await wizard.locator('[data-agent-setup="once"]').waitFor();
      await wizard
        .locator(
          `[data-agent-wizard-machine="${id("b")}"] [data-agent-wizard-kind="claude"]`,
        )
        .click();
      await wizard.locator("[data-agent-add-save]").click();
      // A computer's agent ends on "added" (where it opened, how to take it): Pronto closes it.
      await wizard.locator("[data-agent-added-done]").click();
      await wizard.waitFor({ state: "detached" });
      await foot.locator('[data-agent="a_new"]').waitFor();
      await shot("added");
      // A minute later it has not listened: its line says it is still opening, no help block (thread 7320b629).
      await page.clock.fastForward(61_000);
      await foot.locator('[data-agent="a_new"] [data-agent-status]').waitFor();
      await shot("error");
      // Your agent already here but off: one click turns it on (the row's own switch), the wizard closes.
      let delivered: unknown = null;
      await page.route(/\/api\/books\/[^/]+\/delivery$/, async (route) => {
        delivered = route.request().postDataJSON();
        await route.fulfill({ json: { ok: true } });
      });
      await foot.locator("[data-agent-new]").click();
      await wizard.locator('[data-agent-wizard-off="a_off"]').waitFor();
      await shot("turn-on-existing");
      await wizard.locator('[data-agent-wizard-turn-on="a_off"]').click();
      await wizard.waitFor({ state: "detached" });
      assert.deepEqual(
        delivered,
        { on: true, agent: "a_off" },
        "agents-wizard: Turn on switches the existing agent on",
      );
      await context.close();
    }
  }
  if (flag("agent-stages")) {
    // The status line of each agent in "Seus agents" (shared/agentStatus.ts, Pamela, thread 7320b629): the switch is
    // the person's intent and stays on; one short line next to it, grey while the app handles it (abrindo, reconectando
    // sozinho, computador dormindo), strong with one button when it needs the person (não conseguiu reconectar, an old
    // deco.chat, Claude Code not installed), and a session opened by hand that closed (no switch, only remove). Two
    // computers, so each line names its computer where it matters. The room's agents answer is faked (test data only).
    for (const [width, height, tag, scheme] of [
      [1440, 900, "1440", "light"],
      [1440, 900, "1440-dark", "dark"],
      // No 390: these steps drive the sidebar's foot; a phone opens the same rows from your row in Equipe (--team).
    ] as const) {
      const phone = width < 900;
      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: scheme,
        locale: "pt-BR",
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      await page.clock.install();
      const now = Date.now();
      const mac = "m_" + "a".repeat(32),
        box = "m_" + "d".repeat(32);
      const row = (
        aid: string,
        name: string,
        stage: Record<string, unknown>,
        machine = mac,
        machineName = "Mac de teste",
      ) => ({
        id: aid,
        name,
        kind: "claude",
        machine,
        machine_name: machineName,
        managed: true,
        online: true,
        on: true,
        listening: false,
        server_now: now,
        ...stage,
      });
      let mine = [
        row("a_sending", "enviando", { switched_at: now - 2_000 }),
        row("a_opening", "abrindo", {
          switched_at: now - 6_000,
          runner_at: now - 4_000,
        }),
        row("a_starting", "iniciando", {
          switched_at: now - 20_000,
          runner_at: now - 18_000,
          started_at: now - 15_000,
        }),
        row("a_listening", "ouvindo", {
          switched_at: now - 60_000,
          listening: true,
          process: "s_" + "7".repeat(32),
        }),
        row("a_runner", "sem-runner", { switched_at: now - 120_000 }),
        row("a_bind", "sem-token", {
          switched_at: now - 600_000,
          runner_at: now - 590_000,
          started_at: now - 580_000,
        }),
        row("a_listen", "sem-ouvir", {
          switched_at: now - 600_000,
          runner_at: now - 590_000,
          started_at: now - 580_000,
          bound: true,
        }),
        row("a_cli", "cli-antiga", {
          switched_at: now - 30_000,
          cli_old: true,
        }),
        row(
          "a_offline",
          "desligada",
          { switched_at: now - 30_000, online: false },
          box,
          "dev-box",
        ),
        // On and not listening does not stay (Gimenes, Dec 2026, src/switchSettle.ts): it works, it waits for its
        // session or its machine with a time limit, or the server turned it off with the reason.
        row("a_working", "trabalhando", {
          switched_at: now - 3600_000,
          started_at: now - 3590_000,
          working: true,
          bound: true,
        }),
        row("a_waiting", "esperando", {
          switched_at: now - 10_000,
          managed: false,
        }),
        row("a_reconnecting", "reconectando", {
          switched_at: now - 3600_000,
          started_at: now - 3590_000,
          down_at: now - 30_000,
          online: false,
        }),
        // Dropped: the server opens it again after a wait (#1589), switched_at in the future.
        row("a_ended", "caiu", {
          switched_at: now + 120_000,
          retries: 2,
          fail_reason: "ended",
        }),
        // Opened again RELAUNCH_MAX times without listening: it waits for its person.
        row("a_stuck", "nao-voltou", {
          switched_at: now - 3600_000,
          retries: 9,
          fail_reason: "ended",
        }),
        // Its computer does not have Claude Code (the runner's `missing`, parked at once).
        row("a_missing", "sem-claude", {
          switched_at: now + 1_800_000,
          retries: 9,
          fail_reason: "missing",
          fail_detail: "darwin",
        }),
        row("a_off", "desligado", { switched_at: now - 3600_000, on: false }),
        row("a_session", "sem-sessao", {
          switched_at: now - 3600_000,
          on: false,
          managed: false,
        }),
      ];
      await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
        const response = await route.fetch();
        const data = (await response.json()) as Record<string, unknown>;
        await route.fulfill({
          response,
          json: {
            ...data,
            claude_on: true,
            callable: undefined,
            // The listening agent's process (shared/callable.ts: an agent listens when a process of it does).
            agents: [
              {
                email: (
                  (await (await fetch(`${base}/api/me`)).json()) as {
                    email: string;
                  }
                ).email,
                who: "claude-opus-5-5",
                repo: null,
                seen_at: now,
                listening: true,
                all_rooms: false,
                context: null,
                id: "s_" + "7".repeat(32),
                client: "claude-code",
                machine: mac,
                agent: "a_listening",
                delivery: true,
                room: null,
                role: null,
                name: "ouvindo",
              },
            ],
            machines: [
              {
                id: mac,
                name: "Mac de teste",
                kind: "herdr-app",
                online: true,
                seen_at: now,
                on: true,
                kinds: { claude: "2.1.4" },
              },
              {
                id: box,
                name: "dev-box",
                kind: "herdr",
                online: false,
                seen_at: now - 86400_000,
                on: true,
                kinds: { claude: "2.1.4" },
              },
            ],
            mine,
          },
        });
      });
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      if (phone) {
        // Phones: your agents are under your name in Equipe (no Agents pane).
        await page.locator('[data-room-pane-button="people"]:visible').click();
      }
      const foot = page.locator("[data-agent-footer]");
      if (!phone) {
        await foot.locator("[data-agent-summary]").waitFor({ timeout: 15_000 });
        await foot.locator("[data-agent-summary]").click();
      }
      await foot.locator('[data-agent="a_offline"]').first().waitFor();
      const want = {
        a_sending: "sending",
        a_opening: "opening",
        a_starting: "starting",
        a_listening: "listening",
        a_runner: "failed",
        a_bind: "failed",
        a_listen: "failed",
        a_cli: "failed",
        a_offline: "failed",
        a_working: "working",
        a_waiting: "waiting",
        a_reconnecting: "reconnecting",
        a_ended: "sending",
        a_stuck: "failed",
        a_missing: "sending",
        a_off: "off",
        a_session: "off",
      } as const;
      // A session opened by hand that fell has no switch: only remove (owner, msg 7481).
      if (
        (await foot
          .locator(
            '[data-agent-row-wrap="a_session"][data-agent-down] [data-agent-remove]',
          )
          .count()) !== 1 ||
        (await foot
          .locator('[data-agent-row-wrap="a_session"] [role="switch"]')
          .count()) !== 0
      )
        throw new Error(
          "agent-stages: a_session (opened by hand, down) must show remove and no switch",
        );
      for (const [pid, stage] of Object.entries(want)) {
        const got = await foot
          .locator(`[data-agent-row-wrap="${pid}"]`)
          .getAttribute("data-agent-stage");
        if (got !== stage)
          throw new Error(`agent-stages: ${pid} is ${got}, not ${stage}`);
      }
      // Each row shows one short line (shared/agentStatus.ts), its switch as its person left it, at most one button,
      // and no help block under it.
      const expected: Record<
        string,
        { line: string; on: boolean; action: string | null }
      > = {
        a_sending: { line: "abrindo o Claude Code…", on: true, action: null },
        a_listening: { line: "ouvindo", on: true, action: null },
        a_runner: { line: "reconectando sozinho…", on: true, action: null },
        a_ended: { line: "reconectando sozinho…", on: true, action: null },
        a_offline: {
          line: "dev-box dormindo · volta sozinho",
          on: true,
          action: null,
        },
        a_reconnecting: {
          line: "Mac de teste dormindo · volta sozinho",
          on: true,
          action: null,
        },
        a_cli: {
          line: "deco.chat desatualizado em Mac de teste",
          on: true,
          action: "update",
        },
        a_stuck: {
          line: "não conseguiu reconectar",
          on: true,
          action: "retry",
        },
        a_missing: {
          line: "Claude Code não instalado em Mac de teste",
          on: true,
          action: "install",
        },
        a_off: { line: "desligado", on: false, action: null },
      };
      for (const gone of [
        "[data-agent-fix]",
        "[data-agent-row-error]",
        "[data-agent-cli-down]",
      ])
        if ((await foot.locator(gone).count()) !== 0)
          throw new Error(`agent-stages: a row still shows ${gone}`);
      for (const [pid, want] of Object.entries(expected)) {
        const wrap = foot.locator(`[data-agent-row-wrap="${pid}"]`);
        const line =
          (await wrap.locator("[data-agent-status]").getAttribute("title")) ??
          "";
        const on =
          (await wrap
            .locator('[role="switch"]')
            .getAttribute("aria-checked")) === "true";
        const buttons = await wrap
          .locator("[data-agent-action]")
          .evaluateAll((els) =>
            els.map((el) => el.getAttribute("data-agent-action")),
          );
        const tall = await wrap
          .locator("[data-agent-status]")
          .evaluate((el) => el.getBoundingClientRect().height > 20);
        if (
          !line.startsWith(want.line) ||
          on !== want.on ||
          buttons.length > 1 ||
          (buttons[0] ?? null) !== want.action ||
          tall
        )
          throw new Error(
            `agent-stages: ${pid} shows "${line}" (switch ${on}, buttons ${buttons.join(",")}), not "${want.line}" (switch ${want.on}, ${want.action ?? "no"} button) on one line`,
          );
      }
      // The header counts them (the foot's sub-line).
      const header =
        (await foot.locator("[data-foot-sub]").first().textContent()) ?? "";
      if (!/ouvindo/.test(header) || !/precisam de você/.test(header))
        throw new Error(`agent-stages: the header says "${header}"`);
      await page.waitForTimeout(450);
      await page.screenshot({ path: join(out, `agent-stages-${tag}.png`) });
      shots.push(`agent-stages-${tag}.png`);
      // A row that needs you, hovered: edit and remove show, the status stays on one line, the button under it.
      await foot
        .locator('[data-agent="a_stuck"] [data-agent-action]')
        .scrollIntoViewIfNeeded();
      await foot.locator('[data-agent="a_stuck"]').hover();
      await page.waitForTimeout(300);
      await page.screenshot({
        path: join(out, `agent-stages-hover-${tag}.png`),
      });
      shots.push(`agent-stages-hover-${tag}.png`);
      // The end of the list: dropped and reconnecting, did not come back, not installed, off by its person, and a
      // closed session opened by hand (no switch).
      await foot
        .locator('[data-agent-row-wrap="a_session"]')
        .scrollIntoViewIfNeeded();
      // The scroll paints late: without the wait, the rows under it lose their tiles and switches in the screen.
      await page.waitForTimeout(800);
      await page.screenshot({ path: join(out, `agent-stages-end-${tag}.png`) });
      shots.push(`agent-stages-end-${tag}.png`);
      // A usual person: three agents on one computer (no machine names), one listening, one reconnecting on its own,
      // one that did not come back. The header counts them.
      mine = [
        row("a_listening", "claude", {
          switched_at: now - 60_000,
          listening: true,
          process: "s_" + "7".repeat(32),
        }),
        row("a_ended", "claude-2", {
          switched_at: now + 120_000,
          retries: 2,
          fail_reason: "ended",
        }),
        row("a_stuck", "claude-3", {
          switched_at: now - 3600_000,
          retries: 9,
          fail_reason: "ended",
        }),
      ];
      await page.reload({ waitUntil: "networkidle" });
      await foot.locator("[data-agent-summary]").waitFor({ timeout: 15_000 });
      if (
        (await foot
          .locator('[data-agent-foot="here"]')
          .getAttribute("data-agent-open")) !== "true"
      )
        await foot.locator("[data-agent-summary]").click();
      await foot.locator('[data-agent="a_stuck"]').waitFor();
      const sub =
        (await foot.locator("[data-foot-sub]").first().textContent()) ?? "";
      if (sub.trim() !== "1 precisa de você · 1 ouvindo · 1 reconectando")
        throw new Error(`agent-stages: the header of three says "${sub}"`);
      const named = await foot
        .locator("[data-agent-status]")
        .evaluateAll((els) =>
          els.some((el) => /Mac de teste/.test(el.getAttribute("title") ?? "")),
        );
      if (named)
        throw new Error("agent-stages: one computer, and a row names it");
      await page.mouse.move(700, 300);
      await page.waitForTimeout(450);
      await page.screenshot({
        path: join(out, `agent-stages-three-${tag}.png`),
      });
      shots.push(`agent-stages-three-${tag}.png`);
      await context.close();
    }
  }
  if (flag("agent-opening")) {
    // The foot while your agents open (web/features/agents/AgentFoot.svelte): it names the client when they are all one
    // kind ("Abrindo o Codex…"), else "Abrindo seu agent…". The room's agents answer is faked here (test data only).
    const now = Date.now();
    const mac = "m_" + "a".repeat(32);
    const opening = (id: string, kind: string) => ({
      id,
      name: kind,
      kind,
      machine: mac,
      machine_name: "Mac de teste",
      managed: true,
      online: true,
      on: true,
      listening: false,
      server_now: now,
      switched_at: now - 6_000,
      runner_at: now - 4_000,
    });
    for (const [tag, lang, mine, want] of [
      ["codex-pt", "pt", [opening("a_codex", "codex")], "Abrindo o Codex…"],
      ["codex-en", "en", [opening("a_codex", "codex")], "Opening Codex…"],
      [
        "mixed-pt",
        "pt",
        [opening("a_codex", "codex"), opening("a_claude", "claude")],
        "Abrindo seu agent…",
      ],
      [
        "mixed-en",
        "en",
        [opening("a_codex", "codex"), opening("a_claude", "claude")],
        "Opening your agent…",
      ],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      await context.addCookies([{ name: "vb_lang", value: lang, url: base }]);
      const page = await context.newPage();
      await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
        const response = await route.fetch();
        const data = (await response.json()) as Record<string, unknown>;
        await route.fulfill({
          response,
          json: {
            ...data,
            claude_on: true,
            callable: undefined,
            agents: [],
            machines: [
              {
                id: mac,
                name: "Mac de teste",
                kind: "herdr-app",
                online: true,
                seen_at: now,
                on: true,
                kinds: { claude: "2.1.4", codex: "0.170.0" },
              },
            ],
            mine,
          },
        });
      });
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      const sub = page.locator("[data-agent-footer] [data-foot-sub]").first();
      await sub.waitFor({ timeout: 15_000 });
      const got = (await sub.textContent())?.trim();
      if (got !== want)
        throw new Error(`agent-opening: ${tag} says "${got}", not "${want}"`);
      await page.screenshot({ path: join(out, `agent-opening-${tag}.png`) });
      shots.push(`agent-opening-${tag}.png`);
      await context.close();
    }
  }
  if (flag("agent-remove")) {
    // The trash in "Seus agents" (product owner, Dec 2026): the removed agent's row says "encerrando…" until its runner
    // reports that it killed the agent's processes (src/desiredState.ts), then it leaves. A computer that is offline
    // ends the wait at once and the list says so. The room's agents answer and the remove are faked (test data only).
    const email = (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email;
    for (const [width, height, tag] of [
      [1440, 900, "1440"],
      // No 390: these steps drive the sidebar's foot; a phone opens the same rows from your row in Equipe (--team).
    ] as const) {
      const phone = width < 900;
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      await page.clock.install();
      const mac = "m_" + "a".repeat(32),
        box = "m_" + "d".repeat(32);
      const ids = { reviewer: "a_reviewer", keeper: "a_keeper", far: "a_far" };
      let phase: "running" | "closing" | "killed" | "offline" = "running";
      let removedAt = 0;
      const row = (
        aid: string,
        name: string,
        machine = mac,
        online = true,
      ) => ({
        id: aid,
        name,
        kind: "claude",
        machine,
        machine_name: machine === mac ? "Mac de teste" : "dev-box",
        managed: true,
        online,
        on: true,
        listening: online,
        process: online ? `s_${aid.slice(2).padEnd(32, "0")}` : null,
        server_now: Date.now(),
      });
      await page.route(/\/api\/books\/[^/]+\/room-agents\/[^/?]+/, (route) =>
        route.request().method() === "DELETE"
          ? route.fulfill({ json: { ok: true } })
          : route.fallback(),
      );
      await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
        const response = await route.fetch();
        const data = (await response.json()) as Record<string, unknown>;
        const now = Date.now();
        const mine = [
          ...(phase === "running" ? [row(ids.reviewer, "reviewer")] : []),
          row(ids.keeper, "keeper"),
          ...(phase !== "offline" ? [row(ids.far, "far", box, false)] : []),
        ];
        const removing =
          phase === "closing"
            ? [
                {
                  id: ids.reviewer,
                  name: "reviewer",
                  kind: "claude",
                  machine: mac,
                  machine_name: "Mac de teste",
                  online: true,
                  removed_at: removedAt,
                  server_now: now,
                },
              ]
            : phase === "offline"
              ? [
                  {
                    id: ids.far,
                    name: "far",
                    kind: "claude",
                    machine: box,
                    machine_name: "dev-box",
                    online: false,
                    removed_at: removedAt,
                    server_now: now,
                  },
                ]
              : [];
        await route.fulfill({
          response,
          json: {
            ...data,
            claude_on: true,
            callable: undefined,
            agents: mine
              .filter((p) => p.listening)
              .map((p) => ({
                email,
                who: "claude-opus-5-5",
                repo: null,
                seen_at: now,
                listening: true,
                all_rooms: false,
                context: null,
                id: p.process,
                client: "claude-code",
                machine: mac,
                agent: p.id,
                delivery: true,
                room: null,
                role: null,
                name: p.name,
              })),
            machines: [
              {
                id: mac,
                name: "Mac de teste",
                kind: "herdr-app",
                online: true,
                seen_at: now,
                on: true,
                kinds: { claude: "2.1.4" },
              },
              {
                id: box,
                name: "dev-box",
                kind: "herdr",
                online: false,
                seen_at: now - 86400_000,
                on: true,
                kinds: { claude: "2.1.4" },
              },
            ],
            mine,
            removing,
          },
        });
      });
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      if (phone) {
        // Phones: your agents are under your name in Equipe (no Agents pane).
        await page.locator('[data-room-pane-button="people"]:visible').click();
      }
      const foot = page.locator("[data-agent-footer]");
      if (!phone) {
        await foot.locator("[data-agent-summary]").waitFor({ timeout: 15_000 });
        await foot.locator("[data-agent-summary]").click();
      }
      const trash = async (aid: string) => {
        await foot.locator(`[data-agent="${aid}"]`).first().hover();
        await foot.locator(`[data-agent-remove="${aid}"]`).first().click();
      };
      // 1. The trash: the row stays, "encerrando…", with a spinner and its controls disabled.
      phase = "closing";
      removedAt = Date.now();
      await trash(ids.reviewer);
      const closing = foot.locator(`[data-agent-closing="${ids.reviewer}"]`);
      await closing.waitFor();
      assert.equal(await closing.getAttribute("aria-busy"), "true");
      assert.equal(
        await closing.locator("[data-agent-closing-label]").textContent(),
        "encerrando…",
      );
      assert.ok(await closing.locator("[role=switch]").isDisabled());
      await page.mouse.move(0, 0);
      await page.waitForTimeout(450);
      await page.screenshot({
        path: join(out, `agent-remove-closing-${tag}.png`),
      });
      shots.push(`agent-remove-closing-${tag}.png`);
      // 2. The runner reported it killed: the next read no longer lists it, and the row leaves.
      phase = "killed";
      await page.clock.runFor(11_000);
      await closing.waitFor({ state: "detached", timeout: 15_000 });
      assert.equal(await foot.locator("[data-agent-remove-notice]").count(), 0);
      await page.waitForTimeout(300);
      await page.screenshot({
        path: join(out, `agent-remove-killed-${tag}.png`),
      });
      shots.push(`agent-remove-killed-${tag}.png`);
      // 3. A computer that is offline: no spinner that never ends; the row leaves and the list says why.
      phase = "offline";
      removedAt = Date.now();
      await trash(ids.far);
      const notice = foot.locator("[data-agent-remove-notice]");
      await notice.waitFor();
      assert.match((await notice.textContent()) ?? "", /dev-box está offline/);
      await foot
        .locator(`[data-agent-closing="${ids.far}"]`)
        .waitFor({ state: "detached" });
      await page.mouse.move(0, 0);
      await page.waitForTimeout(300);
      await page.screenshot({
        path: join(out, `agent-remove-offline-${tag}.png`),
      });
      shots.push(`agent-remove-offline-${tag}.png`);
      await context.close();
    }
  }
  if (flag("agent-seats")) {
    // An agent with two processes listening in the room (bugmac runs in s_e1; s_e2 is another process of it) is one
    // row in "Seus agents" (#693): one agent (agents, a_…) and its one room row. Real rows in local D1, no fakes.
    const me = (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email;
    const now = Date.now(),
      mac = "m_" + "e".repeat(32),
      entity = "a_" + "e".repeat(32);
    const procs = ["s_" + "e1".repeat(16), "s_" + "e2".repeat(16)];
    await $`bunx wrangler d1 execute chat --local --command ${[
      `INSERT OR IGNORE INTO machines (id, email, name, kind, seen_at, created_at) VALUES ('${mac}', '${me}', 'Mac de teste', 'herdr-app', ${now}, ${now})`,
      ...procs.map(
        (agent) =>
          `INSERT OR REPLACE INTO agents (id, email, client, machine_id, listening_at, listen_room, seen_at) VALUES ('${agent}', '${me}', 'claude-code', '${mac}', ${now}, '${room}', ${now})`,
      ),
      `INSERT OR REPLACE INTO agents (id, email, client, created_at, kind, machine_id, managed, launch_epoch, conn_id, epoch, state, started_at) VALUES ('${entity}', '${me}', 'claude', ${now}, 'claude', '${mac}', 1, 1, '${procs[0]}', 1, 'live', ${now})`,
      `INSERT OR REPLACE INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_) VALUES ('ra_seat_e1', '${me}', '${room}', '${mac}', '${entity}', 'bugmac', 'claude', 1)`,
    ].join("; ")}`.quiet();
    for (const [width, height, tag] of [
      [1440, 900, "1440"],
      // No 390: these steps drive the sidebar's foot; a phone opens the same rows from your row in Equipe (--team).
    ] as const) {
      const phone = width < 900;
      const context = await browser.newContext({
        viewport: { width, height },
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      if (phone) {
        // Phones: your agents are under your name in Equipe (no Agents pane).
        await page.locator('[data-room-pane-button="people"]:visible').click();
      }
      const foot = page.locator("[data-agent-footer]");
      if (!phone) {
        await foot.locator("[data-agent-summary]").waitFor({ timeout: 15_000 });
        await foot.locator("[data-agent-summary]").click();
      }
      await foot.locator(`[data-agent="${entity}"]`).first().waitFor();
      const rows = await foot.locator(`[data-agent="${entity}"]`).count();
      if (rows !== 1 || errors.some((e) => e.includes("each_key_duplicate")))
        throw new Error(
          `agent-seats: an agent with two processes must be one row (${rows} rows, errors: ${errors.join("; ")})`,
        );
      await page.waitForTimeout(450);
      await page.screenshot({
        path: join(out, `agent-seats-expanded-${tag}.png`),
      });
      shots.push(`agent-seats-expanded-${tag}.png`);
      await context.close();
    }
  }
  if (flag("edit-room")) {
    // One "Editar sala…" in the room menu, and its dialog with the icon, the color and the name (Gimenes #6163).
    await desk
      .locator(`[data-room-id="${room}"]`)
      .first()
      .click({ button: "right" });
    await desk.locator(`[data-room-menu="${room}"]`).waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "room-menu-1440.png") });
    shots.push("room-menu-1440.png");
    await desk.locator("[data-room-menu-edit]").click();
    await desk.locator("[data-room-tints]").waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "edit-room-1440.png") });
    shots.push("edit-room-1440.png");
    await desk.keyboard.press("Escape");
  }
  if (flag("delete-room")) {
    // "Apagar sala" (owner only): the menu item, its confirm, then the room deleted for everyone. Runs on a room of
    // its own, so the other flags keep "Sala de teste". Fails if the app does not go home or /api/me still lists it.
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title: "Sala pra apagar" }),
    });
    if (!made.ok) throw new Error(`delete-room: create room: ${made.status}`);
    const { id: doomed } = (await made.json()) as { id: string };
    await desk.goto(`${base}/b/${doomed}`, { waitUntil: "networkidle" });
    await desk
      .locator(`[data-room-id="${doomed}"]`)
      .first()
      .click({ button: "right" });
    await desk.locator(`[data-room-menu="${doomed}"]`).waitFor();
    await desk.locator("[data-room-menu-delete]").waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "delete-room-menu-1440.png") });
    shots.push("delete-room-menu-1440.png");
    await desk.locator("[data-room-menu-delete]").click();
    await desk.locator("[data-room-delete]").waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "delete-room-confirm-1440.png") });
    shots.push("delete-room-confirm-1440.png");
    // Cancel, then the destructive button (the page's language may be English).
    await desk.locator("[data-room-delete] button").last().click();
    await desk.waitForURL((url) => !url.pathname.startsWith(`/b/${doomed}`), {
      timeout: 15_000,
    });
    await desk.waitForTimeout(500);
    await desk.screenshot({ path: join(out, "delete-room-done-1440.png") });
    shots.push("delete-room-done-1440.png");
    const listed = (
      (await (await fetch(`${base}/api/me`)).json()) as {
        books: { id: string }[];
      }
    ).books.some((b) => b.id === doomed);
    if (listed)
      throw new Error("delete-room: /api/me still lists the deleted room");
  }
  if (flag("invite")) {
    // The invite modal (Pamela, thread 9fea5a73): People's "Convidar pessoas" opens it; chips with an invalid one,
    // then sent; the top bar's button opens it again with the pending invites.
    const pane = desk.locator('[data-room-pane-button="people"]');
    if ((await pane.getAttribute("aria-pressed")) !== "true")
      await pane.click();
    await desk.locator("[data-people-panel] [data-invite-toggle]").click();
    const dialog = desk.locator("[data-invite-dialog]");
    await dialog.waitFor();
    const field = dialog.locator("[data-invite-input]");
    await field.fill("bruno@example.test, carla@example.test, nao-e-email ");
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "invite-chips-1440.png") });
    shots.push("invite-chips-1440.png");
    await dialog.locator('[data-invite-chip="nao-e-email"] button').click();
    await dialog.locator("[data-invite-send]").click();
    await dialog.waitFor({ state: "detached" });
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "invite-sent-1440.png") });
    shots.push("invite-sent-1440.png");
    await desk.locator("[data-room-invite-button]").click();
    await dialog.waitFor();
    await dialog.locator('[data-invite-row="bruno@example.test"]').waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "invite-pending-1440.png") });
    shots.push("invite-pending-1440.png");
    await desk.keyboard.press("Escape");
  }
  if (flag("image")) {
    // The full-screen image viewer (Gimenes #5961, option B): fit, a click zooms at the click, ← goes to the
    // previous image of the thread. Two drawn images (test data only), with small text that needs the zoom.
    for (const [name, title] of [
      ["primeira.png", "Primeira imagem"],
      ["topbar.png", "Topbar com detalhe pequeno"],
    ]) {
      const data = await desk.evaluate((title) => {
        const canvas = document.createElement("canvas");
        canvas.width = 1600;
        canvas.height = 1000;
        const g = canvas.getContext("2d")!;
        g.fillStyle = "#dbe7ff";
        g.fillRect(0, 0, 1600, 1000);
        g.fillStyle = "#ffffff";
        g.fillRect(60, 60, 1480, 110);
        g.fillRect(60, 220, 700, 700);
        g.fillStyle = "#1c2a4a";
        g.font = "bold 56px sans-serif";
        g.fillText(title, 100, 135);
        g.font = "14px sans-serif";
        g.fillText("v2.4.1 · detalhe que só se lê com zoom", 1180, 130);
        return canvas.toDataURL("image/png").split(",")[1]!;
      }, title);
      await desk.locator('[data-composer] input[type="file"]').setInputFiles({
        name,
        mimeType: "image/png",
        buffer: Buffer.from(data, "base64"),
      });
      await desk.waitForTimeout(1500);
      await send(desk, `Imagem: ${title}`);
    }
    await desk
      .locator('[data-chat-message] img[alt="topbar.png"]')
      .last()
      .click();
    const viewer = desk.locator("[data-image-preview] [data-image-stage] img");
    await viewer.waitFor();
    await desk.mouse.move(0, 0);
    await desk.waitForTimeout(600);
    await desk.screenshot({ path: join(out, "image-fit-1440.png") });
    shots.push("image-fit-1440.png");
    const stage = await desk.locator("[data-image-stage]").boundingBox();
    if (!stage) throw new Error("image stage has no box");
    await desk.mouse.click(
      stage.x + stage.width * 0.8,
      stage.y + stage.height * 0.2,
    );
    await desk.waitForTimeout(600);
    await desk.screenshot({ path: join(out, "image-zoom-1440.png") });
    shots.push("image-zoom-1440.png");
    await desk.keyboard.press("ArrowLeft");
    await desk
      .locator('[data-image-preview] img[alt="primeira.png"]')
      .waitFor();
    await desk.waitForTimeout(600);
    await desk.screenshot({ path: join(out, "image-previous-1440.png") });
    shots.push("image-previous-1440.png");
    await desk.keyboard.press("Escape");
    await desk.locator("[data-image-preview]").waitFor({ state: "detached" });
    await desk.setViewportSize({ width: 390, height: 844 });
    await desk
      .locator('[data-chat-message] img[alt="topbar.png"]')
      .last()
      .click();
    await desk.locator("[data-image-preview] [data-image-stage] img").waitFor();
    await desk.waitForTimeout(600);
    await desk.screenshot({ path: join(out, "image-fit-390.png") });
    shots.push("image-fit-390.png");
    await desk.keyboard.press("Escape");
    await desk.locator("[data-image-preview]").waitFor({ state: "detached" });
    await desk.setViewportSize({ width: 1440, height: 900 });
  }
  if (flag("image-versions")) {
    // An image with three versions (the same name sent three times) in the full-screen viewer (Gimenes, df22340d):
    // on a phone the bar has no file name, and the close, the version picker and the actions do not overlap.
    for (const step of [1, 2, 3]) {
      const data = await desk.evaluate((step) => {
        const canvas = document.createElement("canvas");
        canvas.width = 1200;
        canvas.height = 900;
        const g = canvas.getContext("2d")!;
        g.fillStyle = ["#dbe7ff", "#ffe4d6", "#dcf5e3"][step - 1]!;
        g.fillRect(0, 0, 1200, 900);
        g.fillStyle = "#1c2a4a";
        g.font = "bold 72px sans-serif";
        g.fillText(`Versão ${step}`, 80, 160);
        return canvas.toDataURL("image/png").split(",")[1]!;
      }, step);
      await desk.locator('[data-composer] input[type="file"]').setInputFiles({
        name: "mockup-da-home-com-nome-bem-comprido.png",
        mimeType: "image/png",
        buffer: Buffer.from(data, "base64"),
      });
      await desk.waitForTimeout(1500);
      await send(desk, `Mockup, versão ${step}`);
    }
    for (const [width, height, schemes] of [
      [1440, 900, ["light"]],
      [390, 844, ["light", "dark"]],
      [360, 780, ["light"]],
    ] as const) {
      await desk.setViewportSize({ width, height });
      for (const scheme of schemes) {
        await desk.emulateMedia({ colorScheme: scheme });
        await desk
          .locator(
            '[data-chat-message] img[alt="mockup-da-home-com-nome-bem-comprido.png"]',
          )
          .last()
          .click();
        const bar = desk.locator(
          "[data-file-stage] [data-file-version-target]",
        );
        await bar.waitFor();
        await desk.mouse.move(0, 0);
        await desk.waitForTimeout(600);
        // The bar's controls must not overlap or leave the window.
        const boxes = await desk
          .locator(
            '[data-file-stage] [data-slot="dialog-header"] > :not(.sr-only)',
          )
          .evaluateAll((nodes) =>
            nodes
              .map((node) => node.getBoundingClientRect())
              // The file name is only for screen readers on a phone (1 px).
              .filter((box) => box.width > 1)
              .map((box) => ({ left: box.left, right: box.right })),
          );
        for (const [i, box] of boxes.entries()) {
          if (box.left < 0 || box.right > width)
            throw new Error(`image-versions: a bar control leaves ${width}px`);
          const next = boxes[i + 1];
          if (next && next.left < box.right - 0.5)
            throw new Error(
              `image-versions: bar controls overlap at ${width}px`,
            );
        }
        const file = `image-versions-${scheme}-${width}.png`;
        await desk.screenshot({ path: join(out, file) });
        shots.push(file);
        await desk.keyboard.press("Escape");
        await desk.locator("[data-file-stage]").waitFor({ state: "detached" });
      }
    }
    await desk.emulateMedia({ colorScheme: "light" });
    await desk.setViewportSize({ width: 1440, height: 900 });
  }
  if (flag("thread")) {
    // A message with a thread card and a reaction (Gimenes #5477): the reaction row keeps a gap under the card, and
    // the 🙂 button shows only on hover, also when there are chips.
    const source = desk
      .locator("[data-chat-message]", { hasText: "Última mensagem curta" })
      .first();
    await source.hover();
    await act(source, "data-start-thread");
    // A new thread opens itself (?t=); its card shows in the main thread.
    await desk.waitForURL(/[?&]t=/);
    await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await desk.locator("[data-thread-card]").first().waitFor();
    const carded = desk
      .locator("[data-chat-message]", {
        has: desk.locator("[data-thread-card]"),
      })
      .first();
    await carded.hover();
    await carded
      .locator("[data-message-toolbar] [data-quick-react]")
      .first()
      .click();
    await carded
      .locator('[data-message-reactions] [aria-pressed="true"]')
      .first()
      .waitFor();
    await desk.mouse.move(0, 0);
    await desk.waitForTimeout(400);
    await desk.screenshot({ path: join(out, "thread-react-1440.png") });
    shots.push("thread-react-1440.png");
    await carded.hover();
    await desk.waitForTimeout(400);
    await desk.screenshot({ path: join(out, "thread-react-hover-1440.png") });
    shots.push("thread-react-hover-1440.png");
    await desk.mouse.move(0, 0);
  }
  if (flag("react")) {
    // The first quick reaction of the hover toolbar, clicked: it should turn into a chip under the message.
    await target.hover();
    await target
      .locator("[data-message-toolbar] [data-quick-react]")
      .first()
      .click();
    await target
      .locator('[data-message-reactions] [aria-pressed="true"]')
      .first()
      .waitFor();
    await target.hover();
    await desk.waitForTimeout(400);
    await desk.screenshot({ path: join(out, "react-1440.png") });
    shots.push("react-1440.png");
    // 🙂 opens every emoji in a popover next to the message's reactions.
    await target.locator("[data-add-reaction]").click();
    await desk.locator("[data-emoji-popover]").waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "picker-1440.png") });
    shots.push("picker-1440.png");
    await desk.keyboard.press("Escape");
  }
  if (flag("new-messages")) {
    // New messages as in WhatsApp (Gimenes, df22340d msgs 3639, 3641, 3646), one engine at 1440 and 390, light and
    // dark: a room opens at its first unread message under "N mensagens não lidas"; away from the bottom, the ↓ button
    // counts what came and takes you back; @ over it goes to your next unread mention, lit; your own message goes to
    // the end; a read room opens at the end.
    const json = (email?: string) => ({
      "content-type": "application/json",
      origin: base,
      ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
    });
    const post = async (path: string, body: unknown, email?: string) => {
      const response = await fetch(`${base}${path}`, {
        method: "POST",
        headers: json(email),
        body: JSON.stringify(body),
      });
      if (!response.ok)
        throw new Error(`new-messages ${path}: ${response.status}`);
      return (await response.json()) as { id?: string | number };
    };
    const expect = async <T>(
      read: () => Promise<T>,
      ok: (value: T) => boolean,
      ms = 5000,
    ) => {
      const end = Date.now() + ms;
      let value = await read();
      while (!ok(value)) {
        if (Date.now() > end)
          throw new Error(`new-messages: still ${String(value)}`);
        await new Promise((resolve) => setTimeout(resolve, 100));
        value = await read();
      }
    };
    const bruno = "bruno@example.test";
    for (const width of [1440, 390])
      for (const scheme of ["light", "dark"] as const) {
        const tag = `${width}-${scheme}`;
        const { id: waRoom } = (await post("/api/books", {
          title: `Novas ${tag}`,
        })) as { id: string };
        await post(`/api/books/${waRoom}/members`, { email: bruno });
        await post("/api/me", { name: "Bruno Lima" }, bruno);
        await post(`/api/books/${waRoom}/invite`, { yes: true }, bruno);
        const say = (text: string, email?: string) =>
          post(`/api/books/${waRoom}/post`, { text, thread: "main" }, email);
        for (let i = 1; i <= 24; i++)
          await say(`Mensagem ${i}, já lida antes.`, i % 2 ? bruno : undefined);
        const context = await browser.newContext({
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: scheme,
          // Light with motion (the ↓ glides), dark with reduced motion (it jumps).
          reducedMotion: scheme === "light" ? "no-preference" : "reduce",
        });
        const page = await context.newPage();
        const chat = page.locator("[data-room-chat]");
        const gap = () =>
          chat.evaluate(
            (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
          );
        const open = async (hash = "") => {
          await page.goto(`${base}/b/${waRoom}${hash}`, {
            waitUntil: "networkidle",
          });
          await page.locator("[data-chat-message]").first().waitFor();
          await page.waitForTimeout(800);
        };
        // Ana's own last message read the room up to it (readOnPost); then Bruno writes 20, more than a screen.
        for (let i = 1; i <= 20; i++)
          await say(
            i === 17
              ? `@ana nova ${i}, essa é a primeira com você.\nCom uma segunda linha.`
              : `Nova ${i} do Bruno, ainda não lida.\nCom uma segunda linha.`,
            bruno,
          );
        await open();
        const divider = page.locator("[data-unread-divider]");
        await divider.waitFor();
        assert.equal(await divider.getAttribute("data-unread-count"), "20");
        const near = await divider.evaluate((node) => {
          const frame = node
            .closest("[data-room-chat]")!
            .getBoundingClientRect();
          return node.getBoundingClientRect().top - frame.top;
        });
        if (near < 0 || near > 160) {
          await page.screenshot({ path: join(out, `fail-${tag}.png`) });
        }
        if (near < 0 || near > 160)
          throw new Error(`new-messages ${tag}: the line is at ${near}px`);
        await page.screenshot({ path: join(out, `unread-divider-${tag}.png`) });
        shots.push(`unread-divider-${tag}.png`);
        // While you read at the line, 3 more come, one of them a mention: ↓ counts 3, @ counts the 2 mentions below.
        await say("Chegou 1 enquanto você lia.", bruno);
        await say("@ana chegou 2, essa é com você.", bruno);
        await say("Chegou 3 enquanto você lia.", bruno);
        const latest = page.locator("[data-chat-latest]"),
          mention = page.locator("[data-chat-mention-next]");
        await expect(
          () => latest.getAttribute("data-chat-latest-count"),
          (value) => value === "3",
        );
        await expect(
          () => mention.getAttribute("data-chat-mention-count"),
          (value) => value === "2",
        );
        await page.screenshot({ path: join(out, `buttons-${tag}.png`) });
        shots.push(`buttons-${tag}.png`);
        // @: to the first mention, lit.
        await mention.click();
        const first = page
          .locator("[data-chat-message]", { hasText: "essa é a primeira" })
          .first();
        await expect(
          () =>
            first.evaluate((node) =>
              (node.closest("[id^=m]") ?? node).className.includes("bg-accent"),
            ),
          (value) => value,
        );
        await page.screenshot({ path: join(out, `mention-${tag}.png`) });
        shots.push(`mention-${tag}.png`);
        // ↓: to the end; the buttons go (the last mention is on screen there). With motion it glides: the chat passes
        // through positions between start and end over several frames, not one jump (Gimenes df22340d msg 3686).
        const path = await chat.evaluate(async (node) => {
          const tops = [node.scrollTop];
          node
            .closest("body")!
            .querySelector<HTMLElement>("[data-chat-latest]")!
            .click();
          for (let frame = 0; frame < 60; frame++) {
            await new Promise((resolve) => requestAnimationFrame(resolve));
            tops.push(node.scrollTop);
          }
          return { tops, end: node.scrollHeight - node.clientHeight };
        });
        const between = path.tops.filter(
          (top) => top > path.tops[0] + 1 && top < path.end - 1,
        );
        if (scheme === "light" && new Set(between).size < 2)
          throw new Error(
            `new-messages ${tag}: ↓ jumped instead of gliding (${path.tops.slice(0, 12).join(", ")})`,
          );
        await expect(
          () => gap(),
          (value) => value < 2,
        );
        await expect(
          () => latest.count(),
          (value) => value === 0,
        );
        await expect(
          () => mention.count(),
          (value) => value === 0,
        );
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, `end-${tag}.png`) });
        shots.push(`end-${tag}.png`);
        // Your own message while away goes to the end.
        await chat.hover();
        await page.mouse.wheel(0, -1200);
        await page.waitForTimeout(400);
        await send(page, `Minha resposta ${tag}.`);
        await expect(
          () => gap(),
          (value) => value < 2,
        );
        // Read now: the next open is at the end, with no line.
        await open();
        assert.equal(await divider.count(), 0);
        await expect(
          () => gap(),
          (value) => value < 2,
        );
        // A hidden tab reads nothing (Gimenes, df22340d msg 3748): 3 lines come while it is hidden, the room's read
        // point (/api/me read_id) stays, Ana is still online for Bruno; when the tab shows again they are under the
        // line, and read.
        // The read point as the room writes it (human_reads, /api/me read_id): /api/me itself is a cache.
        const ana = (
          (await (await fetch(`${base}/api/me`)).json()) as { email: string }
        ).email;
        // Local D1 can refuse a read while the dev server writes (a session commit token): try again.
        const d1 = async (sql: string) => {
          for (let attempt = 0; ; attempt++) {
            const out =
              await $`bunx wrangler d1 execute chat --local --json --command ${sql}`
                .quiet()
                .nothrow();
            if (out.exitCode === 0) {
              const [result] = JSON.parse(out.stdout.toString()) as {
                results: Record<string, number>[];
              }[];
              return result?.results[0] ?? {};
            }
            if (attempt >= 4) throw new Error(`d1: ${out.stdout.toString()}`);
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
        };
        const readId = async () =>
          (
            await d1(
              `SELECT last_id FROM human_reads WHERE book_id = '${waRoom}' AND email = '${ana}'`,
            )
          ).last_id ?? 0;
        // The conversation unread for Ana (her Inbox's u row, written for the @mention unless she looks at it).
        const unread = async () =>
          (
            await d1(
              `SELECT count(*) AS n FROM waits WHERE book_id = '${waRoom}' AND email = '${ana}' AND ref LIKE 'u%'`,
            )
          ).n ?? 0;
        const online = async () => {
          const response = await fetch(`${base}/api/rpc`, {
            method: "POST",
            headers: json(bruno),
            body: JSON.stringify([
              {
                jsonrpc: "2.0",
                id: 1,
                method: "room.here",
                params: { room: waRoom, peek: true },
              },
            ]),
          });
          const [answer] = (await response.json()) as {
            result?: { online: string[] };
          }[];
          return answer?.result?.online ?? [];
        };
        const hide = (hidden: boolean) =>
          page.evaluate((hidden) => {
            if (hidden) {
              Object.defineProperty(document, "visibilityState", {
                configurable: true,
                get: () => "hidden",
              });
              Object.defineProperty(document, "hidden", {
                configurable: true,
                get: () => true,
              });
            } else {
              delete (document as { visibilityState?: unknown })
                .visibilityState;
              delete (document as { hidden?: unknown }).hidden;
            }
            document.dispatchEvent(new Event("visibilitychange"));
          }, hidden);
        const readBefore = await readId();
        await hide(true);
        await page.waitForTimeout(500);
        let lastId = 0;
        for (let i = 1; i <= 3; i++) {
          const { id } = await say(
            i === 2 ? `@ana escondida ${i} ${tag}.` : `Escondida ${i} ${tag}.`,
            bruno,
          );
          lastId = Number(id);
        }
        await page.waitForTimeout(1500);
        const readHidden = await readId();
        assert.equal(
          await unread(),
          1,
          `new-messages ${tag}: a hidden tab saw the mention`,
        );
        assert.ok(
          readHidden < lastId,
          `new-messages ${tag}: a hidden tab read up to ${readHidden} (last ${lastId}, before ${readBefore})`,
        );
        assert.ok(
          (await online()).includes(ana),
          `new-messages ${tag}: a hidden tab is still online`,
        );
        await hide(false);
        await divider.waitFor();
        assert.equal(await divider.getAttribute("data-unread-count"), "3");
        await expect(readId, (value) => value >= lastId);
        await expect(unread, (value) => value === 0);
        await page.screenshot({ path: join(out, `hidden-return-${tag}.png`) });
        shots.push(`hidden-return-${tag}.png`);
        await context.close();
      }
  }
  if (flag("popin")) {
    // Pop-in of new chat rows (Gimenes): a message of a colleague, your own message and a new reaction open like a
    // new row of the user center (animate-row-arrive). The first draw and a reload do not; the chat stays at the bottom
    // while a row opens, also with the pointer on the chat.
    const json = (email?: string) => ({
      "content-type": "application/json",
      origin: base,
      ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
    });
    const post = async (path: string, body: unknown, email?: string) => {
      const response = await fetch(`${base}${path}`, {
        method: "POST",
        headers: json(email),
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`popin ${path}: ${response.status}`);
      return (await response.json()) as { id?: string };
    };
    const bruno = "bruno@example.test";
    const { id: popRoom } = await post("/api/books", {
      title: "Pop-in de teste",
    });
    await post(`/api/books/${popRoom}/members`, { email: bruno });
    await post("/api/me", { name: "Bruno Lima" }, bruno);
    await post(`/api/books/${popRoom}/invite`, { yes: true }, bruno);
    const say = (text: string, email?: string) =>
      post(`/api/books/${popRoom}/post`, { text, thread: "main" }, email);
    for (let i = 1; i <= 12; i++)
      await say(
        `Mensagem ${i} de teste, já na sala antes de abrir.`,
        i % 2 ? bruno : undefined,
      );
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      recordVideo: {
        dir: join(out, "popin-video"),
        size: { width: 1440, height: 900 },
      },
    });
    const page = await context.newPage();
    await page.goto(`${base}/b/${popRoom}`, { waitUntil: "networkidle" });
    await page
      .locator("[data-chat-message]", { hasText: "Mensagem 12 de teste" })
      .waitFor();
    if (await page.locator("[data-chat-arrive]").count())
      throw new Error("popin: a row of the first draw pops in");
    const chat = page.locator("[data-room-chat]");
    const atBottom = () =>
      chat.evaluate(
        (node) => node.scrollHeight - node.scrollTop - node.clientHeight < 2,
      );
    // The pointer on the chat: a growth under it did not follow the bottom before (surface.ts).
    const box = (await chat.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(600);
    // The row opens for 360 ms: watched on each frame, from before the message is sent.
    const opens = (selector: string) =>
      page.waitForFunction(
        (selector) => document.querySelector(selector) !== null,
        selector,
        { polling: "raf" },
      );
    const opened = opens("[data-chat-arrive]");
    await say("Chegou agora: uma mensagem nova do Bruno.", bruno);
    await opened;
    const arriving = page.locator("[data-chat-arrive]");
    await page.waitForTimeout(80);
    await page.screenshot({ path: join(out, "popin-mid-1440.png") });
    shots.push("popin-mid-1440.png");
    await arriving.waitFor({ state: "detached" });
    await page.waitForTimeout(100);
    if (!(await atBottom()))
      throw new Error("popin: the chat is not at the bottom after a new row");
    await page.screenshot({ path: join(out, "popin-after-1440.png") });
    shots.push("popin-after-1440.png");
    await send(page, "E esta é a minha resposta.");
    await page.waitForTimeout(600);
    if (!(await atBottom()))
      throw new Error(
        "popin: the chat is not at the bottom after your message",
      );
    // A new reaction on Bruno's message: its chip pops in.
    const latest = page
      .locator("[data-chat-message]", { hasText: "Chegou agora" })
      .first();
    const id = Number(await latest.getAttribute("data-chat-message"));
    // The pointer on that message: its 🙂 button shows and slides over while the chip's slot opens ("R2").
    await latest.hover();
    await page.waitForTimeout(300);
    const chip = opens("[data-reaction-arrive]");
    await commands(page, popRoom, [{ t: "react", id, emoji: "🎉" }]);
    await chip;
    await page.waitForTimeout(60);
    await page.screenshot({ path: join(out, "popin-react-mid-1440.png") });
    shots.push("popin-react-mid-1440.png");
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(out, "popin-react-1440.png") });
    shots.push("popin-react-1440.png");
    // Bruno +1 on the same emoji: the chip bumps and its number rolls up (2). Then you take yours back: it rolls down.
    const brunoContext = await browser.newContext();
    await brunoContext.addCookies([
      { name: "dev_as", value: encodeURIComponent(bruno), url: base },
    ]);
    const brunoPage = await brunoContext.newPage();
    await brunoPage.goto(`${base}/api/me`);
    const bumped = opens('[data-reaction-count="up"]');
    await commands(brunoPage, popRoom, [{ t: "react", id, emoji: "🎉" }]);
    await bumped;
    await page.waitForTimeout(90);
    await page.screenshot({ path: join(out, "popin-bump-mid-1440.png") });
    shots.push("popin-bump-mid-1440.png");
    await page.waitForTimeout(500);
    const count = () =>
      page
        .locator("[data-reaction-arrive] [data-reaction-number] > span")
        .last()
        .textContent();
    if ((await count()) !== "2")
      throw new Error(`popin: the count is ${await count()} after Bruno's +1`);
    const down = opens('[data-reaction-count="down"]');
    await commands(page, popRoom, [{ t: "react", id, emoji: "🎉" }]);
    await down;
    await page.waitForTimeout(90);
    await page.screenshot({ path: join(out, "popin-unreact-mid-1440.png") });
    shots.push("popin-unreact-mid-1440.png");
    await page.waitForTimeout(500);
    if ((await count()) !== "1")
      throw new Error(`popin: the count is ${await count()} after your -1`);
    // Bruno takes his back too, the last one: the number rolls to 0, then the chip folds away.
    const leaving = opens("[data-reaction-leaving]");
    await commands(brunoPage, popRoom, [{ t: "react", id, emoji: "🎉" }]);
    await leaving;
    await page.waitForTimeout(120);
    await page.screenshot({ path: join(out, "popin-leave-mid-1440.png") });
    shots.push("popin-leave-mid-1440.png");
    await page
      .locator("[data-reaction-leaving]")
      .waitFor({ state: "detached" });
    await brunoContext.close();
    // A reload draws the room again: nothing pops in.
    await page.reload({ waitUntil: "networkidle" });
    await page
      .locator("[data-chat-message]", { hasText: "minha resposta" })
      .waitFor();
    await page.waitForTimeout(300);
    if (
      await page.locator("[data-chat-arrive], [data-reaction-arrive]").count()
    )
      throw new Error(
        `popin: a row pops in after a reload: ${await page
          .locator("[data-chat-arrive], [data-reaction-arrive]")
          .evaluateAll((nodes) =>
            nodes.map((node) => node.outerHTML.slice(0, 160)).join(" | "),
          )}`,
      );
    await context.close();
    const recorded = await page.video()?.path();
    if (recorded) {
      await cp(recorded, join(out, "popin-1440.webm"));
      await rm(join(out, "popin-video"), { recursive: true, force: true });
      videos.push("popin-1440.webm");
    }
    // A short chat sits at the foot, next to the composer (Gimenes, as in WhatsApp): the space is above it. A new
    // message comes in at the bottom and the others move up. Desktop and phone, light and dark, with a video of each
    // light run. A link to a message of a long chat still lands on it.
    // A new short room for each size and scheme: each run posts a message, and in a shared room the chat grew run
    // after run until it was no longer short (the dark 390 px run failed).
    let shortRoom = "";
    const short = (text: string, email?: string) =>
      post(`/api/books/${shortRoom}/post`, { text, thread: "main" }, email);
    let line = 0;
    for (const phone of [false, true])
      for (const scheme of ["light", "dark"] as const) {
        ({ id: shortRoom } = await post("/api/books", {
          title: "Conversa curta",
        }));
        await post(`/api/books/${shortRoom}/members`, { email: bruno });
        await post(`/api/books/${shortRoom}/invite`, { yes: true }, bruno);
        await short("Oi! Criei a sala pra gente combinar o lançamento.", bruno);
        await short("Boa. O que falta?");
        const size = phone
          ? { width: 390, height: 844 }
          : { width: 1440, height: 900 };
        const tag = `${scheme}-${size.width}`;
        const context = await browser.newContext({
          viewport: size,
          colorScheme: scheme,
          ...(phone ? { isMobile: true, hasTouch: true } : {}),
          ...(scheme === "light"
            ? { recordVideo: { dir: join(out, "anchor-video"), size } }
            : {}),
        });
        const view = await context.newPage();
        await view.goto(`${base}/b/${shortRoom}`, { waitUntil: "networkidle" });
        await view
          .locator("[data-chat-message]", { hasText: "O que falta" })
          .waitFor();
        await view.waitForTimeout(400);
        // The timeline's foot is the chat's foot, and the space is above the first message. The timeline is as tall as
        // the chat (msg 3296, so it does not move when older messages land): the space is above its first row.
        const gaps = () =>
          view.locator("[data-room-chat]").evaluate((node) => {
            const timeline = node.querySelector("[data-chat-timeline]")!;
            const frame = node.getBoundingClientRect(),
              box = timeline.getBoundingClientRect(),
              first = (
                timeline.firstElementChild ?? timeline
              ).getBoundingClientRect();
            return {
              above: first.top - frame.top,
              below: frame.bottom - box.bottom,
              scroll: node.scrollHeight - node.clientHeight,
            };
          });
        const first = await gaps();
        if (first.scroll > 1 || Math.abs(first.below) > 1 || first.above < 100)
          throw new Error(
            `anchor ${tag}: the short chat is not at the foot: ${JSON.stringify(first)}`,
          );
        await view.screenshot({ path: join(out, `anchor-${tag}.png`) });
        shots.push(`anchor-${tag}.png`);
        // A new message: it comes in at the bottom, the others move up.
        const arrived = view.waitForFunction(
          () => document.querySelector("[data-chat-arrive]") !== null,
          undefined,
          { polling: "raf" },
        );
        line++;
        await short(
          `Revisar o texto da página e testar o checkout (${line}).`,
          bruno,
        );
        await arrived;
        await view.waitForTimeout(120);
        await view.screenshot({ path: join(out, `anchor-mid-${tag}.png`) });
        shots.push(`anchor-mid-${tag}.png`);
        await view.locator("[data-chat-arrive]").waitFor({ state: "detached" });
        await view.waitForTimeout(150);
        const after = await gaps();
        if (
          Math.abs(after.below) > 1 ||
          (after.scroll <= 1 && after.above >= first.above)
        )
          throw new Error(
            `anchor ${tag}: the new message did not come in at the foot: ${JSON.stringify(after)}`,
          );
        await view.screenshot({ path: join(out, `anchor-after-${tag}.png`) });
        shots.push(`anchor-after-${tag}.png`);
        if (!phone && scheme === "light") {
          // A link to a message in a chat that overflows (the column scroller must not break the jump): the chat
          // scrolls to it and centers it, not the bottom. A room of its own, so the short room stays short.
          const { id: longRoom } = await post("/api/books", {
            title: "Conversa longa",
          });
          for (let i = 1; i <= 40; i++)
            await post(`/api/books/${longRoom}/post`, {
              text: `Mensagem ${i} de uma conversa que enche o chat.`,
              thread: "main",
            });
          await view.goto(`${base}/b/${longRoom}`, {
            waitUntil: "networkidle",
          });
          const target = await view
            .locator("[data-chat-message]", {
              hasText: "Mensagem 15 de uma conversa",
            })
            .first()
            .evaluate((node) => node.closest("[id^=m]")?.id ?? node.id);
          await view.goto(`${base}/b/${longRoom}#${target}`, {
            waitUntil: "networkidle",
          });
          await view.waitForTimeout(1500);
          const landed = await view
            .locator("[data-room-chat]")
            .evaluate((node, id) => {
              const message = node.querySelector(`#${id}`)!;
              const frame = node.getBoundingClientRect(),
                box = message.getBoundingClientRect();
              return {
                overflow: node.scrollHeight - node.clientHeight,
                fromBottom:
                  node.scrollHeight - node.scrollTop - node.clientHeight,
                offset: Math.round(
                  box.top + box.height / 2 - (frame.top + frame.height / 2),
                ),
              };
            }, target);
          if (
            landed.overflow < 400 ||
            landed.fromBottom < 100 ||
            Math.abs(landed.offset) > 48
          )
            throw new Error(
              `anchor: the link does not land on the message: ${JSON.stringify(landed)}`,
            );
          await view.screenshot({ path: join(out, `anchor-link-${tag}.png`) });
          shots.push(`anchor-link-${tag}.png`);
        }
        await context.close();
        const recorded = await view.video()?.path();
        if (recorded) {
          await cp(recorded, join(out, `anchor-${tag}.webm`));
          videos.push(`anchor-${tag}.webm`);
        }
      }
    await rm(join(out, "anchor-video"), { recursive: true, force: true });
  }
  if (flag("marks")) {
    // Markdown shortcuts in the composer (Pedro): the keys write the marks, and a person's message renders them.
    const field = desk.locator("textarea").first();
    const shortcut = async (
      text: string,
      select: [number, number],
      keys: string,
      shown: string,
    ) => {
      await field.click();
      await field.fill(text);
      await field.evaluate(
        (node: HTMLTextAreaElement, [from, to]) =>
          node.setSelectionRange(from, to),
        select,
      );
      await desk.keyboard.press(keys);
      await desk.keyboard.press("Enter");
      await desk.locator(`[data-chat-message] ${shown}`).last().waitFor();
    };
    await shortcut("Status do projeto", [0, 6], "ControlOrMeta+b", "strong");
    await shortcut("Prazo de entrega", [9, 16], "ControlOrMeta+u", "u");
    await shortcut(
      "Veja www.decocms.com",
      [5, 20],
      "ControlOrMeta+Shift+k",
      "a",
    );
    await shortcut("bun run check", [0, 13], "ControlOrMeta+Shift+e", "pre");
    await shortcut(
      "Uma citação de outra pessoa",
      [0, 27],
      "ControlOrMeta+Shift+Digit9",
      "blockquote",
    );
    await field.click();
    await field.fill(
      "Também _itálico_, ~~riscado~~ e `código`. Fica como texto: snake_case_nome, 2*3*4.",
    );
    await desk.keyboard.press("Enter");
    await desk.locator("[data-chat-message] del").last().waitFor();
    await desk.mouse.move(0, 0);
    await desk.waitForTimeout(400);
    await desk.screenshot({ path: join(out, "marks-1440.png") });
    shots.push("marks-1440.png");
    // Text selected in the field: the line with the shortcuts shows above it.
    await field.click();
    await field.fill("Selecione um texto para formatar");
    await field.evaluate((node: HTMLTextAreaElement) =>
      node.setSelectionRange(10, 15),
    );
    await field.dispatchEvent("select");
    await desk.locator("[data-format-hints]").waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "hints-1440.png") });
    shots.push("hints-1440.png");
    await field.fill("");
  }
  if (flag("settings")) {
    // Settings › Cloud agents: the section stays drawn while /api/me refreshes. The sandboxes read is stubbed, so the
    // page needs no freestyle account.
    for (const [width, height, tag] of [
      [1440, 900, "1440"],
      [390, 844, "390"],
    ] as const) {
      const page = await browser.newPage({
        viewport: { width, height },
        ...(width < 800 ? { isMobile: true, hasTouch: true } : {}),
      });
      await page.route("**/api/books/*/sandboxes", (route) =>
        route.request().method() === "GET"
          ? route.fulfill({
              json: { connected: false, claude: false, sandboxes: [] },
            })
          : route.fallback(),
      );
      await page.goto(`${base}/settings?room=${room}#cloud`, {
        waitUntil: "networkidle",
      });
      const section = page.locator("#cloud");
      // The cloud agents section, then a /api/me refresh: it must keep the same panel and the typed text.
      const field = page
        .locator("[data-sandboxes] input[type=password]")
        .first();
      await field.waitFor();
      await field.fill("texto de teste");
      await page.evaluate(() => {
        const panel = document.querySelector("[data-sandboxes]");
        (window as unknown as { panel: Element | null }).panel = panel;
      });
      // Opening a room in another tab makes this page read /api/me again.
      const refreshed = page.waitForRequest(
        (request) => new URL(request.url()).pathname === "/api/me",
      );
      const other = await browser.newPage();
      await other.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      await refreshed;
      await page.waitForTimeout(1500);
      await other.close();
      const kept = await page.evaluate(
        () =>
          (window as unknown as { panel: Element | null }).panel ===
          document.querySelector("[data-sandboxes]"),
      );
      if (!kept || (await field.inputValue()) !== "texto de teste")
        throw new Error("the cloud agents panel was drawn again");
      await field.fill("");
      await field.blur();
      await section.evaluate((node) => {
        node.scrollIntoView({ block: "start" });
        let box = node.parentElement;
        while (box && box.scrollHeight <= box.clientHeight)
          box = box.parentElement;
        (box ?? document.scrollingElement)?.scrollBy(0, -72);
      });
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, `cloud-${tag}.png`) });
      shots.push(`cloud-${tag}.png`);
      await page.close();
    }
  }
  if (flag("link")) {
    // A copied link to an old message (Gimenes #4843): more than one window of messages after it, then the link opens
    // in a new tab. The view must show that message, not the bottom of the room.
    const id = await desk
      .locator("[data-chat-message]", { hasText: "Primeira mensagem curta" })
      .first()
      .evaluate((node) => node.closest("[id^=m]")?.id ?? node.id);
    for (let i = 1; i <= 80; i++) await send(desk, `Mensagem de teste ${i}.`);
    const tab = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await tab.goto(`${base}/b/${room}#${id}`, { waitUntil: "networkidle" });
    await tab.waitForTimeout(1500);
    await tab.screenshot({ path: join(out, "link-1440.png") });
    shots.push("link-1440.png");
  }
  if (flag("dm")) {
    // A colleague (Gimenes #5006): an account on the test email's domain, with no room shared, shows in "Nova
    // mensagem" with "pelo seu e-mail". Local D1 only.
    const domain =
      ((await me.clone().json()) as { email: string }).email.split("@")[1] ??
      "";
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('colega@${domain}', 'Colega de Teste')`}`.quiet();
    const home = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await home.goto(`${base}/`, { waitUntil: "networkidle" });
    await home.locator("[data-home-new]").first().click();
    await home.locator(`[data-contact="colega@${domain}"]`).waitFor();
    await home.waitForTimeout(300);
    await home.screenshot({ path: join(out, "dm-390.png") });
    shots.push("dm-390.png");
  }
  if (flag("group")) {
    // A private group conversation from "Nova mensagem" (Thales, thread e4f77560): two colleagues added as chips with
    // their row's +, then "Criar grupo com 2 pessoas" makes a group room with both as members, listed in "Conversas"
    // with the DMs. Local D1 only.
    const domain =
      ((await me.clone().json()) as { email: string }).email.split("@")[1] ??
      "";
    const people = [`bia@${domain}`, `caio@${domain}`];
    for (const [email, name] of [
      [people[0], "Bia Lima"],
      [people[1], "Caio Reis"],
    ])
      await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${email}', '${name}')`}`.quiet();
    const pickTwo = async (page: Page, file: string) => {
      for (const email of people) {
        await page.locator(`[data-add-to-group="${email}"]`).click();
        await page.locator(`[data-picked="${email}"]`).waitFor();
      }
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    const desk = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await desk.goto(`${base}/`, { waitUntil: "networkidle" });
    await desk.locator("[data-new-message]").first().click();
    await desk.locator(`[data-add-to-group="${people[0]}"]`).waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "group-list-1440.png") });
    shots.push("group-list-1440.png");
    await desk.locator(`[data-add-to-group="${people[0]}"]`).click();
    await desk.locator(`[data-picked="${people[0]}"]`).waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "group-one-1440.png") });
    shots.push("group-one-1440.png");
    await desk.locator(`[data-add-to-group="${people[1]}"]`).click();
    await desk.locator(`[data-picked="${people[1]}"]`).waitFor();
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "group-pick-1440.png") });
    shots.push("group-pick-1440.png");
    await desk.locator("[data-new-message-confirm]").click();
    await desk.waitForURL(/\/b\/[0-9a-f]{12}/);
    const id = new URL(desk.url()).pathname.split("/")[2] ?? "";
    const members =
      await $`bunx wrangler d1 execute chat --local --json --command ${`SELECT email FROM members WHERE book_id = '${id}'`}`.text();
    for (const email of people)
      if (!members.includes(email))
        throw new Error(`group: ${email} is not in the new room`);
    // An open group has a DM's UI (Thales, "o chat em grupo deve aparecer na mesma UI de DMs"): the DM list as its
    // sidebar with the group's row current, the group's faces in the bar, and no Doc, no Equipe and no room document
    // column (section[data-room-document]), as in a DM (Thales, after #1098).
    const docColumn = async (page: Page) =>
      page.locator("section[data-room-document]:visible").count();
    await desk
      .locator(`[data-dm-nav] [data-group="${id}"] [aria-current]`)
      .waitFor();
    await desk.locator("[data-header-title] [data-group-avatar]").waitFor();
    await send(desk, "Oi, grupo!");
    await desk.waitForTimeout(800);
    if (await desk.locator('[data-room-pane-button="people"]').count())
      throw new Error("group: its bar has Equipe, a DM's has none");
    if (await desk.locator("[data-room-invite-button]").count())
      throw new Error(
        'group: its bar has "Convidar pessoas", a DM\'s has none',
      );
    if (await desk.locator('[data-room-pane-button="doc"]').count())
      throw new Error("group: its bar has a Doc, a DM's has none");
    if (await docColumn(desk))
      throw new Error("group: it shows the room document column");
    await desk.screenshot({ path: join(out, "group-room-1440.png") });
    shots.push("group-room-1440.png");
    // From a room with its document column open, the group still opens without it.
    await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await desk.locator("section[data-room-document]:visible").waitFor();
    await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await desk.locator("[data-header-title] [data-group-avatar]").waitFor();
    await desk.waitForTimeout(600);
    if (await docColumn(desk))
      throw new Error("group: it shows the room document column after a room");
    // One click on a person still opens the DM at once (Thales, PR 1094).
    await desk.goto(`${base}/`, { waitUntil: "networkidle" });
    await desk.locator("[data-new-message]").first().click();
    await desk.locator(`[data-contact="${people[0]}"]`).click();
    await desk.waitForURL(/\/b\/dm[0-9a-f]{20}/);
    const dmPath = new URL(desk.url()).pathname;
    // The DM next to the group: the same UI.
    await send(desk, "Oi, Bia!");
    await desk.waitForTimeout(800);
    await desk.screenshot({ path: join(out, "group-dm-1440.png") });
    shots.push("group-dm-1440.png");
    // The group is in "Conversas" with the DMs (Thales, PR 1094): its row, with the members' faces, and not on the
    // rail with the rooms.
    await desk.goto(`${base}/`, { waitUntil: "networkidle" });
    const groupRow = desk.locator(`[data-dm-nav] [data-group="${id}"]`);
    await groupRow.waitFor();
    if (!(await groupRow.locator("[data-group-avatar]").count()))
      throw new Error("group: its row in Conversas has no group face");
    if (await desk.locator(`a[href="/b/${id}"]:not([data-dm-nav] a)`).count())
      throw new Error("group: it is also listed with the rooms");
    await desk.mouse.move(0, 0);
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, "group-conversas-1440.png") });
    shots.push("group-conversas-1440.png");
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await phone.goto(`${base}/`, { waitUntil: "networkidle" });
    await phone.locator("[data-home-new]").first().click();
    await phone.locator("[data-new-message-sheet]").waitFor();
    await pickTwo(phone, "group-pick-390.png");
    // The phone's Conversas is its Chats list (rooms and DMs together): the group's row has the group face.
    await phone.goto(`${base}/`, { waitUntil: "networkidle" });
    await phone
      .locator(`[data-home-chats] a[href="/b/${id}"] [data-group-avatar]`)
      .waitFor();
    await phone.waitForTimeout(400);
    await phone.screenshot({ path: join(out, "group-conversas-390.png") });
    shots.push("group-conversas-390.png");
    // The open group on a phone: a DM's bar (the group's faces, the members' names under its title), and the DM.
    await phone.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await phone.locator("[data-phone-title] [data-group-avatar]").waitFor();
    await phone.waitForTimeout(400);
    if (await docColumn(phone))
      throw new Error("group: the phone shows the room document column");
    if (await phone.locator('[data-room-pane-button="people"]:visible').count())
      throw new Error("group: the phone's bar has Equipe, a DM's has none");
    if (await phone.locator("[data-room-invite-button]:visible").count())
      throw new Error('group: the phone\'s bar has "Convidar pessoas"');
    await phone.screenshot({ path: join(out, "group-room-390.png") });
    shots.push("group-room-390.png");
    await phone.goto(`${base}${dmPath}`, { waitUntil: "networkidle" });
    await phone.waitForTimeout(600);
    await phone.screenshot({ path: join(out, "group-dm-390.png") });
    shots.push("group-dm-390.png");
  }
  if (flag("people")) {
    // The email under each name (Gui #7256): a colleague with a name in the room's People, and in a DM with them the
    // email under their name in the home's list. Local D1 only.
    const email = ((await me.clone().json()) as { email: string }).email;
    const colega = `colega@${email.split("@")[1]}`;
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colega}', 'Colega de Teste'); INSERT OR IGNORE INTO members (book_id, email) VALUES ('${room}', '${colega}')`}`.quiet();
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await page
      .getByRole("button", { name: /^(Team|Equipe)$/ })
      .first()
      .click();
    const row = page.locator("[data-person-email]", { hasText: colega });
    await row.waitFor();
    await page.screenshot({ path: join(out, "people-email-1440.png") });
    shots.push("people-email-1440.png");
    const secret = (await Bun.file(".dev.vars").text()).match(
      /^SESSION_SECRET=["']?([^"'\n]+)/m,
    )?.[1];
    if (!secret) throw new Error("people: SESSION_SECRET is not in .dev.vars");
    const dm = await dmId({ SESSION_SECRET: secret } as never, email, colega);
    await page.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
    await send(page, "Oi! Mensagem de teste na DM.");
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    await page
      .locator(`[data-dm="${dm}"]`, { hasText: colega })
      .first()
      .waitFor();
    await page.screenshot({ path: join(out, "dm-email-1440.png") });
    shots.push("dm-email-1440.png");
    await page.close();
  }
  if (flag("team")) {
    // Equipe (Pamela, mock v3): one row per person, their agents as marks on the right (green listening, amber working,
    // gray off), the email on hover, you first with "você" and only "Conectar agent" under you. No switch in the tab.
    // A click on your row opens your agents with their switches (popover; bottom sheet on a phone, mock v4).
    // Then the hover card of a colleague's agent, and "Conectar agent" (a bottom sheet on a phone) with its three ways
    // and "Fila e status" (this room's own messages are the queue). Light and dark, 1440 and 390 px. The room's agents
    // answer is faked (test data only).
    // Design "B" (mock equipe-marcas-v3): one chip per person (the lead agent, its dot, "+N"), a hover card "Agents de
    // <Nome> · N" (a bottom sheet on a phone), a person with five agents, plan usage on your own agents, the remove
    // button on a row's hover, and ⋮ on a phone.
    const email = ((await me.clone().json()) as { email: string }).email;
    const colega = `colega@${email.split("@")[1]}`;
    const cinco = `cinco@${email.split("@")[1]}`;
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colega}', 'Colega de Teste'), ('${cinco}', 'Bruna Teste'); INSERT OR IGNORE INTO members (book_id, email) VALUES ('${room}', '${colega}'), ('${room}', '${cinco}')`}`.quiet();
    const now = Date.now();
    const machine = "m_" + "b".repeat(32);
    const sec = Math.round(now / 1000);
    // Your plan's usage (test numbers): 5 hours 3 h in, a week 2.5 days in.
    const usage = (five: number, week: number) => ({
      five_hour: { pct: five, resets_at: sec + 2 * 3600 },
      seven_day: { pct: week, resets_at: sec + Math.round(4.5 * 86400) },
      at: now,
      account: { email, plan: "max" },
    });
    const process = (
      id: string,
      who: string,
      name: string,
      of: string | null,
      model = "claude-opus-5-5",
      on = true,
    ) => ({
      email: who,
      who: model,
      repo: null,
      seen_at: on ? now : now - 5 * 60_000,
      listening: on,
      all_rooms: false,
      context: { tokens: 36_000, window: 200_000, at: now, limits: null },
      id,
      client: "claude-code",
      machine: who === email ? machine : null,
      agent: of,
      delivery: on,
      room: null,
      role: null,
      name,
    });
    for (const [width, height, size] of [
      [1440, 900, "1440"],
      [390, 844, "390"],
    ] as const)
      for (const scheme of ["light", "dark"] as const) {
        const tag = `${size}-${scheme}`;
        const page = await browser.newPage({
          viewport: { width, height },
          colorScheme: scheme,
        });
        await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
          const response = await route.fetch();
          const data = (await response.json()) as Record<string, unknown>;
          await route.fulfill({
            response,
            json: {
              ...data,
              callable: undefined,
              agents: [
                process("s_" + "5".repeat(32), email, "claude", "a_team1"),
                process("s_" + "6".repeat(32), colega, "claude", null),
                process(
                  "s_" + "7".repeat(32),
                  colega,
                  "codex",
                  null,
                  "gpt-5.1-codex",
                  false,
                ),
                process("s_" + "8".repeat(32), cinco, "claude", null),
                process(
                  "s_" + "9".repeat(32),
                  cinco,
                  "codex",
                  null,
                  "gpt-5.1-codex",
                ),
                process("s_" + "a".repeat(32), cinco, "claude-api", null),
                process(
                  "s_" + "c".repeat(32),
                  cinco,
                  "codex-ci",
                  null,
                  "gpt-5.1-codex",
                ),
                process(
                  "s_" + "d".repeat(32),
                  cinco,
                  "claude-docs",
                  null,
                  "claude-sonnet-5",
                ),
              ],
              machines: [
                {
                  id: machine,
                  name: "testmac",
                  kind: "herdr-app",
                  online: true,
                  seen_at: now,
                  on: true,
                  kinds: { claude: "2.1.332", codex: "0.50.0" },
                },
              ],
              mine: [
                {
                  id: "a_team1",
                  name: "claude",
                  kind: "claude",
                  machine,
                  machine_name: "testmac",
                  managed: true,
                  online: true,
                  on: true,
                  listening: true,
                  working: true,
                  process: "s_" + "5".repeat(32),
                  usage: usage(64, 38),
                },
                {
                  id: "a_team2",
                  name: "codex",
                  kind: "codex",
                  machine,
                  machine_name: "testmac",
                  managed: true,
                  online: true,
                  on: false,
                  listening: false,
                  usage: { ...usage(22, 31), account: undefined },
                },
                // Three more of yours, so your own card shows five: one listening, two off.
                ...(
                  [
                    ["a_team3", "claude-api", "claude", true, 8, 12],
                    ["a_team4", "codex-ci", "codex", false, 0, 0],
                    ["a_team5", "claude-docs", "claude", false, 0, 54],
                  ] as const
                ).map(([id, name, kind, on, five, week]) => ({
                  id,
                  name,
                  kind,
                  machine,
                  machine_name: "testmac",
                  managed: true,
                  online: true,
                  on,
                  listening: on,
                  ...(kind === "claude" ? { usage: usage(five, week) } : {}),
                })),
              ],
            },
          });
        });
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        // A fresh computer opens the panel with the Doc only: Equipe is then in its "+".
        const people = page.locator('[data-room-pane-button="people"]:visible');
        if (size === "1440" && !(await people.count())) {
          await page.locator("[data-side-panel-add]").click();
          await page.locator('[data-side-panel-add-item="people"]').click();
        } else await people.click();
        const pane = page.locator("[data-pane-people]");
        const mine = pane.locator("[data-team-mine]");
        // One chip per person: the lead's mark and dot, "+N" for the rest.
        const ownChip = pane.locator(
          `[data-team-marks="${email}"] [data-team-chip][data-team-mark="working"][data-team-chip-more="4"]`,
        );
        await ownChip.waitFor();
        await pane
          .locator(
            `[data-team-marks="${colega}"] [data-team-chip][data-team-mark="listening"][data-team-chip-more="1"]`,
          )
          .waitFor();
        const theirs = pane.locator(
          `[data-team-marks="${cinco}"] [data-team-chip][data-team-mark="listening"][data-team-chip-more="4"]`,
        );
        await theirs.waitFor();
        if (
          (await pane
            .locator(`[data-team-marks="${email}"] [data-team-chip]`)
            .count()) !== 1
        )
          throw new Error("team: a person has more than one chip");
        if (!(await mine.locator("[data-agent-new]").isVisible()))
          throw new Error("team: no Conectar agent under your row");
        if (
          await pane
            .locator(
              '[role="switch"]:not([data-people-access] *), [data-team-more]',
            )
            .count()
        )
          throw new Error(
            "team: an agent switch or the old closed section is in Equipe",
          );
        if (
          await pane
            .locator("[data-agent-presence], [data-context-bar]")
            .count()
        )
          throw new Error("team: the old agent rows are in Equipe");
        await page.mouse.move(0, 0);
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, `team-${tag}.png`) });
        shots.push(`team-${tag}.png`);
        if (size === "1440") {
          // The five agents of Bruna: the lead open, four compact; no plan usage (not your agents).
          await theirs.hover();
          const card = page.locator("[data-hover-card]");
          await card.waitFor();
          for (const word of ["Bruna Teste", "@claude", "Claude Code", "18%"])
            if (!(await card.innerText()).includes(word))
              throw new Error(`team: the hover card has no "${word}"`);
          if ((await card.locator("[data-team-agent]").count()) !== 4)
            throw new Error("team: the card does not list four compact agents");
          if (await card.locator("[data-agent-usage]").count())
            throw new Error("team: another person's agents show plan usage");
          await page.waitForTimeout(300);
          await page.screenshot({ path: join(out, `team-hover-${tag}.png`) });
          shots.push(`team-hover-${tag}.png`);
          await page.mouse.move(0, 0);
          await card.waitFor({ state: "detached" });
          // Your own chip: the lead with Uso (pace tick, projection), Contexto; codex compact with its mini bars.
          await ownChip.hover();
          await card.waitFor();
          if (!(await card.locator("[data-agent-usage-projection]").count()))
            throw new Error("team: your lead agent has no usage projection");
          if (!(await card.locator("[data-agent-usage-mini]").count()))
            throw new Error("team: your compact agent has no mini bars");
          if ((await card.innerText()).match(/Fazendo agora|Doing now/))
            throw new Error('team: the card still has "Fazendo agora"');
          await page.waitForTimeout(300);
          await page.screenshot({
            path: join(out, `team-hover-mine-${tag}.png`),
          });
          shots.push(`team-hover-mine-${tag}.png`);
          await page.mouse.move(0, 0);
          await card.waitFor({ state: "detached" });
          // Remove: a direct button on the row's hover, with its tooltip; never on your own row.
          if (
            await pane.locator(`[data-person="${email}"] [data-remove]`).count()
          )
            throw new Error("team: your own row has a remove button");
          const row = pane.locator(`[data-person="${colega}"]`);
          await row.hover();
          const remove = row.locator("[data-remove]");
          await remove.hover();
          await page.getByRole("tooltip").first().waitFor();
          await page.waitForTimeout(300);
          await page.screenshot({ path: join(out, `team-remove-${tag}.png`) });
          shots.push(`team-remove-${tag}.png`);
          await page.mouse.move(0, 0);
        } else {
          // A phone: a tap on the chip opens the same card as a bottom sheet; ⋮ has the row's two actions.
          await theirs.click();
          const sheet = page.locator(`[data-team-agents-sheet="${cinco}"]`);
          await sheet.waitFor();
          if ((await sheet.locator("[data-team-agent]").count()) !== 4)
            throw new Error(
              "team: the sheet does not list four compact agents",
            );
          await page.waitForTimeout(500);
          await page.screenshot({ path: join(out, `team-sheet-${tag}.png`) });
          shots.push(`team-sheet-${tag}.png`);
          await page.keyboard.press("Escape");
          await sheet.waitFor({ state: "detached" });
          await page.waitForTimeout(300);
          if (
            await pane
              .locator(`[data-person="${email}"] [data-person-menu]`)
              .count()
          )
            throw new Error("team: your own row has ⋮");
          await pane
            .locator(`[data-person="${colega}"] [data-person-menu]`)
            .click();
          const menu = page.locator(`[data-person-actions="${colega}"]`);
          await menu.waitFor();
          if ((await menu.getByRole("menuitem").count()) !== 2)
            throw new Error("team: ⋮ does not have its two actions");
          await page.waitForTimeout(300);
          await page.screenshot({ path: join(out, `team-menu-${tag}.png`) });
          shots.push(`team-menu-${tag}.png`);
          // Its trigger closes it: Escape would also close the pane on a phone.
          await pane
            .locator(`[data-person="${colega}"] [data-person-menu]`)
            .click({ force: true });
          await menu.waitFor({ state: "detached" });
        }
        // Your row opens your agents with their switches (mock v4): a popover at 1440, a bottom sheet at 390. The
        // hint on hover is short ("Seus agents" and a chevron); a phone shows only the chevron.
        const self = pane.locator(`[data-person="${email}"]`);
        if (size === "1440") {
          await self.hover();
          await self.locator('[data-self-agents="hint"]').waitFor();
          await page.waitForTimeout(200);
          await page.screenshot({
            path: join(out, `team-self-hover-${tag}.png`),
          });
          shots.push(`team-self-hover-${tag}.png`);
        } else if (
          !(await self.locator('[data-self-agents="chevron"]').isVisible())
        )
          throw new Error("team: your row has no chevron on a phone");
        await self.click({ position: { x: 4, y: 4 } });
        const panel = page.locator("[data-agent-mine]");
        await panel.waitFor();
        if ((await panel.locator('[role="switch"]').count()) !== 5)
          throw new Error(
            "team: your agents' panel does not have a switch for each agent",
          );
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(out, `team-self-${tag}.png`) });
        shots.push(`team-self-${tag}.png`);
        await page.keyboard.press("Escape");
        await panel.waitFor({ state: "detached" });
        await page.waitForTimeout(300);
        await mine.locator("[data-agent-new]").click();
        const wizard = page.locator("[data-agent-wizard]");
        await wizard.locator('[data-agent-setup="once"]').waitFor();
        for (const way of ["computer", "sandbox", "once"])
          if (!(await wizard.locator(`[data-agent-setup="${way}"]`).count()))
            throw new Error(`team: Conectar agent has no "${way}" way`);
        if (await wizard.locator("[data-agent-more]").count())
          throw new Error('team: Conectar agent still has "Outras formas"');
        await wizard.locator("[data-agent-queue-toggle]").waitFor();
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, `team-connect-${tag}.png`) });
        shots.push(`team-connect-${tag}.png`);
        await page.close();
      }
  }
  if (flag("agents-folder")) {
    // The repo folder of your agent on this computer (Viktor): only in the agent dialog that the pencil of its row in
    // "Seus agents" opens (name and folder), and in step 2 of "Adicionar agent". Nothing under the row. Every pencil
    // opens that dialog: a session opened by hand on this computer has the folder with a hint (no restart), an agent on
    // another computer has only its picture and name. The room's agents, the local runner (127.0.0.1:47321: GET /where,
    // GET /ping, POST /folder) and the browser's local network permission (not asked yet: "prompt") are faked, so no
    // runner runs. Test data and paths only. Only at 1440 px: a phone has no runner and no sidebar foot.
    const me = (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email;
    const runner = "http://127.0.0.1:47321";
    const home = "/Users/voce";
    const mac = "m_" + "a".repeat(32),
      far = "m_" + "b".repeat(32),
      agent = "a_folder",
      hand = "a_hand",
      remote = "a_remote",
      proc = "s_" + "f".repeat(32);
    for (const scheme of ["light", "dark"] as const) {
      const tag = `${scheme}-1440`;
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        colorScheme: scheme,
      });
      const page = await context.newPage();
      // Not asked yet (web/features/agents/runner.ts localNetworkPermission): the app reads the runner only when the
      // dialog opens (`ask`), the request that makes Chrome show its prompt. Never on page load.
      await page.addInitScript(() => {
        const permissions = navigator.permissions;
        const query = permissions.query.bind(permissions);
        Reflect.set(permissions, "query", (descriptor: { name: string }) =>
          descriptor.name === "local-network-access"
            ? Promise.resolve({ state: "prompt" })
            : query(descriptor as PermissionDescriptor),
        );
      });
      const now = Date.now();
      const own = (
        id: string,
        name: string,
        kind: string,
        listening: boolean,
        where: { machine: string; name: string; managed: boolean } = {
          machine: mac,
          name: "MacBook de teste",
          managed: true,
        },
      ) => ({
        id,
        name,
        kind,
        machine: where.machine,
        machine_name: where.name,
        managed: where.managed,
        online: true,
        on: true,
        listening,
        ...(listening ? { process: proc } : {}),
      });
      let added: ReturnType<typeof own> | null = null;
      /** The runner's and the server's writes, in order. */
      const calls: string[] = [];
      await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
        const response = await route.fetch();
        const data = (await response.json()) as Record<string, unknown>;
        await route.fulfill({
          response,
          json: {
            ...data,
            claude_on: true,
            callable: undefined,
            agents: [
              {
                email: me,
                who: "claude-opus-5-5",
                repo: null,
                seen_at: now,
                listening: true,
                all_rooms: false,
                context: null,
                id: proc,
                client: "claude-code",
                machine: mac,
                agent,
                delivery: true,
                room: null,
                role: null,
                name: "claude",
              },
            ],
            machines: [
              {
                id: mac,
                name: "MacBook de teste",
                kind: "herdr-app",
                online: true,
                seen_at: now,
                on: true,
                kinds: { claude: "2.1.4", codex: "0.71.0" },
              },
            ],
            mine: [
              own(agent, "claude", "claude", true),
              // A session opened by hand in a terminal on this computer.
              own(hand, "terminal", "claude", true, {
                machine: mac,
                name: "MacBook de teste",
                managed: false,
              }),
              // An agent on another computer.
              own(remote, "escritorio", "codex", true, {
                machine: far,
                name: "Mac mini de teste",
                managed: true,
              }),
              ...(added ? [added] : []),
            ],
          },
        });
      });
      await page.route(/\/api\/books\/[^/]+\/room-agents$/, async (route) => {
        const body = route.request().postDataJSON() as {
          name: string;
          kind: string;
        };
        calls.push(`add:${body.name}`);
        added = own("a_new", body.name, body.kind, false);
        await route.fulfill({
          json: { ok: true, id: "a_new", name: body.name },
        });
      });
      let saved = false,
        /** GET /where calls since the last page load. */
        reads = 0;
      const cors = {
        "access-control-allow-origin": base,
        "access-control-allow-private-network": "true",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type",
      };
      await page.route(`${runner}/**`, async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (request.method() === "OPTIONS")
          return route.fulfill({ status: 204, headers: cors });
        if (path === "/ping")
          return route.fulfill({
            headers: cors,
            json: { ok: true, rooms: [] },
          });
        if (path === "/where") reads++;
        if (path === "/where")
          return route.fulfill({
            headers: cors,
            json: saved
              ? {
                  folder: `${home}/Projects/meu-repo`,
                  home,
                  how: "used",
                  suggestions: [],
                  machine: mac,
                }
              : {
                  folder: `${home}/Projects/minha-sala`,
                  home,
                  how: "slug",
                  suggestions: [
                    `${home}/Projects/meu-repo`,
                    `${home}/conductor/workspaces/meu-repo/lisboa`,
                  ],
                  machine: mac,
                },
          });
        if (path === "/folder" && request.method() === "POST") {
          const body = request.postDataJSON() as {
            path: string;
            restart?: boolean;
          };
          calls.push(`folder:${body.path}${body.restart ? ":restart" : ""}`);
          if (!body.path.startsWith("~/") && !body.path.startsWith(home))
            return route.fulfill({
              status: 400,
              headers: cors,
              json: { error: "outside" },
            });
          saved = true;
          return route.fulfill({
            headers: cors,
            json: {
              folder: `${home}/Projects/meu-repo`,
              how: "used",
              running: true,
              restarting: body.restart === true,
            },
          });
        }
        return route.fulfill({
          status: 404,
          headers: cors,
          json: { error: "not found" },
        });
      });
      const foot = page.locator("[data-agent-footer]:visible");
      const wizard = page.locator("[data-agent-wizard]");
      const edit = wizard.locator("[data-agent-edit-form]");
      // Idempotent: load the room, then open "Seus agents" only when it is closed (a click on an open one closes it).
      const open = async () => {
        reads = 0;
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        const summary = foot.locator("[data-agent-summary]");
        await summary.waitFor({ timeout: 15_000 });
        if (
          (await foot
            .locator('[data-agent-foot="here"]')
            .getAttribute("data-agent-open")) !== "true"
        )
          await summary.click();
        await foot.locator(`[data-agent="${agent}"]`).waitFor();
      };
      const shot = async (step: string) => {
        await page.waitForTimeout(450);
        await page.screenshot({
          path: join(out, `agents-folder-${step}-${tag}.png`),
        });
        shots.push(`agents-folder-${step}-${tag}.png`);
      };
      const shows = async (where: Locator, selector: string, what: string) => {
        try {
          await where.locator(selector).first().waitFor({ timeout: 15_000 });
        } catch {
          throw new Error(`agents-folder (${tag}): ${what} does not show`);
        }
      };
      const none = async (where: Locator, selector: string, what: string) => {
        if (await where.locator(selector).count())
          throw new Error(`agents-folder (${tag}): ${what}`);
      };
      await open();
      // The permission was not asked yet: the page load does not read the runner (no prompt on load).
      if (reads)
        throw new Error(
          `agents-folder (${tag}): the runner was read on page load before a grant`,
        );
      // (1) Nothing under the row: the folder is only in the dialog of the row's pencil (Viktor). Equipe has none.
      await none(
        page.locator("[data-agent-footer], [data-agents]"),
        "[data-agent-folder], [data-folder-field]",
        "a folder shows outside the dialog",
      );
      const pencil = foot.locator(`[data-agent-edit="${agent}"]`);
      await foot.locator(`[data-agent="${agent}"]`).hover();
      await pencil.waitFor();
      await shot("row");
      // (2) The pencil opens the dialog: the name and the current folder (empty, no repo), the warning and two chips.
      await pencil.click();
      await shows(wizard, "[data-agent-edit-form]", "the edit dialog");
      await none(
        wizard,
        "[data-agent-wizard-step]",
        "the edit dialog has steps",
      );
      assert.equal(
        await edit.locator("[data-agent-edit-name]").inputValue(),
        "claude",
        `agents-folder (${tag}): the name is filled`,
      );
      const field = edit.locator("[data-agent-add-folder] input");
      assert.equal(
        await field.inputValue(),
        "~/Projects/minha-sala",
        `agents-folder (${tag}): the folder is filled with the current one`,
      );
      await shows(edit, "[data-folder-warning]", "the empty-folder warning");
      assert.equal(
        await edit.locator("[data-folder-suggestion]").count(),
        2,
        `agents-folder (${tag}): two suggestions`,
      );
      await shot("edit");
      // (3) A folder outside home: the runner refuses it, the error shows in the dialog.
      await field.fill("/tmp/fora");
      await edit.locator("[data-agent-edit-save]").click();
      await shows(
        edit,
        "[data-folder-error]",
        "the error for a folder outside home",
      );
      await shot("error");
      // (4) A suggestion fills the field; Save saves it while the agent runs in another folder: the dialog stays, with
      // "Restart in this folder".
      await edit.locator("[data-folder-suggestion]").first().click();
      assert.equal(
        await field.inputValue(),
        "~/Projects/meu-repo",
        `agents-folder (${tag}): the suggestion fills the field`,
      );
      await edit.locator("[data-agent-edit-save]").click();
      await shows(edit, "[data-folder-restart]", "Restart in this folder");
      await none(
        edit,
        "[data-folder-warning]",
        "the warning stays after the save",
      );
      await shot("running");
      calls.length = 0;
      await edit.locator("[data-folder-restart]").click();
      await wizard.waitFor({ state: "detached" });
      assert.deepEqual(
        calls,
        ["folder:/Users/voce/Projects/meu-repo:restart"],
        `agents-folder (${tag}): the restart asks the runner to reopen the agent`,
      );
      // (5) A session opened by hand on this computer: its pencil opens the same dialog, with the folder and a hint in
      // place of "Restart in this folder" (the runner did not open it).
      saved = false;
      await open();
      const editOf = async (id: string) => {
        await foot.locator(`[data-agent="${id}"]`).hover();
        await foot.locator(`[data-agent-edit="${id}"]`).click();
        await shows(
          wizard,
          `[data-agent-edit-form="${id}"]`,
          `the dialog of ${id}`,
        );
      };
      await editOf(hand);
      await shows(
        edit,
        '[data-folder-hint="hand"]',
        "the hint of a session opened by hand",
      );
      assert.equal(
        await edit.locator("[data-agent-add-folder] input").inputValue(),
        "~/Projects/minha-sala",
        `agents-folder (${tag}): the hand-opened agent's folder is filled`,
      );
      await none(
        edit,
        "[data-folder-restart]",
        "a hand-opened agent offers a restart",
      );
      await shot("edit-hand");
      await page.keyboard.press("Escape");
      await wizard.waitFor({ state: "detached" });
      // (6) An agent on another computer: the dialog has its picture and name, and no folder.
      await editOf(remote);
      assert.equal(
        await edit.locator("[data-agent-edit-name]").inputValue(),
        "escritorio",
        `agents-folder (${tag}): the remote agent's name is filled`,
      );
      await shows(
        edit,
        "[data-agent-picture]",
        "the picture of the remote agent",
      );
      await none(
        edit,
        "[data-agent-add-folder]",
        "a folder shows for an agent on another computer",
      );
      await shot("edit-remote");
      await page.keyboard.press("Escape");
      await wizard.waitFor({ state: "detached" });
      // (7) "Adicionar agent" on this computer, with the room still in an empty folder: step 2 has the folder, filled
      // with the first suggestion. Adicionar saves it on the runner first, then adds the agent.
      saved = false;
      calls.length = 0;
      await open();
      await foot.locator("[data-agent-new]").click();
      await wizard
        .locator(
          `[data-agent-wizard-machine="${mac}"] [data-agent-wizard-kind="codex"]`,
        )
        .click();
      const add = wizard.locator("[data-agent-add-folder]");
      await shows(
        wizard,
        "[data-agent-add-folder] input",
        "the folder in step 2",
      );
      assert.equal(
        await add.locator("input").inputValue(),
        "~/Projects/meu-repo",
        `agents-folder (${tag}): step 2 starts with the first suggestion`,
      );
      await shot("add");
      await wizard.locator("[data-agent-add-save]").click();
      await wizard.waitFor({ state: "detached" });
      assert.deepEqual(
        calls,
        ["folder:~/Projects/meu-repo", "add:codex"],
        `agents-folder (${tag}): the folder is saved before the agent is added`,
      );
      await context.close();
    }
  }
  if (flag("threads")) {
    // The sidebar's tabs Mine, Open and Done (Viktor): one room with threads of each kind, one where none is yours and
    // none is done. Each tab at 1440 px. Phones have no threads drawer (Gimenes, df22340d msg 3135).
    const domain =
      ((await me.clone().json()) as { email: string }).email.split("@")[1] ??
      "";
    const colleague = `bia@${domain}`;
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
    const full = await threadRoom(
      "Sala com threads",
      [
        { id: "a0000001", title: "Revisar o fluxo de cadastro", pinned: true },
        {
          id: "a0000002",
          title: "Atualizar a página de preços",
          theirs: true,
          status: "doing",
        },
        { id: "a0000003", title: "Preparar a demo de sexta", status: "doing" },
        {
          id: "a0000004",
          title: "Escrever o guia de onboarding",
          theirs: true,
        },
        {
          id: "a0000005",
          title: "Corrigir o upload de imagens",
          status: "review",
        },
        { id: "a0000006", title: "Configurar o domínio de teste", done: true },
        {
          id: "a0000007",
          title: "Migrar os testes antigos",
          theirs: true,
          done: true,
        },
      ],
      desk,
      colleague,
    );
    const none = await threadRoom(
      "Sala sem threads suas",
      [
        {
          id: "b0000001",
          title: "Atualizar a página de preços",
          theirs: true,
          status: "doing",
        },
      ],
      desk,
      colleague,
    );
    for (const [id, tabs] of [
      [full, ["mine", "open", "done"]],
      [none, ["mine", "done"]],
    ] as const) {
      const empty = id === none ? "-empty" : "";
      await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
      for (const tab of tabs) {
        await desk.locator(`[data-threads-tab=${tab}]`).click();
        await desk.mouse.move(0, 0);
        await desk.waitForTimeout(400);
        await desk.screenshot({
          path: join(out, `threads-${tab}${empty}-1440.png`),
        });
        shots.push(`threads-${tab}${empty}-1440.png`);
      }
    }
  }
  if (flag("resume")) {
    // Coming back to a room, and your last threads (Viktor), at 1440 and 390 px, with a video of each. Six threads
    // (A to F) from six messages, E pinned. Thread A holds a link to "Outra sala de teste" (a phone leaves a thread
    // only to the room's main or by a link), and that room holds a link to thread B and one to that message in A.
    // Then, in a new tab: open A, leave, come back (a computer reopens A, Viktor 2026-12-21; a phone opens the room's
    // main with its threads list, Gimenes msgs 4047, 4096); open B and C, A again, then D. The sidebar keeps one order through all of it: the pinned E,
    // then newest made first, F D C B A (Gimenes #5603). Follow the two links (they go where they say, not to the
    // thread you left); click the room you are in (main). Each step fails the run when the app does something else.
    const other = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title: "Outra sala de teste" }),
    });
    if (!other.ok) throw new Error(`create room: ${other.status}`);
    const { id: second } = (await other.json()) as { id: string };
    /** A message whose link becomes a chip: wait for the words before the ":". */
    const post = async (text: string) => {
      const editor = desk.locator('[contenteditable="true"], textarea').first();
      await editor.click();
      await editor.fill(text);
      await desk.keyboard.press("Enter");
      await desk
        .locator("[data-chat-message]", { hasText: text.split(":")[0]! })
        .first()
        .waitFor();
    };
    const away = `Link da outra sala: ${base}/b/${second}`;
    const subjects = ["A", "B", "C", "D", "E", "F"].map(
      (s) => `Assunto ${s} de teste`,
    );
    for (const subject of subjects) await send(desk, `${subject}.`);
    const threads: string[] = [];
    let quoted = "";
    for (const subject of subjects) {
      await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      const message = desk
        .locator("[data-chat-message]", { hasText: subject })
        .first();
      await message.hover();
      await act(message, "data-start-thread");
      await desk.waitForURL(/[?&]t=/);
      threads.push(new URL(desk.url()).searchParams.get("t")!);
      if (threads.length > 1) continue;
      await post(away);
      quoted = await desk
        .locator("[data-chat-message]", { hasText: "Link da outra sala" })
        .first()
        .evaluate((node) => node.closest("[id^=m]")?.id ?? node.id);
    }
    const [a, b, c, d, e, f] = threads as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    await desk.locator(`[data-epic-thread="${e}"]`).click();
    await desk.waitForURL(new RegExp(`[?&]t=${e}`));
    await desk.locator("[data-epic-status]").click();
    await desk.locator(`[data-epic-pin="${e}"]`).click();
    await desk.locator(`[data-epic="${e}"] [data-epic-pinned]`).waitFor();
    await desk.goto(`${base}/b/${second}`, { waitUntil: "networkidle" });
    const links = {
      thread: `Link da thread B: ${base}/b/${room}?t=${b}`,
      message: `Link da mensagem: ${base}/b/${room}?t=${a}#${quoted}`,
    };
    for (const text of Object.values(links)) await post(text);

    // At 1440 px only: the order is the room sidebar's, and phones have no threads drawer (Gimenes, df22340d msg 3135).
    for (const width of [1440]) {
      const phone = (width as number) === 390;
      const context = await browser.newContext({
        viewport: phone
          ? { width: 390, height: 844 }
          : { width: 1440, height: 900 },
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
        recordVideo: {
          dir: join(out, "video"),
          size: phone
            ? { width: 390, height: 844 }
            : { width: 1440, height: 900 },
        },
      });
      const page = await context.newPage();
      const shot = async (step: string) => {
        await page.mouse.move(0, 0);
        await page.waitForTimeout(500);
        const file = `resume-${step}-${width}.png`;
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      };
      /** Waits until the app shows that room and thread ("main" when the address has no thread). */
      const at = (id: string, thread = "main", hash?: string) =>
        page.waitForURL(
          (url) =>
            url.pathname === `/b/${id}` &&
            (url.searchParams.get("t") ?? "main") === thread &&
            (hash === undefined || url.hash === hash),
        );
      const drawer = async () => {
        const rows = page.locator("[data-room-sidebar] [data-epic-thread]");
        if (!phone || (await rows.first().isVisible())) return;
        await page.locator("[data-phone-thread]").click();
        await page
          .locator("[data-room-sidebar] [data-epic-thread]")
          .first()
          .waitFor();
        await page.waitForTimeout(400);
      };
      const openThread = async (id: string) => {
        await drawer();
        await page.locator(`[data-epic-thread="${id}"]`).click();
        await at(room, id);
        await page.waitForTimeout(500);
      };
      const order = () =>
        page
          .locator("[data-epic-thread]")
          .evaluateAll((rows) =>
            rows.map((row) => row.getAttribute("data-epic-thread")),
          );
      const expectOrder = async (want: string[], what: string) => {
        const got = (await order()).slice(0, want.length);
        if (got.join() !== want.join())
          throw new Error(`${width} px, ${what}: sidebar ${got.join()}`);
      };
      /** Phone: ← until the home (from a thread, ← goes to the room's main first). */
      const home = async () => {
        for (let i = 0; i < 3 && new URL(page.url()).pathname !== "/"; i++) {
          await page.locator("[data-phone-back]").click();
          await page.waitForTimeout(500);
        }
        await page.locator("[data-home-chats]").waitFor();
      };
      /** Desktop: the room's tile in the rail. Phone: back to the home, then the room's row. */
      const goRoom = async (id: string) => {
        if (phone) {
          await home();
          await page
            .locator(`[data-home-chats] a[href="/b/${id}"]`)
            .first()
            .click();
        } else
          await page
            .locator(`[data-app-navigation] [data-room-id="${id}"] a`)
            .click();
      };
      const follow = async (text: string) => {
        await page
          .locator("[data-chat-message]", { hasText: text.split(":")[0]! })
          .first()
          .locator("a")
          .first()
          .click();
      };

      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      await openThread(a);
      await shot("1-thread");
      if (phone) {
        await follow(away);
        await at(second);
        await page.waitForTimeout(500);
        await home();
      } else {
        await goRoom(second);
        await at(second);
      }
      await shot("2-away");
      await goRoom(room);
      await at(room, phone ? "main" : a);
      await shot("3-back");
      await openThread(b);
      await openThread(c);
      await drawer();
      await expectOrder([e, f, d, c, b, a], "after opening B and C");
      await shot("4-recent");
      await openThread(a);
      await drawer();
      await expectOrder([e, f, d, c, b, a], "after opening A again");
      await shot("5-no-reorder");
      await openThread(d);
      await drawer();
      await expectOrder([e, f, d, c, b, a], "after opening D");
      await shot("6-fourth");
      if (phone) await page.keyboard.press("Escape");
      await goRoom(second);
      await at(second);
      await follow(links.thread);
      await at(room, b);
      await shot("7-thread-link");
      await goRoom(second);
      await at(second);
      await follow(links.message);
      await at(room, a, `#${quoted}`);
      await page.waitForTimeout(800);
      const box = await page.locator(`#${quoted}`).boundingBox();
      if (!box || box.y < 0 || box.y > (phone ? 844 : 900))
        throw new Error(`${width} px: the linked message is not on screen`);
      await shot("7-message-link");
      await openThread(c);
      if (phone) {
        // A phone has no rail in a room, and the drawer has only threads (Gimenes #6187): ← in the thread opens main.
        await page.locator("[data-phone-back]").click();
      } else
        await page
          .locator(`[data-app-navigation] [data-room-id="${room}"] a`)
          .click();
      await at(room);
      await shot("8-current-main");
      const video = page.video();
      await context.close();
      if (video) {
        const file = `resume-${width}.webm`;
        await rename(await video.path(), join(out, file));
        videos.push(file);
      }
    }
  }
  if (flag("review-ask")) await reviewAskScreens(browser, shots);
  if (flag("forward")) await forwardScreens(browser, shots);
  if (flag("search")) await searchScreens(browser, shots);
  if (flag("search-empty")) await searchEmptyScreens(browser, shots);
  if (flag("searchlink")) await searchLinkScreens(browser, shots);
  if (flag("searchrecent")) await searchRecentScreens(browser, shots);
  if (flag("threadmenu")) await threadMenuScreens(browser, shots);
  if (flag("swipe-images")) await swipeImageScreens(browser, shots);
  if (flag("thread-parity")) await threadParityScreens(browser, shots);
  if (flag("kill-thread")) await killThreadScreens(browser, shots);
  if (flag("doc-message")) await docMessageScreens(browser, shots);
  if (flag("doc-click")) await docClickScreens(browser, shots);
  if (flag("doc-table") || flag("doc-table-before"))
    await docTableScreens(browser, shots);
  if (flag("webhooks")) await webhookScreens(browser, shots);
  if (flag("main-actions")) await mainActionsScreens(browser, shots);
  if (flag("thread-actions")) await threadActionsScreens(browser, shots);
  if (flag("favorite-menus")) await favoriteMenuScreens(browser, shots);
  if (flag("webhook-message")) await webhookMessageScreens(browser, shots);
  if (flag("webhook-identity")) await webhookIdentityScreens(browser, shots);
  if (flag("bot-avatar")) await botAvatarScreens(browser, shots);
  if (flag("agent-picture")) await agentPictureScreens(browser, shots);
  if (flag("bot-existing")) await botExistingScreens(browser, shots);
  if (flag("digits")) await digitScreens(browser, shots);
  if (flag("stays")) await staysScreens(browser, shots);
  if (flag("top-bar-pills")) await topBarPillsScreens(browser, shots);
  if (flag("new-thread-launcher"))
    await newThreadLauncherScreens(browser, shots);
  if (flag("dm-search")) await dmSearchScreens(browser, shots);
  if (flag("sidebar-search")) await sidebarSearchScreens(browser, shots);
  if (flag("inbox-crumb-video")) await inboxCrumbVideo(browser, shots);
  if (flag("dock-video")) await dockVideo(browser);
  if (flag("done-avatar")) await doneAvatarScreens(browser, shots);
  if (flag("for-you-empty")) await forYouEmptyScreens(browser, shots);
  if (flag("drafts")) await draftScreens(browser, shots);
  if (flag("topbar")) await topbarScreens(browser, shots);
  if (flag("topbar-cls")) await topbarClsScreens(browser, shots);
  if (flag("phone-cls")) await phoneClsScreens(browser, shots);
  if (flag("back")) await backScreens(browser, shots);
  if (flag("pwa-nav")) await pwaNavScreens(browser, shots);
  if (flag("side-panel")) await sidePanelScreens(browser, shots);
  if (flag("choices")) await choicesScreens(browser, shots);
  if (flag("pills")) await pillScreens(browser, shots);
  if (flag("ask")) await askScreens(browser, shots);
  if (flag("permission-card")) await permissionCardScreens(browser, shots);
  if (flag("composer-ask")) await composerAskScreens(browser, shots);
  if (flag("ask-dismiss")) await askDismissScreens(browser, shots);
  if (flag("approval-run")) await approvalRunScreens(browser, shots);
  if (flag("auto-approve")) await autoApproveScreens(browser, shots);
  if (flag("receipts")) await receiptsScreens(browser, shots);
  if (flag("system-lines")) await systemLineScreens(browser, shots);
  if (flag("typing")) await typingScreens(browser, shots);
  if (flag("agentchip")) await agentChipScreens(browser, shots);
  if (flag("footer")) await footerScreens(browser, shots);
  if (flag("spacing")) await spacingScreens(browser, shots);
  if (flag("enter")) await enterScreens(browser, shots, room);
  if (flag("optimistic")) await optimisticScreens(browser, shots, room);
  if (flag("tweet")) await tweetScreens(browser, shots, room);
  if (flag("codecopy")) await codeCopyScreens(browser, shots, room);
  if (flag("tilde")) await tildeScreens(browser, shots);
  if (flag("callnotes")) await callNotesScreens(browser, shots);
  if (flag("msgref")) await messageReferenceScreens(browser, shots);
  if (flag("threadlink")) await threadLinkScreens(browser, shots);
  if (flag("moved")) await movedScreens(browser, shots);
  if (flag("agentgroups")) await agentGroupsScreens(browser, shots);
  if (flag("agent-usage")) await agentUsageScreens(browser, shots);
  if (flag("holdmusic")) await holdMusicScreens(browser, shots);
  if (flag("dmunread")) await dmUnreadScreens(browser, shots, room);
  if (flag("sent-via")) await sentViaScreens(browser, shots);
  if (flag("favorites")) await favoritesScreens(browser, shots, room);
  if (flag("pinned")) await pinnedScreens(browser, shots, room);
  if (flag("folders")) await foldersScreens(browser, shots, room);
  if (flag("quiet-rooms")) await quietRoomsScreens(browser, shots, room);
  if (flag("livepin")) await livePinScreens(browser, shots, room);
  if (flag("emoji")) await emojiScreens(browser, shots, room);
  if (flag("longmd")) await longMdScreens(browser, shots, room);
  if (flag("mention-search")) await mentionSearchScreens(browser, shots);
  if (flag("broadcast")) await broadcastScreens(browser, shots);
  if (flag("broadcast-tracking"))
    await broadcastTrackingScreens(browser, shots);
  if (flag("mention-me")) await mentionMeScreens(browser, shots, room);
  if (flag("mention-read")) await mentionReadScreens(browser, shots);
  if (flag("smart-inbox")) await smartInboxScreens(browser, shots);
  if (flag("inbox-brief")) await inboxBriefScreens(browser, shots);
  if (flag("archive")) await archiveScreens(browser, shots);
  if (flag("inbox-chat")) await inboxBriefScreens(browser, shots, true);
  if (flag("org-rooms")) await orgRoomsScreens(browser, shots, room);
  if (flag("home-fab")) await homeFabScreens(browser, shots);
  if (flag("phone-dms-tab")) await phoneDmsTabScreens(browser, shots);
  if (flag("threads-back-order")) await threadsBackOrderScreens(browser, shots);
  if (flag("home-search-inline")) await homeSearchInlineScreens(browser, shots);
  if (flag("hidden-read")) await hiddenReadScreens(browser, shots);
  if (flag("list-settle")) await listSettleScreens(browser, shots);
  if (flag("for-you-heads")) await forYouHeadsScreens(browser);
  if (flag("one-count")) await oneCountScreens(browser, shots);
  if (flag("thread-room-link")) await threadRoomLinkScreens(browser, shots);
  if (flag("one-rows")) await oneRowsScreens(browser, shots);
  if (flag("one-threads")) await oneThreadsScreens(browser, shots);
  if (flag("thread-bold")) await threadBoldScreens(browser, shots);
  if (flag("thread-card-news")) await threadCardNewsScreens(browser, shots);
  if (flag("one-intents")) await oneIntentsScreens(browser, shots);
  if (flag("one-read-point")) await oneReadPointScreens(browser, shots);
  if (flag("cold-cache")) await coldCacheScreens(browser, shots);
  if (flag("avatar-parity")) await avatarParityScreens(browser, shots);
  if (flag("prodcard")) await prodCardScreens(browser, shots);
  for (const [path, file] of [
    [`/b/${room}`, "room-390.png"],
    ["/", "home-390.png"],
  ] as const) {
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await phone.goto(`${base}${path}`, { waitUntil: "networkidle" });
    await phone.waitForTimeout(400);
    await phone.screenshot({ path: join(out, file) });
    shots.push(file);
    if (path === "/") {
      // The home's + opens a sheet from the bottom, the screen's width (Gimenes #6146, #6161).
      await phone.locator("[data-home-new]").click();
      await phone.locator("[data-new-message-sheet]").waitFor();
      await phone.waitForTimeout(400);
      await phone.screenshot({ path: join(out, "home-new-390.png") });
      shots.push("home-new-390.png");
      // Every phone drawer is one Drawer (Gimenes #6174): a finger on it pulls it towards its edge.
      const surface = phone.locator(
        "[data-new-message-sheet] [data-drawer-surface]",
      );
      const box = await surface.boundingBox();
      if (box) {
        const x = box.x + box.width / 2;
        await phone.mouse.move(x, box.y + 20);
        await phone.mouse.down();
        await phone.mouse.move(x, box.y + 60, { steps: 4 });
        await phone.mouse.move(x, box.y + 20 + box.height * 0.2, {
          steps: 4,
        });
        await phone.screenshot({ path: join(out, "home-new-drag-390.png") });
        shots.push("home-new-drag-390.png");
        await phone.mouse.move(x, box.y + box.height * 0.6, { steps: 4 });
        await phone.mouse.up();
        await phone
          .locator("[data-new-message-sheet]")
          .waitFor({ state: "detached" });
        // The same drag from the scrim above it (Gimenes #6221): every part of a drawer drags it.
        await phone.locator("[data-home-new]").click();
        await phone.locator("[data-new-message-sheet]").waitFor();
        await phone.waitForTimeout(450);
        const top = (await surface.boundingBox())?.y ?? 400;
        await phone.mouse.move(x, top - 120);
        await phone.mouse.down();
        await phone.mouse.move(x, top - 60, { steps: 4 });
        await phone.mouse.move(x, top + 80, { steps: 4 });
        await phone.screenshot({
          path: join(out, "home-new-scrim-drag-390.png"),
        });
        shots.push("home-new-scrim-drag-390.png");
        await phone.mouse.move(x, top + box.height * 0.6, { steps: 4 });
        await phone.mouse.up();
        await phone
          .locator("[data-new-message-sheet]")
          .waitFor({ state: "detached" });
      }
      for (const [button, panel, file] of [
        [
          "[data-room-switcher]",
          '[data-view="room-switcher"]',
          "home-switcher-390.png",
        ],
        [
          "[data-company-rooms-button]",
          "[data-company-rooms]",
          "home-company-390.png",
        ],
      ] as const) {
        const open = phone.locator(button).first();
        if (!(await open.isVisible())) continue;
        await open.click();
        await phone.locator(panel).waitFor();
        await phone.waitForTimeout(450);
        await phone.screenshot({ path: join(out, file) });
        shots.push(file);
        await phone.keyboard.press("Escape");
        await phone.locator(panel).waitFor({ state: "detached" });
      }
    }
  }
  if (flag("center")) {
    // The user center with rows (Gimenes, step 4): a new version, an invite and a message request, faked in the
    // page's answers (test data only), and notifications that this device never turned on.
    const fake = async (page: Page) => {
      // Headless Chromium answers "denied"; a device that never chose answers "default".
      await page.addInitScript(() =>
        Object.defineProperty(Notification, "permission", {
          get: () => "default",
        }),
      );
      // A version that is not the page's own: the app offers the new version.
      await page.route(/\/api\/me(\?|$)/, async (route) => {
        const response = await route.fetch();
        const me = (await response.json()) as Record<string, unknown>;
        await route.fulfill({
          response,
          json: {
            ...me,
            v: "screens-new",
            invites: [
              {
                book_id: "zzzzzz",
                title: "Viagem de teste",
                icon: null,
                inviter: "bia@example.test",
                inviter_name: "Bia Teste",
                inviter_avatar: null,
                people: 3,
                created_at: Date.now(),
              },
            ],
            requests: [
              {
                email: "caio@example.test",
                name: "Caio Teste",
                avatar: null,
                msg: "Oi! Posso falar com você?",
              },
            ],
          },
        });
      });
    };
    for (const scheme of ["light", "dark"] as const) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        colorScheme: scheme,
      });
      const phone = await context.newPage();
      await fake(phone);
      await phone.goto(`${base}/`, { waitUntil: "networkidle" });
      await phone.locator('[data-user-center="phone"]').waitFor();
      await phone
        .locator('[data-user-center="phone"] [data-view="update"]')
        .waitFor();
      await phone.waitForTimeout(400);
      await phone.screenshot({
        path: join(out, `center-chats-${scheme}-390.png`),
      });
      shots.push(`center-chats-${scheme}-390.png`);
      await phone.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      await phone.locator("[data-phone-back] [data-count]").waitFor();
      await phone.waitForTimeout(400);
      await phone.screenshot({
        path: join(out, `center-room-${scheme}-390.png`),
      });
      shots.push(`center-room-${scheme}-390.png`);
      await context.close();
    }
    // Desktop with the same rows: the sidebar's user center, as before.
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const wide = await context.newPage();
    await fake(wide);
    await wide.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await wide.locator("[data-user-center] [data-view='update']").waitFor();
    await wide.waitForTimeout(400);
    await wide.screenshot({ path: join(out, "center-room-1440.png") });
    shots.push("center-room-1440.png");
    await context.close();
  }
  if (flag("release-notes")) {
    // "Nova versão" with what is new (thread d0c3fe39), as the desktop app's update card: /api/me says another
    // version and /auth/app's newest release has notes (chat-desktop's release-notes/1.11.161.json; test data only).
    // At 1440 px, light and dark, pt and en, closed and open: the room with the user center's row and a close view.
    const notes = [
      {
        version: "1.11.161",
        pt: [
          "Resumo do dia no Inbox, com triagem",
          "Inbox junta threads e DMs, não lidas primeiro",
          "Canal oficial do chat e links públicos de apps",
        ],
        en: [
          "Daily summary in your Inbox, with triage",
          "Inbox mixes threads and DMs, unread first",
          "Official chat channel and public app links",
        ],
      },
    ];
    for (const [scheme, locale] of [
      ["light", "pt-BR"],
      ["dark", "pt-BR"],
      ["light", "en-US"],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        colorScheme: scheme,
        locale,
      });
      const wide = await context.newPage();
      await wide.route(/\/api\/me(\?|$)/, async (route) => {
        const response = await route.fetch();
        const me = (await response.json()) as Record<string, unknown>;
        await route.fulfill({ response, json: { ...me, v: "screens-new" } });
      });
      await wide.route(/\/auth\/app(\?|$)/, (route) =>
        route.fulfill({
          json: {
            version: "1.11.161",
            tag: "v1.11.161",
            assets: {},
            notes,
          },
        }),
      );
      await wide.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      const row = wide.locator("[data-user-center] [data-view='update']");
      const toggle = row.locator("[data-release-toggle]");
      await toggle.waitFor();
      await wide.waitForTimeout(500);
      const tag = `${scheme}${locale === "en-US" ? "-en" : ""}`;
      // Closed (as it comes), then open on "Ver novidades".
      for (const state of ["closed", "open"] as const) {
        if (state === "open") {
          await toggle.click();
          await row.locator("[data-release-notes]").waitFor();
          await wide.mouse.move(700, 300);
          await wide.waitForTimeout(300);
        }
        await wide.screenshot({
          path: join(out, `release-notes-${state}-${tag}-1440.png`),
        });
        shots.push(`release-notes-${state}-${tag}-1440.png`);
        await row.screenshot({
          path: join(out, `release-notes-row-${state}-${tag}-1440.png`),
        });
        shots.push(`release-notes-row-${state}-${tag}-1440.png`);
      }
      await context.close();
    }
  }
  if (flag("mention-badge")) {
    // A thread's slot (Gimenes, 2026-12-18): an @ when someone mentioned you there (an m wait), else the number, at
    // every level (a row never hides what its room's tile counts). A room "Produto" with three threads of yours; the
    // page's /api/me is faked (test data): a mention in the first (m and u waits), a u wait alone in the second (a
    // reply to you, a task in review), nothing in the third. At 1440 px, light and dark, with the level "activity" and
    // "mentions" (an @ and a number at both), it saves the home's Pra você list and the room's sidebar on Pra você.
    const seed = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title: "Produto" }),
    });
    const { id: product } = (await made.json()) as { id: string };
    await seed.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
    const threads = [
      "Pagamentos com Pix",
      "Deploy da API nova",
      "Lançamento de janeiro",
    ].map((title) => ({ id: crypto.randomUUID().slice(0, 8), title }));
    await commands(
      seed,
      product,
      threads.flatMap((thread) => [
        { t: "epic", title: thread.title, id: thread.id },
        {
          t: "msg",
          thread: thread.id,
          text: `Abri esta thread: ${thread.title}.`,
          client_id: crypto.randomUUID(),
        },
      ]),
    );
    await seed.close();
    const [mentioned, active, quiet] = threads as [
      (typeof threads)[number],
      (typeof threads)[number],
      (typeof threads)[number],
    ];
    const ts = Date.now();
    const wait = (ref: string, thread: { id: string; title: string }) => ({
      book_id: product,
      room: "Produto",
      ref,
      thread: thread.id,
      topic: thread.title,
      author: "bia@example.test",
      author_name: "Bia de Teste",
      text: ref.startsWith("m")
        ? "@Ana pode revisar o Pix?"
        : "O deploy passou.",
      ts,
    });
    const fake = (page: Page, level: "activity" | "mentions") =>
      page.route(/\/api\/me(\?|$)/, async (route) => {
        const response = await route.fetch();
        const me = (await response.json()) as Record<string, unknown>;
        const counts = (me.counts ?? {}) as Record<string, unknown>;
        await route.fulfill({
          response,
          json: {
            ...me,
            notification_level: level,
            counts: {
              ...counts,
              [product]: { [mentioned.id]: 1, [active.id]: 1 },
            },
            waits: [
              wait("m900001", mentioned),
              wait(`u${mentioned.id}`, mentioned),
              wait(`u${active.id}`, active),
              ...((me.waits ?? []) as unknown[]),
            ],
          },
        });
      });
    const slot = (scope: Locator) =>
      scope
        .locator("[data-state-badge]")
        .evaluateAll((badges) =>
          badges.map((badge) => badge.getAttribute("data-state-badge")),
        );
    // One list (the home's Pra você, or the room's sidebar): the @, the number or nothing, then its top 420 px.
    const shoot = async (
      page: Page,
      name: string,
      row: (thread: { id: string }) => Locator,
      box: string,
      level: "activity" | "mentions",
    ) => {
      await row(mentioned).waitFor();
      await page.mouse.move(900, 860);
      await page.waitForTimeout(600);
      assert.deepEqual(
        await slot(row(mentioned)),
        ["mention"],
        `${name}: a mention is not an @`,
      );
      // A u wait is the number at every level: the tile and the Inbox count it, so its row shows it.
      assert.deepEqual(
        await slot(row(active)),
        ["unread"],
        `${name}: a thread unread for you does not show its number`,
      );
      assert.deepEqual(
        await slot(row(quiet)),
        [],
        `${name}: a quiet thread has a badge`,
      );
      const area = await page.locator(box).first().boundingBox();
      await page.screenshot({
        path: join(out, `${name}.png`),
        ...(area && { clip: { ...area, height: Math.min(area.height, 420) } }),
      });
      shots.push(`${name}.png`);
    };
    for (const scheme of ["light", "dark"] as const)
      for (const level of ["activity", "mentions"] as const) {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 },
          colorScheme: scheme,
          locale: "pt-BR",
        });
        const page = await context.newPage();
        await fake(page, level);
        const tag = `${level}-1440-${scheme}`;
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.locator("[data-list-pill=all]").click();
        await shoot(
          page,
          `mention-badge-home-${tag}`,
          (thread) =>
            page.locator(`[data-thread-inbox-row="${product}/${thread.id}"]`),
          "[data-home-sidebar]",
          level,
        );
        await page.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
        await page.locator("[data-list-pill=you]").click();
        await shoot(
          page,
          `mention-badge-room-${tag}`,
          (thread) => page.locator(`[data-inbox-row="${thread.id}"]`),
          "[data-room-sidebar-panel]",
          level,
        );
        await context.close();
      }
  }
  if (flag("phone-threads-panel")) {
    // The foot bar's Threads opens a panel like the other phone panes (Gimenes, df22340d msg 3364): under the top bar
    // ("Threads", the room under it, ←), the foot bar kept with Threads open, and the room's threads in the home's
    // thread rows (InboxRow). A room with 14 threads of Ana's, one unread (Bruno wrote last). At 390 px, light and dark,
    // it saves the panel at its top and scrolled to its foot, then the home's Threads tab to compare. The run fails if
    // the panel is a drawer (a scrim), the top bar does not say Threads, the open thread is not marked, the unread row
    // is not bold, Threads is not the open item, or a tap on a row does not open it and close the panel.
    const bruno = "bruno@example.test";
    const post = async (path: string, body: unknown, email?: string) => {
      const response = await fetch(`${base}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: base,
          ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${path}: ${response.status}`);
      return (await response.json()) as { id?: string };
    };
    await post("/api/me", { name: "Ana Souza" });
    const { id: room } = await post("/api/books", {
      title: "Produto · Mobile & Design System",
    });
    await post(`/api/books/${room}/members`, { email: bruno });
    await post("/api/me", { name: "Bruno Lima" }, bruno);
    await post(`/api/books/${room}/invite`, { yes: true }, bruno);
    const titles = [
      "Onboarding: revisar textos da primeira tela",
      "Ícones do design system no Figma",
      "Bug: badge some ao voltar do background",
      "Dark mode nos cards de tarefa",
      "Barra de abas no celular: ícones preenchidos e badges",
      "Animação do drawer no Android",
      "Release 2.14: checklist da loja",
      "Tokens de espaçamento (4/8/12)",
      "Pesquisa com 5 usuários do piloto",
      "Empty states: ilustrações novas",
      "Acessibilidade: contraste dos chips",
      "Push: agrupar notificações por sala",
      "Busca dentro da thread",
      "Métricas de retenção da semana",
    ];
    const ids = titles.map(() => crypto.randomUUID().slice(0, 8));
    const seed = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    // Oldest first, so the first titles are the newest.
    for (const index of [...titles.keys()].reverse())
      await commands(seed, room, [
        { t: "epic", title: titles[index]!, id: ids[index]! },
        {
          t: "msg",
          thread: ids[index]!,
          text: [
            "Subi uma primeira versão, dá uma olhada quando puder.",
            "Ajustei o que a gente combinou ontem.",
            "Preciso de um ok antes de seguir.",
          ][index % 3]!,
          client_id: crypto.randomUUID(),
        },
      ]);
    await seed.close();
    // Bruno replies in two threads: the second stays unread for Ana; the fourth Ana answers (read).
    await post(
      `/api/books/${room}/post`,
      {
        text: "Achei o vermelho do badge forte demais no dark.",
        thread: ids[3],
      },
      bruno,
    );
    await post(`/api/books/${room}/post`, {
      text: "Vou testar com o token novo.",
      thread: ids[3],
    });
    await post(
      `/api/books/${room}/post`,
      {
        text: "Mandei os SVGs novos, faltam só os de status.",
        thread: ids[1],
      },
      bruno,
    );
    const open = ids[4]!;
    for (const scheme of ["light", "dark"] as const) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      const page = await context.newPage();
      await page.goto(`${base}/b/${room}?t=${open}`, {
        waitUntil: "networkidle",
      });
      const bar = page.locator("[data-phone-thread-bar]");
      await bar.waitFor();
      await bar.locator('[data-phone-thread-item="threads"]').tap();
      const panel = page.locator("[data-room-threads-panel]");
      await panel.locator(`[data-inbox-row="${ids[1]}"]`).waitFor();
      await page.waitForTimeout(400);
      assert.equal(
        await page.locator("[data-room-scrim]").count(),
        0,
        "threads panel: a drawer's scrim shows",
      );
      assert.equal(
        (
          await page
            .locator("[data-phone-title] [data-phone-thread]")
            .innerText()
        ).trim(),
        "Threads",
        "threads panel: the top bar does not say Threads",
      );
      assert.equal(
        await panel
          .locator(`[data-inbox-row="${open}"]`)
          .getAttribute("aria-current"),
        "page",
        "threads panel: the open thread is not marked",
      );
      assert.ok(
        await panel
          .locator(`[data-inbox-row="${ids[1]}"] .font-semibold`)
          .count(),
        "threads panel: the unread thread is not bold",
      );
      assert.equal(
        await bar
          .locator('[data-phone-thread-item="threads"]')
          .getAttribute("aria-current"),
        "page",
        "threads panel: Threads is not the open item",
      );
      assert.equal(
        await panel.locator("[data-list-pill=pins]").count(),
        0,
        "threads panel: Fixados shows on a phone",
      );
      // The pills of version B (msg 4745): Pra você, Todas and Não lidas, under the search; no Fixados.
      assert.equal(
        await panel.locator("[data-list-pill]").count(),
        3,
        "threads panel: not three pills",
      );
      const firstRow = () =>
        panel
          .locator("[data-inbox-row]")
          .first()
          .getAttribute("data-inbox-row");
      assert.equal(
        await firstRow(),
        ids[1],
        "threads panel: Pra você: unread is not first",
      );
      await page.screenshot({
        path: join(out, `phone-threads-panel-${scheme}-390.png`),
      });
      shots.push(`phone-threads-panel-${scheme}-390.png`);
      await page.screenshot({
        path: join(out, `phone-threads-panel-top-${scheme}-390.png`),
        clip: { x: 0, y: 0, width: 390, height: 420 },
      });
      shots.push(`phone-threads-panel-top-${scheme}-390.png`);
      // The phone home's search field and floating + (Gimenes, df22340d msg 5184): the same components (HomeSearch,
      // the home's + shapes), not the computer's bar. The field filters this room's threads; × clears it; the + opens
      // Nova thread with the room fixed.
      assert.equal(
        await panel.locator("[data-home-search]").count(),
        1,
        "threads panel: not the home's search field",
      );
      assert.equal(
        await panel.locator("[data-list-top-bar]").count(),
        0,
        "threads panel: the computer's top bar shows on a phone",
      );
      const search = panel.locator("[data-home-search] input");
      await search.fill("Figma");
      const hit = panel.locator("[data-inbox-hit-thread]", {
        hasText: "Ícones do design system no Figma",
      });
      await hit.first().waitFor();
      await page.waitForTimeout(300);
      await page.screenshot({
        path: join(out, `phone-threads-panel-search-${scheme}-390.png`),
      });
      shots.push(`phone-threads-panel-search-${scheme}-390.png`);
      await panel.locator("[data-home-search-clear]").click();
      await panel.locator("[data-list-pill]").first().waitFor();
      assert.equal(
        await search.inputValue(),
        "",
        "threads panel: × kept the words",
      );
      const fab = page.locator("[data-room-fab] [data-room-new-thread-open]");
      const fabBox = (await fab.boundingBox())!;
      const barBox = (await bar.boundingBox())!;
      assert.ok(
        fabBox.width === 56 &&
          fabBox.x + fabBox.width <= 390 - 12 &&
          fabBox.y + fabBox.height <= barBox.y,
        `threads panel: the + is not the home's floating + over the bar (${JSON.stringify(fabBox)})`,
      );
      await fab.click();
      const launcher = page.locator("[data-new-thread-launcher=drawer]");
      await launcher.waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({
        path: join(out, `phone-threads-panel-new-${scheme}-390.png`),
      });
      shots.push(`phone-threads-panel-new-${scheme}-390.png`);
      await page.keyboard.press("Escape");
      await launcher.waitFor({ state: "detached" });
      await page.waitForTimeout(300);
      // Pra você's foot loads the next page with no click (msg 3381): the oldest thread comes in as it scrolls.
      for (let step = 0; step < 10; step++) {
        if (await panel.locator(`[data-inbox-row="${ids[13]}"]`).count()) break;
        await panel.locator("[data-inbox-scroll]").evaluate((node) => {
          node.scrollTop = node.scrollHeight;
        });
        await page.waitForTimeout(400);
      }
      await panel.locator(`[data-inbox-row="${ids[13]}"]`).waitFor();
      assert.equal(
        await panel.locator("button", { hasText: "Mostrar mais" }).count(),
        0,
        "threads panel: Mostrar mais is a button",
      );
      await panel.locator("[data-inbox-scroll]").evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      await page.waitForTimeout(300);
      await page.screenshot({
        path: join(out, `phone-threads-panel-foryou-end-${scheme}-390.png`),
      });
      shots.push(`phone-threads-panel-foryou-end-${scheme}-390.png`);
      await panel.locator("[data-inbox-scroll]").evaluate((node) => {
        node.scrollTop = 0;
      });
      // The whole list: Todas, scrolled to its foot.
      await panel.locator('[data-list-pill="all"]').tap();
      await panel.locator(`[data-inbox-row="${ids[13]}"]`).waitFor();
      assert.equal(
        await firstRow(),
        ids[1],
        "threads panel: Todas: unread is not first",
      );
      await panel.locator("[data-inbox-scroll]").evaluate((node) => {
        node.scrollTop = 0;
      });
      await page.waitForTimeout(300);
      await page.screenshot({
        path: join(out, `phone-threads-panel-todas-${scheme}-390.png`),
        clip: { x: 0, y: 0, width: 390, height: 420 },
      });
      shots.push(`phone-threads-panel-todas-${scheme}-390.png`);
      await panel.locator("[data-inbox-scroll]").evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      await page.waitForTimeout(400);
      await page.screenshot({
        path: join(out, `phone-threads-panel-scrolled-${scheme}-390.png`),
      });
      shots.push(`phone-threads-panel-scrolled-${scheme}-390.png`);
      await panel.locator(`[data-inbox-row="${ids[12]}"]`).tap();
      await page.waitForURL(new RegExp(`t=${ids[12]}`));
      await panel.waitFor({ state: "detached" });
      // The home's Threads tab, to compare the rows.
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      await page.locator("[data-phone-tab=threads]").click();
      await page.locator("[data-home-tab=threads]").waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({
        path: join(out, `phone-home-threads-${scheme}-390.png`),
      });
      shots.push(`phone-home-threads-${scheme}-390.png`);
      await context.close();
    }
  }
  if (flag("phone-tabs")) {
    // The phone's foot bar with a number on every tab (Gimenes, 2026-12-18: the red number touched the bar's top line;
    // df22340d msg 3798: one count for every tab). The page's /api/me is faked (test data): 11 threads unread for you
    // (Threads), this run's room's main unread (Salas), two DMs unread (DMs), and 52 mentions, which no number counts
    // (shared/state/facts.ts). The run fails if a tab's number is not its unread, Inbox is not the three summed (14), or
    // opening the room does not take it out of Salas and Inbox. At 390 px, light and dark, it saves the bar's bottom
    // 120 px. The run fails if a number is less than 2 px under the bar's top line, or if the numbers differ in height
    // or in where they sit. The desktop rail's mark
    // (RailPill, Gimenes chose B in df22340d): only the open tab (Threads) has a bar, 24×3 px, 2 px above its foot;
    // Inbox (a number) and Salas have none (Gimenes, msg 2863). The run fails if it is missing, not there, or on another tab.
    // The icons (Gimenes, msg 2918): layers (Threads) and a grid (Salas), filled on the open tab and an outline on the
    // others; the cube is grey and faded when Inbox is not open. The run fails if one is not so.
    const book = "ffffffffffff";
    const dms = [1, 2].map((n) => `dm${String(n).repeat(20)}`);
    let roomRead = false;
    const fake = (page: Page) =>
      page.route(/\/api\/me(\?|$)/, async (route) => {
        const response = await route.fetch();
        const me = (await response.json()) as Record<string, unknown>;
        await route.fulfill({
          response,
          json: {
            ...me,
            counts: {
              [book]: Object.fromEntries(
                Array.from({ length: 11 }, (_, i) => [
                  `t${String(i).padStart(7, "0")}`,
                  1,
                ]),
              ),
              ...(roomRead ? {} : { [room]: { main: 1 } }),
              ...Object.fromEntries(dms.map((id) => [id, { main: 1 }])),
            },
            waits: Array.from({ length: 52 }, (_, i) => ({
              book_id: book,
              room: "Produto",
              ref: `m${900000 + i}`,
              thread: `t${String(i).padStart(7, "0")}`,
              topic: `Thread ${i + 1}`,
              author: "bia@example.test",
              author_name: "Bia de Teste",
              text: "@Ana pode revisar?",
              ts: Date.now() - i * 60_000,
            })),
          },
        });
      });
    const numbers = (page: Page) =>
      page
        .locator("[data-phone-tabs]")
        .evaluate((nav) =>
          Object.fromEntries(
            [...nav.querySelectorAll<HTMLElement>("[data-phone-tab]")].map(
              (tab) => [
                tab.dataset.phoneTab!,
                Number(
                  tab
                    .querySelector("[data-phone-bar-count] [data-state-badge]")
                    ?.textContent?.trim() || 0,
                ),
              ],
            ),
          ),
        );
    for (const scheme of ["light", "dark"] as const) {
      roomRead = false;
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      const page = await context.newPage();
      await fake(page);
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      const bar = page.locator("[data-phone-tabs]");
      await bar.waitFor();
      await page.locator("[data-phone-bar-count]").nth(3).waitFor();
      const counts = { inbox: 14, threads: 11, rooms: 1, dms: 2, profile: 0 };
      assert.deepEqual(
        await numbers(page),
        counts,
        "a tab's number is not its unread, or Inbox is not the sum",
      );
      const top = (await bar.boundingBox())!.y;
      const boxes = await Promise.all(
        (
          await page.locator("[data-phone-bar-count] [data-state-badge]").all()
        ).map(async (badge) => (await badge.boundingBox())!),
      );
      assert.equal(boxes.length, 4, "a tab has no number");
      for (const box of boxes) {
        assert.ok(
          box.y - top >= 2,
          `a number is ${box.y - top}px under the bar's top line`,
        );
        assert.equal(
          box.height,
          boxes[0]!.height,
          "the numbers differ in height",
        );
        assert.equal(
          box.y,
          boxes[0]!.y,
          "the numbers are not at the same height",
        );
      }
      for (const [tab, state, width] of [
        ["threads", "selected", 24],
      ] as const) {
        const button = (await bar
          .locator(`[data-phone-tab="${tab}"]`)
          .boundingBox())!;
        const pill = (await bar
          .locator(`[data-phone-tab="${tab}"] [data-rail-pill="${state}"]`)
          .boundingBox())!;
        assert.ok(pill, `${tab} has no ${state} bar`);
        assert.equal(pill.width, width, `${tab}'s bar is not ${width}px wide`);
        assert.equal(pill.height, 3, `${tab}'s bar is not 3px high`);
        assert.equal(
          button.y + button.height - (pill.y + pill.height),
          2,
          `${tab}'s bar is not 2px above the tab's foot`,
        );
        assert.ok(
          Math.abs(pill.x + pill.width / 2 - (button.x + button.width / 2)) <
            0.5,
          `${tab}'s bar is not centred`,
        );
      }
      assert.equal(
        await bar
          .locator(
            '[data-phone-tab]:not([aria-current="page"]) [data-rail-pill]',
          )
          .count(),
        0,
        "a tab other than the open one has a bar",
      );
      const look = await bar.evaluate((nav) =>
        Object.fromEntries(
          [...nav.querySelectorAll<HTMLElement>("[data-phone-tab]")].map(
            (tab) => {
              const svg = tab.querySelector("svg[data-phone-bar-icon]");
              const cube = tab.querySelector<HTMLElement>(
                '[data-avatar="vibe"]',
              );
              return [
                tab.dataset.phoneTab!,
                {
                  icon: svg?.querySelector("use")?.getAttribute("href") ?? "",
                  fill: svg ? getComputedStyle(svg).fill : "",
                  cube: cube ? getComputedStyle(cube).filter : "",
                },
              ];
            },
          ),
        ),
      );
      assert.ok(
        look.threads!.icon.endsWith("#layers-two-01"),
        "Threads is not the layers icon",
      );
      assert.ok(
        look.rooms!.icon.endsWith("#grid-01"),
        "Salas is not the grid icon",
      );
      assert.notEqual(
        look.threads!.fill,
        "none",
        "Threads (open) is not filled",
      );
      assert.equal(
        look.rooms!.fill,
        "none",
        "Salas (not open) is not an outline",
      );
      assert.match(
        look.inbox!.cube,
        /grayscale\(1\)/,
        "the cube is not grey when Inbox is not open",
      );
      await page.screenshot({
        path: join(out, `phone-tabs-${scheme}-390.png`),
        clip: { x: 0, y: 844 - 120, width: 390, height: 120 },
      });
      shots.push(`phone-tabs-${scheme}-390.png`);
      // Opening the room reads it: its number leaves Salas and Inbox.
      await bar.locator('[data-phone-tab="rooms"]').click();
      roomRead = true;
      await page
        .locator(`[data-home-chats=rooms] [data-home-chat="${room}"]`)
        .click();
      await page.waitForURL(new RegExp(`/b/${room}`));
      await page.goBack();
      await bar.waitFor();
      await page.waitForFunction(
        () =>
          !document.querySelector(
            '[data-phone-tab="rooms"] [data-phone-bar-count] [data-state-badge]',
          ),
      );
      assert.deepEqual(
        await numbers(page),
        { ...counts, inbox: 13, rooms: 0 },
        "opening the room did not take it out of Salas and Inbox",
      );
      await page.screenshot({
        path: join(out, `phone-tabs-read-${scheme}-390.png`),
        clip: { x: 0, y: 844 - 120, width: 390, height: 120 },
      });
      shots.push(`phone-tabs-read-${scheme}-390.png`);
      // The room is read at once now, before /api/me says so: a read of it can still be on its way.
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await context.close();
    }
  }
  if (flag("phone-thread-bar")) {
    // A thread on a phone (A, Gimenes df22340d msg 2985): the foot bar is the thread's, the same bar as the tabs
    // (PhoneBar), one order, all direct actions (msgs 3268, 3272, 3279): Doc · Threads · Chat · Apps · Arquivos (msgs 5130, 5160), in a room's
    // thread and in the smart Inbox's; Link is ⋮'s (Gimenes, deco.chat thread 08810332 msg 4125). The top bar has ←, the title, Busca and ⋮; ⋮ has
    // sections: the thread's, the call's, then the panes not in the bar (Equipe in a room, Lembretes). At 390 px, light and dark, a room's
    // thread and an Inbox thread, with Chat open, Doc, Apps and Arquivos open and each ⋮ pane open. The run fails if a tap on the composer moves it
    // or hides the bar, the bar shows over a (faked) keyboard or does not come back when it goes without a blur,
    // anything is typed (msg 3238), if the open item is not filled or has no bar, another item is filled or has a bar,
    // a bar pane opens a menu and not its pane, ⋮ has a bar pane, misses Lembretes, its items or sections are out of
    // order, or one does not open its pane, the bar has Link, ⋮'s Link does not say "Copiado", the top bar has other buttons than Busca and ⋮ after the title, a tap on
    // the title opens anything (no threads panel, msg 3135; light and dark, `phone-title-tap-*`), a ⋮ item is under
    // 44 px tall (msg 3266, `phone-more-*`), or the composer is not right on the bar.
    const seed = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title: "Produto · Mobile & Design System" }),
    });
    const { id: product } = (await made.json()) as { id: string };
    await seed.goto(`${base}/`, { waitUntil: "networkidle" });
    await seed.waitForURL(/\/b\/si[0-9a-f]{20}/);
    const inbox = new URL(seed.url()).pathname.split("/")[2]!;
    await seed.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
    const title = "Barra de abas no celular: ícones preenchidos e badges";
    const threadName = title;
    const thread = {
      room: crypto.randomUUID().slice(0, 8),
      inbox: crypto.randomUUID().slice(0, 8),
    };
    for (const [room, id] of [
      [product, thread.room],
      [inbox, thread.inbox],
    ] as const)
      await commands(seed, room, [
        { t: "epic", title, id },
        {
          t: "msg",
          thread: id,
          text: "Gostei do layers/grid. Agora quero tirar os botões lá de cima pra sobrar espaço pro nome.",
          client_id: crypto.randomUUID(),
        },
      ]);
    await seed.close();
    for (const scheme of ["light", "dark"] as const)
      for (const [where, room, id, left] of [
        [
          "room",
          product,
          thread.room,
          ["doc", "threads", "chat", "apps", "files"],
        ],
        [
          "inbox",
          inbox,
          thread.inbox,
          ["doc", "threads", "chat", "apps", "files"],
        ],
      ] as const) {
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          locale: "pt-BR",
          colorScheme: scheme,
        });
        // The keyboard, faked (msg 3238): `__keyboard(px)` shrinks the visual viewport to px tall, as a phone's
        // keyboard does, and `__keyboard(null)` gives it back without a blur (iOS Done or a swipe, Android back).
        await context.addInitScript(() => {
          const real = window.visualViewport!;
          const fake = new EventTarget() as EventTarget &
            Record<string, unknown>;
          let height: number | null = null;
          for (const key of [
            "width",
            "offsetLeft",
            "offsetTop",
            "pageLeft",
            "pageTop",
            "scale",
          ])
            Object.defineProperty(fake, key, {
              get: () => real[key as keyof VisualViewport],
            });
          Object.defineProperty(fake, "height", {
            get: () => height ?? real.height,
          });
          Object.defineProperty(window, "visualViewport", { get: () => fake });
          Object.assign(window, {
            __keyboard(px: number | null) {
              height = px;
              fake.dispatchEvent(new Event("resize"));
            },
          });
        });
        const page = await context.newPage();
        await page.goto(`${base}/b/${room}?t=${id}`, {
          waitUntil: "networkidle",
        });
        const bar = page.locator("[data-phone-thread-bar]");
        await bar.waitFor();
        assert.equal(
          await page.locator("[data-phone-tabs]").count(),
          0,
          `${where}: the tabs show in a thread`,
        );
        assert.ok(
          (
            await bar
              .locator('[data-phone-thread-item="chat"] use')
              .getAttribute("href")
          )?.endsWith("#message-dots-square"),
          `${where}: Chat is not message-dots-square`,
        );
        assert.deepEqual(
          await bar
            .locator("[data-phone-thread-item]")
            .evaluateAll((items) =>
              items.map((item) => item.getAttribute("data-phone-thread-item")),
            ),
          left,
          `${where}: the thread bar's items`,
        );
        const after = await page
          .locator("[data-room-bar]")
          .evaluate((header) => {
            const title = header.querySelector("[data-phone-title]")!;
            return [...header.querySelectorAll("button")]
              .filter(
                (button) =>
                  button.checkVisibility() &&
                  title.compareDocumentPosition(button) &
                    Node.DOCUMENT_POSITION_FOLLOWING &&
                  !title.contains(button),
              )
              .map((button) =>
                button.hasAttribute("data-phone-search")
                  ? "search"
                  : button.hasAttribute("data-phone-more")
                    ? "more"
                    : button.outerHTML.slice(0, 80),
              );
          });
        assert.deepEqual(
          after,
          ["search", "more"],
          `${where}: the top bar's buttons after the title (msg 3279)`,
        );
        // The bar keeps only the items that switch screens, and Chamada (Gui, deco.chat thread 08810332 msg 4110;
        // Gimenes msg 4125): Link is in ⋮ and copies the thread's link with a toast.
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await phoneMoreLink(page, "Copiar link da thread", where);
        // The title is only where you are (Gimenes, df22340d msg 3135): a tap on it opens nothing (no threads
        // panel, no sheet, no new address).
        const title = page.locator("[data-room-bar] [data-phone-title]");
        assert.equal(
          await title.evaluate(
            (node) => node.tagName === "BUTTON" || node.hasAttribute("onclick"),
          ),
          false,
          `${where}: the title is a button`,
        );
        assert.equal(
          await title.locator("use[href$='#chevron-down']").count(),
          0,
          `${where}: the title has a chevron`,
        );
        const address = page.url();
        await title.tap();
        await page.waitForTimeout(700);
        assert.equal(
          page.url(),
          address,
          `${where}: the title's tap navigates`,
        );
        assert.equal(
          await page.locator("[data-room-layout]").getAttribute("data-sheet"),
          null,
          `${where}: the title's tap opens a sheet`,
        );
        assert.equal(
          await page.locator("[data-room-sidebar], [data-room-scrim]").count(),
          0,
          `${where}: the title's tap opens the threads panel`,
        );
        await page.screenshot({
          path: join(out, `phone-title-tap-${where}-${scheme}-390.png`),
        });
        shots.push(`phone-title-tap-${where}-${scheme}-390.png`);
        // ⋮: every item is a finger's target, at least 44 px tall (Apple HIG; Gimenes, df22340d msg 3266).
        await page.locator("[data-room-bar] [data-phone-more]").click();
        const more = page.locator("[data-phone-more-item]");
        await more.first().waitFor();
        await page.waitForTimeout(400);
        const heights = await more.evaluateAll((items) =>
          items.map((item) => item.getBoundingClientRect().height),
        );
        assert.ok(heights.length > 0, `${where}: Mais has no items`);
        for (const height of heights)
          assert.ok(
            height >= 44,
            `${where}: a Mais item is ${height}px tall (under 44)`,
          );
        const menuBox = (await page
          .locator('[role="menu"]:has([data-phone-more-item])')
          .boundingBox())!;
        await page.screenshot({
          path: join(out, `phone-more-${where}-${scheme}-390.png`),
          clip: {
            x: Math.max(0, menuBox.x - 16),
            y: Math.max(0, menuBox.y - 16),
            width: Math.min(
              390 - Math.max(0, menuBox.x - 16),
              menuBox.width + 32,
            ),
            height: Math.min(
              844 - Math.max(0, menuBox.y - 16),
              menuBox.height + 100,
            ),
          },
        });
        shots.push(`phone-more-${where}-${scheme}-390.png`);
        // Threads is the foot bar's, not ⋮'s (Gimenes, df22340d msg 3325). In a room it opens the room's threads in the
        // panel (msg 3364) with this thread marked and is the open item; Back closes it. In the smart Inbox (no room panel: its
        // thread list is the Inbox) it goes back to the Inbox's list.
        assert.equal(
          await page.locator('[data-phone-more-item="threads"]').count(),
          0,
          `${where}: Threads in a thread's ⋮`,
        );
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        await bar.locator('[data-phone-thread-item="threads"]').click();
        if (where === "room") {
          const panel = page.locator("[data-room-threads-panel]");
          await panel.waitFor();
          await page.waitForTimeout(500);
          assert.equal(
            await panel
              .locator('[aria-current="page"]')
              .filter({ hasText: "Barra de abas no celular" })
              .count(),
            1,
            `${where}: the panel does not mark the thread`,
          );
          assert.equal(
            await bar
              .locator('[data-phone-thread-item="threads"]')
              .getAttribute("aria-current"),
            "page",
            `${where}: Threads is not the open item with the panel open`,
          );
          await page.screenshot({
            path: join(out, `phone-thread-bar-threads-${scheme}-390.png`),
          });
          shots.push(`phone-thread-bar-threads-${scheme}-390.png`);
          await page.goBack();
          await page.waitForTimeout(700);
          assert.equal(
            await page.locator("[data-room-threads-panel]").count(),
            0,
            `${where}: Back does not close the threads panel`,
          );
        } else {
          await page.locator("[data-phone-tabs]").waitFor();
          await page.waitForTimeout(500);
          await page.screenshot({
            path: join(out, `phone-threads-inbox-${scheme}-390.png`),
          });
          shots.push(`phone-threads-inbox-${scheme}-390.png`);
          await page.goto(`${base}/b/${room}?t=${id}`, {
            waitUntil: "networkidle",
          });
          await bar.waitFor();
        }
        const composer = (await page
          .locator("[data-room-composer]")
          .boundingBox())!;
        const box = (await bar.boundingBox())!;
        assert.ok(
          Math.abs(composer.y + composer.height - box.y) <= 2,
          `${where}: the composer is ${box.y - composer.y - composer.height}px over the bar`,
        );
        // The foot bar's Apps and Arquivos open their panes (Gimenes, df22340d msgs 3268, 5130, 5160). ⋮ has sections
        // (msg 5130): the thread's (Link, Status, Renomear, Matar), the call's (the call and "Call sem gravar", where the
        // room can start one), then the panes not in the bar (Equipe in a room, msg 5160; Lembretes).
        const barPanes = ["apps", "files"];
        const others =
          where === "room" ? ["people", "reminders"] : ["reminders"];
        for (const open of ["chat", "doc", ...barPanes, ...others] as const) {
          const lit = others.includes(open) ? "" : open;
          if (open === "doc" || barPanes.includes(open)) {
            await bar.locator(`[data-phone-thread-item="${open}"]`).click();
            await page.waitForTimeout(700);
            assert.equal(
              await page
                .locator("[data-room-layout]")
                .getAttribute("data-pane"),
              open,
              `${where}: ${open} does not open its pane`,
            );
            assert.equal(
              await page.locator("[data-phone-apps-menu]").count(),
              0,
              `${where}: ${open} opens a menu`,
            );
          }
          if (others.includes(open)) {
            await page.locator("[data-room-bar] [data-phone-more]").click();
            const menu = page.locator("[data-phone-more-menu]");
            await menu.waitFor();
            await page.waitForTimeout(400);
            const call = await menu
              .locator('[data-phone-more-item="call"]')
              .count();
            const plain = await menu
              .locator('[data-phone-more-item="call-plain"]')
              .count();
            assert.deepEqual(
              await menu
                .locator("[data-phone-more-item]")
                .evaluateAll((items) =>
                  items.map((item) =>
                    item.getAttribute("data-phone-more-item"),
                  ),
                ),
              [
                "link",
                "rename",
                "kill",
                ...(call ? ["call"] : []),
                ...(plain ? ["call-plain"] : []),
                ...others,
              ],
              `${where}: ⋮'s items and order (msgs 3651, 5130)`,
            );
            assert.deepEqual(
              await menu
                .locator("[data-phone-more-section]")
                .evaluateAll((items) =>
                  items.map((item) =>
                    item.getAttribute("data-phone-more-section"),
                  ),
                ),
              ["status", "thread", ...(call ? ["call"] : []), "panes"],
              `${where}: ⋮'s sections (msgs 5130, 5173)`,
            );
            for (const pane of barPanes)
              assert.equal(
                await menu.locator(`[data-phone-more-item="${pane}"]`).count(),
                0,
                `${where}: ${pane} is under ⋮, not in the foot bar`,
              );
            if (open === others[0]) {
              await page.screenshot({
                path: join(
                  out,
                  `phone-thread-bar-${where}-more-menu-${scheme}-390.png`,
                ),
              });
              shots.push(
                `phone-thread-bar-${where}-more-menu-${scheme}-390.png`,
              );
            }
            await menu.locator(`[data-phone-more-item="${open}"]`).click();
            await page.waitForTimeout(700);
            assert.equal(
              await page
                .locator("[data-room-layout]")
                .getAttribute("data-pane"),
              open,
              `${where}: ⋮ › ${open} does not open its pane`,
            );
          }
          const items = await bar
            .locator("[data-phone-thread-item]")
            .evaluateAll((list) =>
              list.map((item) => ({
                id: item.getAttribute("data-phone-thread-item"),
                filled:
                  item.querySelector("svg")?.getAttribute("fill") ===
                  "currentColor",
                pill: !!item.querySelector('[data-rail-pill="selected"]'),
              })),
            );
          for (const item of items) {
            const on = item.id === lit;
            assert.equal(
              item.filled,
              on,
              `${where}/${open}: ${item.id} filled`,
            );
            assert.equal(item.pill, on, `${where}/${open}: ${item.id} bar`);
          }
          await page.screenshot({
            path: join(
              out,
              `phone-thread-bar-${where}-${open}-${scheme}-390.png`,
            ),
          });
          shots.push(`phone-thread-bar-${where}-${open}-${scheme}-390.png`);
        }
        await bar.locator('[data-phone-thread-item="chat"]').click();
        await page.waitForTimeout(700);
        assert.equal(
          await bar
            .locator('[data-phone-thread-item="chat"]')
            .getAttribute("aria-current"),
          "page",
          `${where}: Chat does not go back to the conversation`,
        );
        // ⋮'s Status section (Gimenes, df22340d msgs 3651, 5173): the four states on top of ⋮, the current one
        // checked; a tap sets it and closes ⋮. "Fazendo" shows at once (optimistic) and after a reload. The dark run
        // starts from the light run's "Fazendo": it goes back to "A fazer" first.
        if (where === "room") {
          const more = page.locator("[data-room-bar] [data-phone-more]");
          const menu = page.locator("[data-phone-more-menu]");
          const section = menu.locator('[data-phone-more-section="status"]');
          const openStatus = async () => {
            await more.click();
            await section.waitFor();
            await page.waitForTimeout(400);
            const choices = section.locator("[data-epic-status-choice]");
            assert.deepEqual(
              await choices.evaluateAll((items) =>
                items.map((item) =>
                  item.getAttribute("data-epic-status-choice"),
                ),
              ),
              ["todo", "doing", "review", "done"],
              `${where}: ⋮'s Status states`,
            );
            return await choices.evaluateAll((items) =>
              items
                .filter((item) => item.querySelector("use[href$='#check']"))
                .map((item) => item.getAttribute("data-epic-status-choice")),
            );
          };
          const pick = async (status: string) => {
            await openStatus();
            await section
              .locator(`[data-epic-status-choice="${status}"]`)
              .click();
            await menu.waitFor({ state: "detached" });
          };
          const before = await openStatus();
          await page.keyboard.press("Escape");
          await menu.waitFor({ state: "detached" });
          if (before[0] === "doing") await pick("todo");
          await pick("doing");
          const now = await openStatus();
          assert.deepEqual(
            now,
            ["doing"],
            `${where}: ⋮ checks ${now.join(",")}, not Fazendo`,
          );
          await page.screenshot({
            path: join(out, `phone-thread-status-${scheme}-390.png`),
          });
          shots.push(`phone-thread-status-${scheme}-390.png`);
          await page.keyboard.press("Escape");
          await menu.waitFor({ state: "detached" });
          await page.reload({ waitUntil: "networkidle" });
          await bar.waitFor();
          const saved = await openStatus();
          assert.deepEqual(
            saved,
            ["doing"],
            `${where}: Fazendo is not saved (${saved.join(",")})`,
          );
          await page.keyboard.press("Escape");
          await menu.waitFor({ state: "detached" });
        }
        // The keyboard (msg 3238): a tap on the composer does not move it (the bar hides with the keyboard, not the
        // focus); the bar and its row hide while the keyboard is open and come back as soon as it goes without a blur;
        // nothing is typed. The Inbox ("chat", #1379) has no field until your agent is on, only its card.
        const field = page
          .locator(
            "[data-room-composer] [contenteditable], [data-room-composer] textarea",
          )
          .first();
        if (where === "room") {
          const keyboard = (px: number | null) =>
            page.evaluate(
              (px) =>
                (
                  window as unknown as {
                    __keyboard(px: number | null): void;
                  }
                ).__keyboard(px),
              px,
            );
          const before = (await field.boundingBox())!;
          await page.touchscreen.tap(
            before.x + 40,
            before.y + before.height - 4,
          );
          await page.waitForTimeout(200);
          assert.ok(
            await field.evaluate((node) => node === document.activeElement),
            `${where}: the tap does not focus the composer`,
          );
          assert.equal(
            (await field.boundingBox())!.y,
            before.y,
            `${where}: the composer moves under the finger at the tap`,
          );
          assert.ok(
            await bar.isVisible(),
            `${where}: the bar hides before the keyboard`,
          );
          await keyboard(500);
          await page.waitForTimeout(200);
          assert.ok(
            !(await bar.isVisible()),
            `${where}: the bar shows over the keyboard`,
          );
          await page.screenshot({
            path: join(out, `phone-keyboard-open-${scheme}-390.png`),
          });
          shots.push(`phone-keyboard-open-${scheme}-390.png`);
          await keyboard(null);
          await page.waitForTimeout(200);
          assert.ok(
            await field.evaluate((node) => node === document.activeElement),
            `${where}: the composer lost the focus (the fake keyboard blurred it)`,
          );
          assert.ok(
            await bar.isVisible(),
            `${where}: the bar does not come back when the keyboard closes`,
          );
          const after = (await page
            .locator("[data-room-composer]")
            .boundingBox())!;
          const shown = (await bar.boundingBox())!;
          assert.ok(
            Math.abs(after.y + after.height - shown.y) <= 2,
            `${where}: the composer is not back on the bar (${after.y + after.height} vs ${shown.y})`,
          );
          assert.equal(
            await field.inputValue(),
            "",
            `${where}: the keyboard typed in the composer`,
          );
          await page.screenshot({
            path: join(out, `phone-keyboard-closed-${scheme}-390.png`),
          });
          shots.push(`phone-keyboard-closed-${scheme}-390.png`);
        }
        if (where === "room") {
          // The room's main (Gimenes, df22340d msgs 3279, 3283, 3328; Gui msg 3327): the title stays plain, the top
          // bar is ← title · Busca · ⋮ (no Threads button), and the foot bar is the thread's: Doc · Threads · Chat ·
          // Apps · Arquivos with Chat open; ⋮'s Link is the room's. Threads opens the panel with the room's threads, and a
          // thread's row there opens the thread.
          await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
          const mainBar = page.locator("[data-phone-thread-bar]");
          await mainBar.waitFor();
          assert.deepEqual(
            await mainBar
              .locator("[data-phone-thread-item]")
              .evaluateAll((items) =>
                items.map((item) =>
                  item.getAttribute("data-phone-thread-item"),
                ),
              ),
            ["doc", "threads", "chat", "apps", "files"],
            "main: the foot bar's items",
          );
          assert.equal(
            await mainBar
              .locator('[data-phone-thread-item="chat"]')
              .getAttribute("aria-current"),
            "page",
            "main: Chat is not the open item",
          );
          assert.deepEqual(
            await page.locator("[data-room-bar]").evaluate((header) => {
              const title = header.querySelector("[data-phone-title]")!;
              return [...header.querySelectorAll("button")]
                .filter(
                  (button) =>
                    button.checkVisibility() &&
                    title.compareDocumentPosition(button) &
                      Node.DOCUMENT_POSITION_FOLLOWING &&
                    !title.contains(button),
                )
                .map((button) =>
                  button.hasAttribute("data-phone-search")
                    ? "search"
                    : button.hasAttribute("data-phone-more")
                      ? "more"
                      : button.outerHTML.slice(0, 80),
                );
            }),
            ["search", "more"],
            "main: the top bar's buttons after the title (msgs 3279, 3327)",
          );
          assert.equal(
            await page.locator("[data-phone-threads]").count(),
            0,
            "main: a Threads button in the top bar",
          );
          assert.equal(
            await page
              .locator("[data-room-bar] [data-phone-title]")
              .evaluate((node) => node.tagName === "BUTTON"),
            false,
            "main: the title is a button",
          );
          await page.screenshot({
            path: join(out, `phone-main-bar-${scheme}-390.png`),
          });
          shots.push(`phone-main-bar-${scheme}-390.png`);
          await phoneMoreLink(
            page,
            "Copiar link da sala",
            "main",
            join(out, `phone-main-more-${scheme}-390.png`),
          );
          shots.push(`phone-main-more-${scheme}-390.png`);
          await page.keyboard.press("Escape");
          const first = mainBar.locator('[data-phone-thread-item="threads"]');
          await first.click();
          const panel = page.locator("[data-room-threads-panel]");
          await panel.getByText(threadName).first().waitFor();
          await page.waitForTimeout(700);
          await page.screenshot({
            path: join(out, `phone-main-threads-panel-${scheme}-390.png`),
          });
          shots.push(`phone-main-threads-panel-${scheme}-390.png`);
          await panel.getByText(threadName).first().tap();
          await page.waitForURL((url) => url.searchParams.get("t") === id);
          await page.waitForTimeout(700);
          assert.equal(
            await panel.count(),
            0,
            "main: the panel stays open on a thread",
          );
        }
        await context.close();
      }
  }
  if (flag("inbox-room")) {
    // The Inbox opens the room itself beside its list (`?inbox=1`, RoomScene): a room with three open threads of
    // yours; at 1440 px light and dark `/`, which lands in the smart Inbox with Pra você's list beside it (no old
    // landing), a thread open beside it, a send (dimmed while it goes, as in the
    // room) and ⌘⇧E (Done: its row goes and the next thread opens); the phone at 390 px opens the room alone.
    const seed = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title: "Produto" }),
    });
    const { id: product } = (await made.json()) as { id: string };
    await seed.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
    const threads = [
      "Pagamentos com Pix",
      "Deploy da API nova",
      "Lançamento de janeiro",
    ].map((title) => ({ id: crypto.randomUUID().slice(0, 8), title }));
    await commands(
      seed,
      product,
      threads.flatMap((thread) => [
        { t: "epic", title: thread.title, id: thread.id },
        {
          t: "msg",
          thread: thread.id,
          text: `Abri esta thread: ${thread.title}.`,
          client_id: crypto.randomUUID(),
        },
      ]),
    );
    // A test colleague answers in two of the threads: they are unread for you (a red number, and the notice names
    // them).
    const domain =
      (
        (await (await fetch(`${base}/api/me`)).json()) as { email: string }
      ).email.split("@")[1] ?? "";
    const colleague = `bia@${domain}`;
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO members (book_id, email) VALUES ('${product}', '${colleague}')`}`.quiet();
    const bia = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await bia.goto(`${base}/api/dev/as?email=${encodeURIComponent(colleague)}`);
    await bia.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
    await commands(
      bia,
      product,
      [threads[2]!, threads[0]!].map((thread, index) => ({
        t: "msg",
        thread: thread.id,
        text: index
          ? "O Pix já passou na homologação."
          : "Podemos lançar na segunda?",
        client_id: crypto.randomUUID(),
      })),
    );
    await bia.close();
    await seed.close();
    const row = (page: Page, thread: string) =>
      page.locator(`[data-thread-inbox-row="${product}/${thread}"]`);
    for (const scheme of ["light", "dark"] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        colorScheme: scheme,
        locale: "pt-BR",
        permissions: ["clipboard-read", "clipboard-write"],
      });
      const page = await context.newPage();
      // `/` lands in the smart Inbox's room (Pamela, 2026-12-17), Pra você's list beside it; no old landing
      // (HomeNotice).
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      await page.waitForURL(/\/b\/si[0-9a-f]{20}/);
      await page.locator("[data-list-pill=all]").click();
      await row(page, threads[0]!.id).waitFor();
      assert.equal(
        await page.locator("[data-home-notice]").count(),
        0,
        "`/` draws the old Inbox landing",
      );
      await page.mouse.move(900, 860);
      await page.waitForTimeout(600);
      await page.screenshot({
        path: join(out, `inbox-landing-1440-${scheme}.png`),
      });
      shots.push(`inbox-landing-1440-${scheme}.png`);
      await row(page, threads[scheme === "light" ? 1 : 0]!.id).click();
      await page
        .locator("[data-home-workspace] [data-composer] textarea")
        .waitFor();
      assert.match(
        page.url(),
        /inbox=1/,
        "the Inbox opens the room beside the list",
      );
      // No ✕ in the Inbox chat's top bar (Gimenes msg 3100): Esc closes the thread, the list stays beside it.
      assert.equal(
        await page.locator("[data-room-bar] [data-inbox-close]").count(),
        0,
        `the Inbox chat's top bar has a ✕ (${scheme})`,
      );
      await assertStatusLeadsRight(page, `Inbox chat, ${scheme}`);
      // The Inbox's thread has the room thread's buttons (Gimenes msg 3140), and its link is the thread's.
      const opened = threads[scheme === "light" ? 1 : 0]!.id;
      const inboxButtons = await barButtons(page);
      assert.equal(
        await copiedFromBar(
          page,
          "Copiar link da thread",
          `bar-inbox-thread-${scheme}.png`,
        ),
        `${base}/b/${product}?t=${opened}`,
        `the Inbox chat's link is not the thread's (${scheme})`,
      );
      {
        const room = await context.newPage();
        await room.goto(`${base}/b/${product}?t=${opened}`, {
          waitUntil: "networkidle",
        });
        await room.locator("[data-room-bar] [data-room-home]").waitFor();
        await assertStatusLeadsRight(room, `room thread, ${scheme}`);
        await room.waitForTimeout(600);
        // The same buttons, but the star: only in a room (Gimenes msg 3167).
        const roomButtons = await barButtons(room);
        const star = (name: string) =>
          name === "Favoritar sala" || name === "Tirar dos favoritos";
        assert.ok(
          roomButtons.some(star),
          `the room thread's bar has no star (${scheme})`,
        );
        assert.ok(
          !inboxButtons.some(star),
          `the Inbox chat's bar has the star (${scheme})`,
        );
        assert.deepEqual(
          inboxButtons,
          roomButtons.filter((name) => !star(name)),
          `the Inbox chat's bar has other buttons than the thread in the room (${scheme})`,
        );
        for (const name of [
          "Copiar link da thread",
          "Webhooks",
          "Convidar pessoas",
        ])
          assert.ok(
            inboxButtons.includes(name),
            `the Inbox chat's bar has no ${name} (${scheme})`,
          );
        assert.equal(
          await copiedFromBar(
            room,
            "Copiar link da thread",
            `bar-room-thread-${scheme}.png`,
          ),
          `${base}/b/${product}?t=${opened}`,
          `the room thread's link is not the thread's (${scheme})`,
        );
        await room.screenshot({
          path: join(out, `inbox-room-thread-in-room-1440-${scheme}.png`),
        });
        shots.push(`inbox-room-thread-in-room-1440-${scheme}.png`);
        // The room's main view copies the room's link.
        await room.locator("[data-room-bar] [data-room-home]").click();
        await room.waitForURL((url) => !url.searchParams.has("t"));
        assert.equal(
          await copiedFromBar(
            room,
            "Copiar link da sala",
            `bar-room-main-${scheme}.png`,
          ),
          `${base}/b/${product}`,
          `the room's main link is not the room's (${scheme})`,
        );
        await room.close();
      }
      await page.bringToFront();
      await page.mouse.move(900, 400);
      await page.waitForTimeout(600);
      await page.screenshot({
        path: join(out, `inbox-room-1440-${scheme}.png`),
      });
      shots.push(`inbox-room-1440-${scheme}.png`);
      if (scheme === "light") {
        await send(page, "Revisei, está certo.");
        await page.screenshot({ path: join(out, "inbox-room-sent-1440.png") });
        shots.push("inbox-room-sent-1440.png");
        await page.locator("[data-epic-status]").first().click();
        await page.locator('[data-epic-status-choice="done"]').first().click();
        // Done: the next row of the list opens in its place.
        await page.waitForURL(
          (url) =>
            url.searchParams.has("t") &&
            url.searchParams.get("t") !== threads[1]!.id,
        );
        await page.waitForTimeout(600);
        await page.screenshot({ path: join(out, "inbox-room-done-1440.png") });
        shots.push("inbox-room-done-1440.png");
      }
      if (scheme === "dark") {
        // With no ✕, Esc (out of the composer, no tooltip open) closes the thread: the list stays, and beside it
        // the smart Inbox, as with nothing open.
        await page.mouse.move(900, 400);
        await page.waitForTimeout(300);
        await page.evaluate(() =>
          (document.activeElement as HTMLElement | null)?.blur(),
        );
        await page.keyboard.press("Escape");
        await page.waitForURL((url) => !url.searchParams.has("inbox"));
      }
      await context.close();
    }
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
    });
    const phone = await context.newPage();
    await phone.goto(`${base}/?inbox`, { waitUntil: "networkidle" });
    await row(phone, threads[0]!.id).tap();
    await phone.locator("[data-composer]").first().waitFor();
    assert.doesNotMatch(phone.url(), /inbox=1/, "a phone opens the room alone");
    await phone.waitForTimeout(600);
    await phone.screenshot({ path: join(out, "inbox-room-390.png") });
    shots.push("inbox-room-390.png");
    await context.close();
  }
  if (flag("inbox-waits")) {
    // The Inbox in two parts (Viktor): "Esperam por você" on top, each row with its priority, reason, the request's
    // words and the next action; "Só acompanhando" under it. A room "Produto" with three threads of yours; a test
    // colleague asks you in one (an m wait, written in local D1 as the waits reader writes it), your agent asks in
    // another (an a wait), and the third is a weekly report by the colleague's agent that says something waits on
    // "você" (its own human: no wait, test data in the page's Inbox read). At 1440 px (pt light and dark, en light):
    // the list, j's focus on the first row, Enter (the thread opens at the unread line, msg 3748), Alt+↓ (the next
    // row opens). At 390 px the phone's list.
    const seed = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title: "Produto" }),
    });
    const { id: product } = (await made.json()) as { id: string };
    await seed.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
    const [contract, deploy, report] = [
      "Contrato do cliente",
      "Deploy da API nova",
      "Progresso da semana",
    ].map((title) => ({ id: crypto.randomUUID().slice(0, 8), title }));
    await commands(
      seed,
      product,
      [contract!, deploy!, report!].flatMap((thread) => [
        { t: "epic", title: thread.title, id: thread.id },
        {
          t: "msg",
          thread: thread.id,
          text:
            thread === deploy
              ? "Pode rodar a migração no staging."
              : `Abri esta thread: ${thread.title}.`,
          client_id: crypto.randomUUID(),
        },
      ]),
    );
    await seed.close();
    // The closed page leaves the room: else it stays "here" for 75 s and reads Bia's lines for you (readOnPost).
    await fetch(`${base}/api/rpc`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify([
        {
          jsonrpc: "2.0",
          id: 1,
          method: "room.here",
          params: { room: product, here: false },
        },
      ]),
    });
    const mine = (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email;
    const colleague = `bia@${mine.split("@")[1] ?? ""}`;
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO members (book_id, email) VALUES ('${product}', '${colleague}')`}`.quiet();
    const bia = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await bia.goto(`${base}/api/dev/as?email=${encodeURIComponent(colleague)}`);
    await bia.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
    const ask = "Pode revisar a cláusula 3 do contrato até amanhã?";
    const weekly =
      "Resumo da semana: o mais importante esperando você é fechar a revisão do plano.";
    await commands(bia, product, [
      {
        t: "msg",
        thread: contract!.id,
        text: "Mandei a versão nova do contrato.",
        client_id: crypto.randomUUID(),
      },
      {
        t: "msg",
        thread: contract!.id,
        text: ask,
        client_id: crypto.randomUUID(),
      },
    ]);
    // The report: a line of the colleague's that makes its thread unread for you.
    await commands(bia, product, [
      {
        t: "msg",
        thread: report!.id,
        text: weekly,
        client_id: crypto.randomUUID(),
      },
    ]);
    /** A message's id, as the room draws it to the colleague (opening it as you would read it, and clear the ask). */
    const messageId = async (thread: string, text: string) => {
      await bia.goto(`${base}/b/${product}?t=${thread}`, {
        waitUntil: "networkidle",
      });
      const node = bia
        .locator("[data-chat-message]", { hasText: text })
        .first();
      await node.waitFor();
      return Number(await node.getAttribute("data-chat-message"));
    };
    const askId = await messageId(contract!.id, ask);
    const deployId = await messageId(deploy!.id, "Pode rodar a migração");
    // The waits as the room writes them: Jev's ask for you (m) and your agent's question (a, under 15 minutes old).
    const now = Date.now();
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR REPLACE INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('${product}', 'm${askId}', '${mine}', '${contract!.id}', '${contract!.title}', '${colleague}', '${ask}', ${now - 3_600_000})`}`.quiet();
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR REPLACE INTO waits (book_id, ref, email, thread, topic, author, text, ts, via) VALUES ('${product}', 'a${deployId}', '${mine}', '${deploy!.id}', '${deploy!.title}', '', '❓ Seu Claude pergunta: rodo a migração no staging agora ou espero o deploy?', ${now}, 'claude')`}`.quiet();
    await bia.close();
    // Written straight to D1, the waits made no poke: a setting's save pokes your /api/me, so the app reads them. They
    // go in after the colleague's last line: a line clears the asks of whoever has the room open, up to it.
    const poked = await fetch(`${base}/api/me/auto-approve`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ on: false }),
    });
    assert.ok(poked.ok, `auto-approve: ${poked.status}`);
    const row = (page: Page, thread: string) =>
      page.locator(`[data-thread-inbox-row="${product}/${thread}"]`);
    const keyHome = async (page: Page) => {
      // The report's last line is the colleague's agent's (test data: the dev server has no agent of hers).
      await page.route(/\/api\/inbox\/threads/, async (route) => {
        const response = await route.fetch();
        const data = (await response.json()) as {
          threads: { thread: string; last: Record<string, unknown> | null }[];
        };
        for (const item of data.threads)
          if (item.thread === report!.id && item.last)
            Object.assign(item.last, {
              kind: "agent",
              name: "Claude",
              via: "claude",
            });
        await route.fulfill({ response, json: data });
      });
      await page.goto(`${base}/?inbox`, { waitUntil: "networkidle" });
      await row(page, report!.id).waitFor();
      // /api/me may come after the threads: the asks are drawn once it is in.
      await page
        .locator(
          `[data-thread-inbox-row$="/${contract!.id}"][data-inbox-waiting]`,
        )
        .waitFor();
    };
    for (const [scheme, locale] of [
      ["light", "pt-BR"],
      ["dark", "pt-BR"],
      ["light", "en-US"],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        colorScheme: scheme,
        locale,
      });
      const page = await context.newPage();
      await keyHome(page);
      const name = `inbox-waits-1440-${scheme}${locale === "en-US" ? "-en" : ""}`;
      // The three threads are listed, and the two asks are marked as waiting on you. The list no longer puts the
      // asks on top (inboxSections has had no caller since the Inbox moved to one list ordered by time): this checks
      // what the list shows, not an order it no longer has.
      const keys = await page
        .locator("[data-thread-inbox-row]")
        .evaluateAll((rows) =>
          rows.map((r) => r.getAttribute("data-thread-inbox-row")),
        );
      assert.deepEqual(
        keys
          .filter((key) =>
            [contract!.id, deploy!.id, report!.id].some((id) =>
              key?.endsWith(`/${id}`),
            ),
          )
          .sort(),
        [deploy!.id, contract!.id, report!.id]
          .map((id) => `${product}/${id}`)
          .sort(),
        "the three threads are listed",
      );
      for (const id of [contract!.id, deploy!.id])
        assert.notEqual(
          await row(page, id).getAttribute("data-inbox-waiting"),
          null,
          `the ask in ${id} waits on you`,
        );
      // No priority pill on a row (Pamela, 2026-12-17): the priority shows only in chat's summary.
      assert.equal(
        await page.locator("[data-inbox-priority]").count(),
        0,
        "no priority pill in Pra você",
      );
      await page.mouse.move(900, 860);
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(out, `${name}.png`) });
      shots.push(`${name}.png`);
      if (scheme === "dark" || locale === "en-US") {
        await context.close();
        continue;
      }
      // j walks the list down to the colleague's ask: the focus ring is on its row.
      await page.locator("body").click({ position: { x: 900, y: 860 } });
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press("j");
        if (
          await row(page, contract!.id).evaluate(
            (node) => node === document.activeElement,
          )
        )
          break;
      }
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, "inbox-waits-focus-1440.png") });
      shots.push("inbox-waits-focus-1440.png");
      // Enter opens its thread by the one open rule (msg 3748): no #m, the ask is in the thread.
      await page.keyboard.press("Enter");
      await page.waitForURL(
        (url) => url.searchParams.get("t") === contract!.id && !url.hash,
        { waitUntil: "commit" },
      );
      await page
        .locator(`[data-home-workspace] [data-chat-message="${askId}"]`)
        .waitFor();
      // It lands at the unread line over Bia's two lines, as any open (no #m, so nothing is lit).
      await page
        .locator("[data-home-workspace] [data-unread-divider]")
        .waitFor();
      assert.equal(
        await page
          .locator(`[data-home-workspace] [data-unread-divider]`)
          .getAttribute("data-unread-count"),
        "2",
        "the ask row opens at the unread line",
      );
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(out, "inbox-waits-open-1440.png") });
      shots.push("inbox-waits-open-1440.png");
      // Alt+↓ from the composer: the next row opens.
      await page.keyboard.press("Alt+ArrowDown");
      await page.waitForURL(
        (url) => url.searchParams.get("t") !== contract!.id,
        { waitUntil: "commit" },
      );
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(out, "inbox-waits-next-1440.png") });
      shots.push("inbox-waits-next-1440.png");
      await context.close();
    }
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
    });
    const phone = await context.newPage();
    await keyHome(phone);
    await phone.waitForTimeout(600);
    await phone.screenshot({ path: join(out, "inbox-waits-390.png") });
    shots.push("inbox-waits-390.png");
    // Bia writes again in the ask's thread; a tap on its row opens the thread at the unread line, not at #m (msg 3748).
    const again = await fetch(`${base}/api/books/${product}/post`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(colleague)}`,
      },
      body: JSON.stringify({
        text: "Conseguiu olhar a cláusula 3?",
        thread: contract!.id,
      }),
    });
    assert.ok(again.ok, `colleague post: ${again.status}`);
    await keyHome(phone);
    await row(phone, contract!.id).click();
    await phone.waitForURL(
      (url) => url.searchParams.get("t") === contract!.id && !url.hash,
      { waitUntil: "commit" },
    );
    const line = phone.locator("[data-unread-divider]");
    await line.waitFor();
    assert.ok(Number(await line.getAttribute("data-unread-count")) >= 1);
    await phone.waitForTimeout(600);
    await phone.screenshot({ path: join(out, "inbox-waits-open-390.png") });
    shots.push("inbox-waits-open-390.png");
    await context.close();
  }
  if (flag("inbox-invites")) {
    // Invites and message requests on top of the home Inbox (Pamela, 2026-12-09): a pending room invite and a
    // message request, faked in the page's /api/me (test data only; a real one needs a second account's room).
    // The home at 1440 px ("Pra você") in Portuguese and English, and the phone's Inbox (/?inbox) at 390 px.
    const fake = (page: Page) =>
      page.route(/\/api\/me(\?|$)/, async (route) => {
        const response = await route.fetch();
        const me = (await response.json()) as Record<string, unknown>;
        await route.fulfill({
          response,
          json: {
            ...me,
            invites: [
              {
                book_id: "zzzzzz",
                title: "Viagem de teste",
                icon: null,
                inviter: "bia@example.test",
                inviter_name: "Bia Teste",
                inviter_avatar: null,
                people: 3,
                created_at: Date.now(),
              },
            ],
            requests: [
              {
                email: "caio@example.test",
                name: "Caio Teste",
                avatar: null,
                msg: "Oi! Posso falar com você?",
              },
            ],
          },
        });
      });
    const invite = '[data-home-invites] [data-request="room:zzzzzz"]';
    const request = '[data-home-invites] [data-request="dm:caio@example.test"]';
    for (const locale of ["pt-BR", "en-US"] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale,
      });
      const wide = await context.newPage();
      await fake(wide);
      await wide.goto(`${base}/`, { waitUntil: "networkidle" });
      await wide.locator(invite).waitFor();
      await wide.locator(request).waitFor();
      await wide.waitForTimeout(400);
      const file = `inbox-invites-${locale === "pt-BR" ? "pt" : "en"}-1440.png`;
      await wide.screenshot({ path: join(out, file) });
      shots.push(file);
      await context.close();
    }
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
    });
    const phone = await context.newPage();
    await fake(phone);
    await phone.goto(`${base}/?inbox`, { waitUntil: "networkidle" });
    await phone.locator(invite).waitFor();
    await phone.locator(request).waitFor();
    assert.equal(
      await phone.locator("[data-home-inbox-zero]").count(),
      0,
      "the phone's Inbox shows Tudo em dia with an invite waiting",
    );
    assert.equal(
      await phone.getByText("Nada esperando você").count(),
      0,
      "the phone's Inbox says nothing waits under an invite",
    );
    await phone.waitForTimeout(400);
    await phone.screenshot({ path: join(out, "inbox-invites-390.png") });
    shots.push("inbox-invites-390.png");
    await context.close();
  }
  if (flag("inbox-tabs")) {
    // The Inbox's tabs (Pra você | DMs) are the room sidebar's filter pills, with no summed unread number, and DMs is
    // Pra você's pattern: one list by time, "Você" among the others (Pamela, as the desktop app, chat-desktop#210).
    // Test data: 18 unread in a thread of the test room (faked in the page's /api/me), and three DMs by time: Bruno
    // (newest, unread), "Você", then Caio. At 1440 px, light and dark, Portuguese and English: the home on each tab,
    // the sidebar's top, and a thread from Pra você then DMs.
    const json = (email?: string) => ({
      "content-type": "application/json",
      origin: base,
      ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
    });
    const post = async (path: string, body: unknown, email?: string) => {
      const response = await fetch(`${base}${path}`, {
        method: "POST",
        headers: json(email),
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${path}: ${response.status}`);
      return (await response.json()) as { id?: string };
    };
    const { email: ana, dm: own } = (await me.clone().json()) as {
      email: string;
      dm: string;
    };
    const secret = (await Bun.file(".dev.vars").text()).match(
      /^SESSION_SECRET=["']?([^"'\n]+)/m,
    )?.[1];
    if (!secret)
      throw new Error("inbox-tabs: SESSION_SECRET is not in .dev.vars");
    const dmWith = async (email: string, name: string) => {
      // A DM needs a shared room; the first open makes it (src/dm.ts, openDm).
      await post(`/api/books/${room}/members`, { email });
      await post("/api/me", { name }, email);
      await post(`/api/books/${room}/invite`, { yes: true }, email);
      const id = await dmId({ SESSION_SECRET: secret } as never, ana, email);
      const opener = await browser.newPage();
      await opener.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
      await opener.close();
      return id;
    };
    const caio = await dmWith("caio@example.test", "Caio Teste");
    const bruno = await dmWith("bruno@example.test", "Bruno Teste");
    await post(
      `/api/books/${caio}/post`,
      { text: "Fechado, obrigado!", thread: "main" },
      "caio@example.test",
    );
    const reader = await browser.newPage();
    await reader.goto(`${base}/b/${caio}`, { waitUntil: "networkidle" });
    await reader.waitForTimeout(800);
    await reader.close();
    const self = await browser.newPage();
    await self.goto(`${base}/b/${own}`, { waitUntil: "networkidle" });
    await self.close();
    await post(`/api/books/${own}/post`, {
      text: "Lembrar do deploy",
      thread: "main",
    });
    await post(
      `/api/books/${bruno}/post`,
      { text: "Você viu o relatório?", thread: "main" },
      "bruno@example.test",
    );
    // A thread for you in the test room, and the room starred: Pra você opens the thread beside the list, then DMs
    // (Pamela: it drew the old Inbox landing beside the DMs, and Favoritos on top of them).
    const thread = crypto.randomUUID().slice(0, 8);
    const seed = await browser.newPage();
    await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await commands(seed, room, [
      { t: "epic", title: "Pagamentos com Pix", id: thread },
      {
        t: "msg",
        thread,
        text: "Abri esta thread.",
        client_id: crypto.randomUUID(),
      },
    ]);
    await seed.close();
    await post(`/api/books/${room}/favorite`, { favorite: true });
    const fake = (page: Page) =>
      page.route(/\/api\/me(\?|$)/, async (route) => {
        const response = await route.fetch();
        const me = (await response.json()) as Record<string, unknown>;
        await route.fulfill({
          response,
          json: { ...me, counts: { [room]: { e1: 18 } } },
        });
      });
    for (const [scheme, locale] of [
      ["light", "pt-BR"],
      ["dark", "pt-BR"],
      ["light", "en-US"],
      ["dark", "en-US"],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        colorScheme: scheme,
        locale,
      });
      const wide = await context.newPage();
      await fake(wide);
      await wide.goto(`${base}/`, { waitUntil: "networkidle" });
      await wide.locator("[data-list-pills]").waitFor();
      const tag = `${locale === "pt-BR" ? "pt" : "en"}-1440-${scheme}`;
      for (const tab of ["all", "dms"] as const) {
        await wide.locator(`[data-home-tab=${tab}]`).click();
        await wide.locator(`[data-home-pane=${tab}]`).waitFor();
        await wide.waitForTimeout(500);
        const name = tab === "all" ? "inbox-tabs" : "inbox-tabs-dms";
        await wide.screenshot({ path: join(out, `${name}-${tag}.png`) });
        shots.push(`${name}-${tag}.png`);
        const top = await wide.locator("[data-home-sidebar]").boundingBox();
        if (top) {
          await wide.screenshot({
            path: join(out, `${name}-top-${tag}.png`),
            clip: { x: top.x, y: top.y, width: top.width, height: 280 },
          });
          shots.push(`${name}-top-${tag}.png`);
        }
      }
      assert.equal(
        await wide.locator("[data-list-pills] [data-home-tab-count]").count(),
        0,
        "an Inbox tab shows a summed unread number",
      );
      assert.equal(
        await wide
          .locator('[data-list-pills][role="tablist"] [role="tab"]')
          .count(),
        2,
        "the Inbox's tabs are not two filter pills",
      );
      const order = await wide
        .locator("[data-home-pane=dms] li[data-dm]")
        .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-dm")));
      assert.deepEqual(
        order.filter((id) => id === bruno || id === own || id === caio),
        [bruno, own, caio],
        "DMs is not one list by time with Você among them",
      );
      // A thread from Pra você, then DMs: the DMs beside the smart Inbox (as the rail's cube), no old landing, no
      // Favoritos.
      await wide.locator("[data-list-pill=all]").click();
      await wide.locator(`[data-thread-inbox-row="${room}/${thread}"]`).click();
      await wide.waitForURL(/inbox=1/);
      await wide.locator("[data-home-workspace] [data-composer]").waitFor();
      await wide.waitForTimeout(500);
      await wide.screenshot({
        path: join(out, `inbox-tabs-thread-${tag}.png`),
      });
      shots.push(`inbox-tabs-thread-${tag}.png`);
      await wide.locator("[data-list-pill=dms]").click();
      await wide.locator("[data-home-pane=dms]").waitFor();
      await wide.waitForTimeout(1500);
      await wide.screenshot({
        path: join(out, `inbox-tabs-thread-dms-${tag}.png`),
      });
      shots.push(`inbox-tabs-thread-dms-${tag}.png`);
      assert.match(
        wide.url(),
        /\/b\/si[0-9a-f]{20}/,
        "DMs from a thread does not open the smart Inbox",
      );
      assert.equal(
        await wide.locator("[data-home-notice]").count(),
        0,
        "DMs from a thread draws the old Inbox landing",
      );
      assert.equal(
        await wide.locator("[data-favorite-rooms]").count(),
        0,
        "the DMs tab has Favoritos",
      );
      await context.close();
    }
  }
  if (flag("audio")) {
    // The call's microphone and audio output, in the "Mais opções" menu of the stage. A real call needs the SFU,
    // so this opens the call's gallery fixture (web/dev/gallery/CallFixture.svelte, built into dist-gallery/) with
    // test devices in place of enumerateDevices. `output: false` is a browser without setSinkId (Safari, Firefox).
    await $`bun run build:gallery`.quiet();
    const gallery = await serveBuiltGallery("dist-gallery");
    const fixture = `${gallery.base}${galleryPath}?probe=call&n=3&speaking=2`;
    const devices = (page: Page, output: boolean) =>
      page.addInitScript(
        ({ output }) => {
          const list = [
            ["audioinput", "default", "Padrão - Microfone integrado", "g0"],
            ["audioinput", "mic-built-in", "Microfone integrado", "g0"],
            ["audioinput", "mic-headset", "Headset USB de teste", "g1"],
            ["audioinput", "mic-webcam", "Microfone da webcam de teste", "g2"],
            ["audiooutput", "default", "Padrão - Alto-falantes", "g0"],
            ["audiooutput", "out-built-in", "Alto-falantes integrados", "g0"],
            ["audiooutput", "out-headset", "Headset USB de teste", "g1"],
            ["audiooutput", "out-display", "Monitor HDMI de teste", "g3"],
          ].map(([kind, deviceId, label, groupId]) => ({
            kind,
            deviceId,
            label,
            groupId,
          }));
          navigator.mediaDevices.enumerateDevices = async () =>
            list as unknown as MediaDeviceInfo[];
          if (!output)
            delete (HTMLMediaElement.prototype as Partial<HTMLMediaElement>)
              .setSinkId;
        },
        { output },
      );
    const openMenu = async (page: Page) => {
      await page.locator("[data-call-more]").click();
      await page.locator("[data-call-mics]").waitFor();
      await page.waitForTimeout(400);
    };
    const checked = (page: Page, list: string, id: string) =>
      page
        .locator(
          `[data-call-${list}] [data-call-device="${id}"][data-state="checked"]`,
        )
        .waitFor();
    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      const wide = await context.newPage();
      await devices(wide, true);
      await wide.goto(fixture, { waitUntil: "networkidle" });
      await openMenu(wide);
      await checked(wide, "mics", "system");
      await checked(wide, "speakers", "system");
      await wide.screenshot({ path: join(out, "audio-menu-1440.png") });
      shots.push("audio-menu-1440.png");
      // Choose the headset for the two; each choice closes the menu.
      await wide
        .locator('[data-call-mics] [data-call-device="mic-headset"]')
        .click();
      await openMenu(wide);
      await wide
        .locator('[data-call-speakers] [data-call-device="out-headset"]')
        .click();
      // The choice stays on this device: after a reload the menu still has it.
      await wide.reload({ waitUntil: "networkidle" });
      await openMenu(wide);
      await checked(wide, "mics", "mic-headset");
      await checked(wide, "speakers", "out-headset");
      await wide.screenshot({ path: join(out, "audio-chosen-1440.png") });
      shots.push("audio-chosen-1440.png");
      // The browser's echo cancellation off: it stays off after a reload, the other two stay on.
      await wide.locator('[data-call-cleanup="echoCancellation"]').click();
      await wide.reload({ waitUntil: "networkidle" });
      await openMenu(wide);
      // The item draws its check mark (data-state="checked") only while it is on.
      await wide
        .locator(
          '[data-call-cleanup="noiseSuppression"] [data-state="checked"]',
        )
        .waitFor();
      assert.equal(
        await wide
          .locator(
            '[data-call-cleanup="echoCancellation"] [data-state="checked"]',
          )
          .count(),
        0,
        "echo cancellation is still on after the reload",
      );
      await wide.screenshot({ path: join(out, "audio-cleanup-1440.png") });
      shots.push("audio-cleanup-1440.png");
      // A person's volume for me, past 100% (right-click on their tile; the first tile is mine, with no menu): 10 steps of 5% up gives 150%.
      await wide.keyboard.press("Escape");
      await wide.waitForTimeout(400);
      await wide.locator("[data-call-tile]").nth(1).click({ button: "right" });
      await wide.locator("[data-call-volume] [role=slider]").focus();
      for (let i = 0; i < 10; i++) await wide.keyboard.press("ArrowRight");
      await wide.locator("[data-call-volume]", { hasText: "150%" }).waitFor();
      await wide.screenshot({ path: join(out, "audio-volume-1440.png") });
      shots.push("audio-volume-1440.png");
      await context.close();

      const plain = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      const noSink = await plain.newPage();
      await devices(noSink, false);
      await noSink.goto(fixture, { waitUntil: "networkidle" });
      await openMenu(noSink);
      if (await noSink.locator("[data-call-speakers]").count())
        throw new Error("the output list shows without setSinkId");
      await noSink.screenshot({ path: join(out, "audio-no-output-1440.png") });
      shots.push("audio-no-output-1440.png");
      await plain.close();

      const small = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const phone = await small.newPage();
      await devices(phone, true);
      await phone.goto(`${fixture}&phone=1`, { waitUntil: "networkidle" });
      await openMenu(phone);
      const box = await phone
        .locator('[data-slot="dropdown-menu-content"]')
        .boundingBox();
      if (!box || box.x < 0 || box.x + box.width > 390)
        throw new Error("the menu does not fit the phone's width");
      await phone.screenshot({ path: join(out, "audio-menu-390.png") });
      shots.push("audio-menu-390.png");
      await small.close();

      // The camera's dialog: a fake camera (Chrome's test device) and a second one in the list, the choice of the
      // camera, and "Espelhar minha imagem na call" on.
      const cams = await chromium.launch({
        args: [
          "--use-fake-ui-for-media-stream",
          "--use-fake-device-for-media-stream",
        ],
      });
      try {
        const page = await (
          await cams.newContext({
            viewport: { width: 1440, height: 900 },
            permissions: ["camera"],
          })
        ).newPage();
        await page.addInitScript(() => {
          const list = navigator.mediaDevices.enumerateDevices.bind(
            navigator.mediaDevices,
          );
          navigator.mediaDevices.enumerateDevices = async () => [
            ...(await list()),
            {
              kind: "videoinput",
              deviceId: "cam-usb",
              label: "Webcam USB de teste",
              groupId: "g9",
            } as MediaDeviceInfo,
          ];
        });
        await page.goto(fixture, { waitUntil: "networkidle" });
        await page.locator("[data-call-more]").click();
        await page.locator("[data-call-camera-settings]").click();
        await page.locator("[data-camera-choice]").waitFor();
        await page.locator("[data-camera-mirror]").click();
        await page
          .locator('[data-camera-mirror][data-state="checked"]')
          .waitFor();
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(out, "camera-dialog-1440.png") });
        shots.push("camera-dialog-1440.png");
        await page.locator("[data-camera-choice]").click();
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, "camera-choice-1440.png") });
        shots.push("camera-choice-1440.png");
      } finally {
        await cams.close();
      }
    } finally {
      gallery.server.stop(true);
    }
  }
} finally {
  await browser.close();
}
console.log(`Screens in ${out}: ${[...shots, ...videos].join(", ")}`);

if (flag("publish")) {
  // One folder per branch on the orphan branch `pr-screens`; the repository is public, so test data only.
  const dir = await mkdtemp(join(tmpdir(), "pr-screens-"));
  try {
    const remote = (await $`git config --get remote.origin.url`.text()).trim();
    const exists = (
      await $`git ls-remote --heads origin pr-screens`.text()
    ).trim();
    if (exists)
      await $`git clone --quiet --depth 1 --branch pr-screens ${remote} ${dir}`;
    else
      await $`git init --quiet -b pr-screens ${dir} && git -C ${dir} remote add origin ${remote}`;
    await cp(out, join(dir, name), { recursive: true });
    await $`git -C ${dir} add ${name}`;
    await $`git -C ${dir} commit --quiet -m ${`screens: ${name}`}`;
    await $`git -C ${dir} push --quiet origin pr-screens`;
    const repo = remote.replace(/^.*github\.com[:/]/, "").replace(/\.git$/, "");
    const sha = (await $`git -C ${dir} rev-parse HEAD`.text()).trim();
    console.log("\n## Screens\n");
    for (const file of shots)
      console.log(
        `![${file}](https://raw.githubusercontent.com/${repo}/${sha}/${name}/${file})`,
      );
    // A video does not show inline in a pull request: a link to the file.
    for (const file of videos)
      console.log(
        `[${file}](https://raw.githubusercontent.com/${repo}/${sha}/${name}/${file})`,
      );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * "Encaminhar" (forward, --forward): every state at 1440 and 390 px, and a video of the desktop flow. Two test people
 * talk in a new room (Bruno joins with the dev_as cookie), Ana's message has an image, and the room has a thread.
 * The forward goes to a second new room, "Sala destino", whose composer gets the package; nothing is sent.
 * Then "Copiar" in the bar, at both widths: the bar with Copiar, and the room's "Copiado" after the copy. The run
 * fails if the clipboard does not hold the package.
 */
async function forwardScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const json = (email?: string) => ({
    "content-type": "application/json",
    origin: base,
    ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
  });
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: json(email),
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  const bruno = "bruno@example.test";
  await post("/api/me", { name: "Ana Souza" });
  const { id: source } = await post("/api/books", {
    title: "Evento de fim de ano",
  });
  const { id: target } = await post("/api/books", { title: "Sala destino" });
  await post(`/api/books/${source}/members`, { email: bruno });
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  await post(`/api/books/${source}/invite`, { yes: true }, bruno);
  const say = (text: string, email?: string) =>
    post(`/api/books/${source}/post`, { text, thread: "main" }, email);
  await say(
    "Pessoal, fechei o orçamento do evento: R$ 12 mil no total.",
    bruno,
  );
  await say("Ótimo! Dá pra dividir em duas parcelas?");
  await say("Dá sim. A primeira agora e a segunda depois do evento.", bruno);
  const row = (page: Page, text: string) =>
    page.locator("[data-chat-message]", { hasText: text }).first();

  // Desktop, with a video of the whole flow.
  const video = join(out, "video");
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    // Desktop in Portuguese, the phone in English: both languages of each text.
    locale: "pt-BR",
    recordVideo: { dir: video, size: { width: 1440, height: 900 } },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const desk = await context.newPage();
  await desk.goto(`${base}/b/${source}`, { waitUntil: "networkidle" });
  // Ana's message with an image (drawn here: test data only).
  const image = await desk.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 270;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#e8f5d0";
    g.fillRect(0, 0, 480, 270);
    g.fillStyle = "#1f2a10";
    g.font = "bold 32px sans-serif";
    g.fillText("Plano do evento", 32, 70);
    g.font = "24px sans-serif";
    g.fillText("1ª parcela: dezembro", 32, 140);
    g.fillText("2ª parcela: janeiro", 32, 190);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  await desk.locator('[data-composer] input[type="file"]').setInputFiles({
    name: "plano-do-evento.png",
    mimeType: "image/png",
    buffer: Buffer.from(image, "base64"),
  });
  // Sent only once the upload ends (the composer refuses a send with a file on its way).
  await desk.waitForTimeout(1500);
  await send(desk, "Segue o plano com as datas.");
  await say("Perfeito, vou mandar pro financeiro hoje.", bruno);
  await say("Combinado. Obrigada, Bruno!");
  await row(desk, "Combinado. Obrigada").waitFor();
  // A thread in the room, so the picker lists one under "Nesta sala".
  await row(desk, "Dá sim. A primeira").hover();
  await act(row(desk, "Dá sim. A primeira"), "data-start-thread");
  await desk.waitForURL(/[?&]t=/);
  await desk.goto(`${base}/b/${source}`, { waitUntil: "networkidle" });
  await row(desk, "Combinado. Obrigada").waitFor();
  await desk.mouse.move(0, 0);
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  await shot(desk, "forward-room-1440.png");
  await row(desk, "fechei o orçamento").hover();
  await shot(desk, "forward-hover-1440.png");
  await row(desk, "fechei o orçamento").locator("[data-forward]").click();
  await desk.locator("[data-forward-bar] [role=toolbar]").waitFor();
  await desk.mouse.move(0, 0);
  await shot(desk, "forward-one-1440.png");
  await row(desk, "Dá sim. A primeira").click();
  await row(desk, "Segue o plano").click();
  await desk.mouse.move(0, 0);
  await shot(desk, "forward-several-1440.png");
  await row(desk, "Combinado. Obrigada").click({ modifiers: ["Shift"] });
  await desk.mouse.move(0, 0);
  await shot(desk, "forward-range-1440.png");
  await desk.locator("[data-forward-open]").click();
  await desk.locator("[data-forward-picker]").waitFor();
  await shot(desk, "forward-picker-1440.png");
  await desk.keyboard.type("destino");
  await shot(desk, "forward-picker-search-1440.png");
  await desk.locator(`[data-forward-target="${target}:main"]`).click();
  await desk.waitForURL(new RegExp(`/b/${target}`));
  const filled = async (page: Page) => {
    await page.waitForFunction(() =>
      [...document.querySelectorAll("[data-composer] textarea")].some((box) =>
        /^(Encaminhado de|Forwarded from) /.test(
          (box as HTMLTextAreaElement).value,
        ),
      ),
    );
    // The image is uploaded again into this room: its chip settles when the upload ends.
    await page.waitForTimeout(2000);
  };

  await filled(desk);
  await shot(desk, "forward-composer-1440.png");
  // Only the person sends it (Enter): how the forward reads in the destination room.
  await desk.locator("[data-composer] textarea").first().press("End");
  await desk.keyboard.press("Enter");
  await row(desk, "Encaminhado de").waitFor();
  await desk.mouse.move(0, 0);
  await shot(desk, "forward-sent-1440.png");
  // "Copiar": back in the source room, three messages to the clipboard.
  const copied = async (page: Page, pt: boolean) => {
    await page
      .locator("aside[role=status]", { hasText: pt ? "Copiado" : "Copied" })
      .waitFor();
    await page.locator("[data-forward-bar]").waitFor({ state: "detached" });
    const text = await page.evaluate(() => navigator.clipboard.readText());
    const head = pt ? "Encaminhado de Evento de fim de ano" : "Forwarded from";
    const file = pt ? "> Anexo: plano-do-evento.png" : "> Attachment:";
    if (!text.startsWith(head) || !text.includes(file))
      throw new Error(`Copiar: the clipboard holds ${JSON.stringify(text)}`);
  };
  await desk.goto(`${base}/b/${source}`, { waitUntil: "networkidle" });
  await row(desk, "Combinado. Obrigada").waitFor();
  await row(desk, "fechei o orçamento").hover();
  await row(desk, "fechei o orçamento").locator("[data-forward]").click();
  await desk.locator("[data-forward-bar] [role=toolbar]").waitFor();
  await row(desk, "Dá sim. A primeira").click();
  await row(desk, "Segue o plano").click();
  await desk.locator("[data-forward-copy]").hover();
  await shot(desk, "forward-copy-1440.png");
  await desk.locator("[data-forward-copy]").click();
  await copied(desk, true);
  await desk.mouse.move(0, 0);
  await shot(desk, "forward-copied-1440.png");
  await context.close();
  const recorded = await desk.video()?.path();
  if (recorded) {
    await cp(recorded, join(out, "forward-1440.webm"));
    await rm(video, { recursive: true, force: true });
    videos.push("forward-1440.webm");
  }

  // Phone: hold a message for its sheet, then taps (Shift+tap for the range).
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await phone.goto(`${base}/b/${source}`, { waitUntil: "networkidle" });
  await row(phone, "Combinado. Obrigada").waitFor();
  await shot(phone, "forward-room-390.png");
  const held = row(phone, "fechei o orçamento");
  // It can sit above the fold at 390 px: a touch off screen holds nothing.
  await held.scrollIntoViewIfNeeded();
  const box = (await held.boundingBox())!;
  const cdp = await phone.context().newCDPSession(phone);
  const point = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: point,
  });
  await phone.waitForTimeout(700);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await phone.locator("[data-sheet-forward]").waitFor();
  await shot(phone, "forward-sheet-390.png");
  await phone.locator("[data-sheet-forward]").tap();
  await phone.locator("[data-forward-bar] [role=toolbar]").waitFor();
  await shot(phone, "forward-one-390.png");
  await row(phone, "Dá sim. A primeira").tap();
  await row(phone, "Segue o plano").tap();
  await shot(phone, "forward-several-390.png");
  await row(phone, "Combinado. Obrigada").tap({ modifiers: ["Shift"] });
  await shot(phone, "forward-range-390.png");
  await phone.locator("[data-forward-open]").tap();
  await phone.locator("[data-forward-picker]").waitFor();
  await shot(phone, "forward-picker-390.png");
  // Filtered, as on desktop: a dev database with many test rooms lists the new one past the first rooms.
  await phone.keyboard.type("destino");
  await phone.locator(`[data-forward-target="${target}:main"]`).tap();
  await phone.waitForURL(new RegExp(`/b/${target}`));
  await filled(phone);
  await shot(phone, "forward-composer-390.png");
  // "Copiar" on the phone: the bar shows its icon only.
  await phone.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await phone.goto(`${base}/b/${source}`, { waitUntil: "networkidle" });
  await row(phone, "Combinado. Obrigada").waitFor();
  await row(phone, "fechei o orçamento").scrollIntoViewIfNeeded();
  const again = (await row(phone, "fechei o orçamento").boundingBox())!;
  const at = [{ x: again.x + again.width / 2, y: again.y + again.height / 2 }];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: at,
  });
  await phone.waitForTimeout(700);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await phone.locator("[data-sheet-forward]").tap();
  await phone.locator("[data-forward-bar] [role=toolbar]").waitFor();
  await row(phone, "Dá sim. A primeira").tap();
  await row(phone, "Segue o plano").tap();
  await shot(phone, "forward-copy-390.png");
  await phone.locator("[data-forward-copy]").tap();
  await copied(phone, false);
  await shot(phone, "forward-copied-390.png");
}

/**
 * Swipe to reply on images (--swipe-images, Gimenes): a message with two images, at 390 px with touch. A right swipe
 * that starts on an image opens the reply in the composer (light and dark); a vertical swipe on it does not; a tap on
 * it still opens the viewer. The run fails if one of these is not true.
 */
async function swipeImageScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const made = await fetch(`${base}/api/books`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({ title: "Fotos do evento" }),
  });
  if (!made.ok) throw new Error(`create room: ${made.status}`);
  const { id } = (await made.json()) as { id: string };
  const desk = await browser.newPage();
  await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  // Two images drawn here: test data only.
  const drawn = (label: string, color: string) =>
    desk.evaluate(
      ({ label, color }) => {
        const canvas = document.createElement("canvas");
        canvas.width = 480;
        canvas.height = 320;
        const g = canvas.getContext("2d")!;
        g.fillStyle = color;
        g.fillRect(0, 0, 480, 320);
        g.fillStyle = "#1f2a10";
        g.font = "bold 40px sans-serif";
        g.fillText(label, 40, 170);
        return canvas.toDataURL("image/png").split(",")[1]!;
      },
      { label, color },
    );
  await desk.locator('[data-composer] input[type="file"]').setInputFiles([
    {
      name: "palco.png",
      mimeType: "image/png",
      buffer: Buffer.from(await drawn("Palco", "#e8f5d0"), "base64"),
    },
    {
      name: "plateia.png",
      mimeType: "image/png",
      buffer: Buffer.from(await drawn("Plateia", "#d0e4f5"), "base64"),
    },
  ]);
  // Sent only once the uploads end (the composer refuses a send with a file on its way).
  await desk.waitForTimeout(2000);
  await send(desk, "Fotos da montagem de hoje.");
  await desk.close();

  for (const scheme of ["light", "dark"] as const) {
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: scheme,
    });
    await phone.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    const image = phone
      .locator("[data-chat-message]", { hasText: "Fotos da montagem" })
      .locator("[data-message-image]");
    if ((await image.count()) !== 2)
      throw new Error("swipe-images: the message does not show two images");
    await image.nth(1).scrollIntoViewIfNeeded();
    await phone.waitForTimeout(400);
    const box = (await image.nth(1).boundingBox())!;
    const cdp = await phone.context().newCDPSession(phone);
    const drag = async (dx: number, dy: number) => {
      const x = box.x + 24,
        y = box.y + box.height / 2;
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (let i = 1; i <= 10; i++) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x + (dx * i) / 10, y: y + (dy * i) / 10 }],
        });
        await phone.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await phone.waitForTimeout(400);
    };
    const reply = phone.locator("[data-composer-reply]:visible");
    const viewer = phone.locator("[role=dialog]:visible");
    if (scheme === "light") {
      await drag(0, -120);
      if (await reply.count())
        throw new Error("swipe-images: a vertical swipe on an image replied");
      await image.nth(1).scrollIntoViewIfNeeded();
      await image.first().tap();
      await viewer.first().waitFor();
      if (await reply.count())
        throw new Error("swipe-images: a tap on an image replied");
      await phone.keyboard.press("Escape");
      await viewer.first().waitFor({ state: "detached" });
    }
    await drag(120, 0);
    if (!(await reply.count()))
      throw new Error("swipe-images: a right swipe on an image did not reply");
    if (await viewer.count())
      throw new Error("swipe-images: a right swipe on an image opened it");
    await phone.waitForTimeout(400);
    const file = `swipe-image-reply-${scheme}-390.png`;
    await phone.screenshot({ path: join(out, file) });
    shots.push(file);
    await phone.close();
  }
}

/**
 * The recent places in the search dialog (--searchrecent). At 1440 px (Portuguese): after a room's main, one of its
 * threads and a second room, the dialog with nothing typed, the thread after Enter, the dialog there (the second room
 * is first), the second room after Enter, and the dialog after a reload. At 390 px (English): the dialog with nothing
 * typed. The run fails if "Recentes" is not the first group, if the place on screen is in it, if its first row is not
 * the place you were in before and selected, if Enter reloads the page or opens another place, or if typing keeps
 * the group.
 */
async function searchRecentScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const create = async (title: string) => {
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title }),
    });
    if (!made.ok) throw new Error(`create room: ${made.status}`);
    return ((await made.json()) as { id: string }).id;
  };
  const room = await create("Projeto Aurora"),
    other = await create("Sala de apoio"),
    thread = "e0000002",
    topic = "Preparar a demo de sexta";
  const shot = async (page: Page, file: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  /** Opens a place by its address and waits until the device has it as the last place. */
  const visit = async (page: Page, id: string, at = "main") => {
    await page.goto(`${base}/b/${id}${at === "main" ? "" : `?t=${at}`}`, {
      waitUntil: "networkidle",
    });
    await onScreen(page, id, at);
  };
  const onScreen = (page: Page, id: string, at = "main") =>
    page.waitForFunction(
      ({ id, at }) =>
        Object.keys(localStorage).some((key) => {
          if (!key.startsWith("vb.places.")) return false;
          const [last] = JSON.parse(localStorage.getItem(key) ?? "[]") as {
            roomId: string;
            thread: string;
          }[];
          return last?.roomId === id && last.thread === at;
        }),
      { id, at },
    );
  const open = async (page: Page) => {
    await page.keyboard.press("Control+KeyK");
    await page.locator("[data-search] [role=combobox]").waitFor();
    await page.waitForTimeout(500);
  };
  /** The first group is the recent places: these rows (text in each), the first one selected. */
  const recent = async (
    page: Page,
    label: string,
    rows: string[][],
    how: string,
  ) => {
    const group = page.locator("[data-search] [role=rowgroup]").first();
    if ((await group.getAttribute("aria-label")) !== label)
      throw new Error(
        `${how}: the first group is "${await group.getAttribute("aria-label")}"`,
      );
    const options = group.locator("[role=gridcell][id^=result-]");
    if ((await options.count()) !== rows.length)
      throw new Error(`${how}: ${await options.count()} recent places`);
    for (const [index, parts] of rows.entries()) {
      const text = (await options.nth(index).textContent()) ?? "";
      for (const part of parts)
        if (!text.includes(part))
          throw new Error(`${how}: row ${index + 1} reads "${text.trim()}"`);
    }
    if ((await options.first().getAttribute("aria-selected")) !== "true")
      throw new Error(`${how}: the first recent place is not selected`);
  };

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const desk = await context.newPage();
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await commands(desk, room, [{ t: "epic", title: topic, id: thread }]);
  await desk.getByText(topic).first().waitFor();
  await desk.waitForTimeout(2500);
  await visit(desk, room);
  await visit(desk, room, thread);
  await visit(desk, other);
  await open(desk);
  await recent(
    desk,
    "Recentes",
    [
      ["Projeto Aurora", topic],
      ["Projeto Aurora", "sala principal"],
    ],
    "in the second room",
  );
  await shot(desk, "searchrecent-1440.png");
  // Enter goes there inside the app: a reload would lose this mark.
  await desk.evaluate(() => {
    (window as unknown as { kept?: true }).kept = true;
  });
  for (const [turn, back] of [true, false, true].entries()) {
    await desk.keyboard.press("Enter");
    await desk.waitForURL(
      back ? `${base}/b/${room}?t=${thread}` : `${base}/b/${other}`,
    );
    await onScreen(desk, back ? room : other, back ? thread : "main");
    if (await desk.locator("[data-search]").isVisible())
      throw new Error("the search dialog stayed open after Enter");
    if (turn === 0) {
      await desk
        .locator("[data-thread-title]", { hasText: topic })
        .first()
        .waitFor();
      await shot(desk, "searchrecent-back-1440.png");
    }
    await open(desk);
    await recent(
      desk,
      "Recentes",
      back
        ? [["Sala de apoio"], ["Projeto Aurora", "sala principal"]]
        : [
            ["Projeto Aurora", topic],
            ["Projeto Aurora", "sala principal"],
          ],
      `after Enter number ${turn + 1}`,
    );
    if (turn === 0) await shot(desk, "searchrecent-toggle-1440.png");
  }
  if (!(await desk.evaluate(() => (window as unknown as { kept?: true }).kept)))
    throw new Error("Enter on a recent place reloaded the page");
  // Typing takes the group away: the rooms are searched as before.
  await desk.locator("[data-search] [role=combobox]").fill("Sala de apoio");
  await desk.waitForTimeout(900);
  const typed = desk.locator("[data-search] [role=rowgroup]").first();
  if ((await typed.getAttribute("aria-label")) === "Recentes")
    throw new Error("the recent places stayed with text typed");
  await shot(desk, "searchrecent-typed-1440.png");
  await desk.keyboard.press("Escape");
  await desk.reload({ waitUntil: "networkidle" });
  await open(desk);
  await recent(
    desk,
    "Recentes",
    [["Sala de apoio"], ["Projeto Aurora", "sala principal"]],
    "after a reload",
  );
  await shot(desk, "searchrecent-reload-1440.png");
  await context.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-US",
  });
  const phone = await mobile.newPage();
  await visit(phone, room, thread);
  await visit(phone, other);
  await open(phone);
  await recent(phone, "Recent", [["Projeto Aurora", topic]], "at 390 px");
  await shot(phone, "searchrecent-390.png");
  await mobile.close();
}

/**
 * A pasted link in the search dialog (--searchlink). At 1440 px (Portuguese): a link to a thread of a room in your
 * list, the thread after Enter, a link without the scheme to a room that is not in your list, and a link to another
 * site (a text search, as before). At 390 px (English): the link to the thread. The run fails if the link is not the
 * one selected row, if the empty text or the "some rooms" line shows with it, if Enter reloads the page or opens
 * another place, or if the other site's link gets a row.
 */
async function searchLinkScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const create = async (title: string) => {
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title }),
    });
    if (!made.ok) throw new Error(`create room: ${made.status}`);
    return ((await made.json()) as { id: string }).id;
  };
  const room = await create("Projeto Aurora"),
    other = await create("Sala de apoio"),
    thread = "e0000001",
    link = `https://chat.decocms.com/b/${room}?t=${thread}`;
  const shot = async (page: Page, file: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  /** Opens the dialog and types `text`. */
  const type = async (page: Page, text: string) => {
    const field = page.locator("[data-search] [role=combobox]");
    if (!(await field.isVisible())) await page.keyboard.press("Control+KeyK");
    await field.waitFor();
    await field.fill(text);
    await page.waitForTimeout(900);
  };
  /** The link is the one row, selected, with `label` in it, and no empty text or "some rooms" line. */
  const oneRow = async (page: Page, label: string, how: string) => {
    const rows = page.locator("[data-search] [role=gridcell][id^=result-]");
    if ((await rows.count()) !== 1)
      throw new Error(`${how}: ${await rows.count()} rows, not 1`);
    if ((await rows.first().getAttribute("aria-selected")) !== "true")
      throw new Error(`${how}: the link's row is not selected`);
    const text = (await rows.first().textContent()) ?? "";
    if (!text.includes(label))
      throw new Error(`${how}: the row reads "${text.trim()}"`);
    if (await page.locator("[data-search] #room-results p").count())
      throw new Error(`${how}: an empty or error line shows with the link`);
  };

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const desk = await context.newPage();
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await commands(desk, room, [
    { t: "epic", title: "Preparar a demo de sexta", id: thread },
  ]);
  // Let the page save its copy of the room with the new thread: a copy from before the thread opens main.
  await desk.getByText("Preparar a demo de sexta").first().waitFor();
  await desk.waitForTimeout(2500);
  await desk.goto(`${base}/b/${other}`, { waitUntil: "networkidle" });
  await type(desk, link);
  await oneRow(desk, "Projeto Aurora", "a link to a thread");
  await shot(desk, "searchlink-thread-1440.png");
  // Enter goes there inside the app: a reload would lose this mark.
  await desk.evaluate(() => {
    (window as unknown as { kept?: true }).kept = true;
  });
  await desk.keyboard.press("Enter");
  await desk.waitForURL(`${base}/b/${room}?t=${thread}`);
  await desk
    .locator("[data-thread-title]", { hasText: "Preparar a demo de sexta" })
    .first()
    .waitFor();
  if (!(await desk.evaluate(() => (window as unknown as { kept?: true }).kept)))
    throw new Error("Enter on the link reloaded the page");
  if (await desk.locator("[data-search]").isVisible())
    throw new Error("the search dialog stayed open after Enter");
  await shot(desk, "searchlink-thread-opened-1440.png");
  await type(desk, "chat.decocms.com/b/abc123def456#m7");
  await oneRow(desk, "/b/abc123def456#m7", "a link to a room not in your list");
  await shot(desk, "searchlink-other-room-1440.png");
  await type(desk, "https://example.com/b/abc123def456");
  await desk
    .locator("[data-search] #room-results p", {
      hasText: "Nada nas conversas.",
    })
    .waitFor();
  if (await desk.locator("[data-search] [role=gridcell][id^=result-]").count())
    throw new Error("a link to another site got a row");
  await shot(desk, "searchlink-other-site-1440.png");
  await context.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-US",
  });
  const phone = await mobile.newPage();
  await phone.goto(`${base}/b/${other}`, { waitUntil: "networkidle" });
  await type(phone, link);
  await oneRow(phone, "Open this link", "a link to a thread at 390 px");
  await shot(phone, "searchlink-thread-390.png");
  await mobile.close();
}

/**
 * The room's search (--search): words, a person alone, both, and the column after the search is cleared, at 1440 px
 * (Portuguese) and 390 px (English). Two test people talk in a new room (Bruno joins with the dev_as cookie). Each
 * way to clear (×, Esc, Backspace to empty) is checked: the run fails if the Search pane stays open, or if the pane
 * that was open before (the doc) does not come back.
 */
async function searchScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const json = (email?: string) => ({
    "content-type": "application/json",
    origin: base,
    ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
  });
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: json(email),
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  const bruno = "bruno@example.test";
  await post("/api/me", { name: "Ana Souza" });
  const { id: room } = await post("/api/books", { title: "Projeto Aurora" });
  await post(`/api/books/${room}/members`, { email: bruno });
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  await post(`/api/books/${room}/invite`, { yes: true }, bruno);
  const say = (text: string, email?: string) =>
    post(`/api/books/${room}/post`, { text, thread: "main" }, email);
  await say("Bom dia! Hoje sai o deploy da versão nova do site?");
  await say("Sai sim, o deploy fica pra depois do almoço.", bruno);
  await say("Combinado. Eu reviso o texto da página inicial antes.");
  await say("Atualizei as fotos da página de contato.", bruno);
  await say("O deploy terminou, já está no ar.", bruno);
  await say("Perfeito! Vou avisar o cliente.");
  await say("Amanhã eu olho os números de acesso.", bruno);
  const shot = async (page: Page, file: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const settled = async (page: Page, count: number) => {
    await page.waitForFunction(
      (n) => document.querySelectorAll("[data-search-hit]").length === n,
      count,
    );
    // The server's page lands after the loaded matches: wait for the spinner to go.
    await page.waitForTimeout(700);
  };
  /** After a clear: the Search pane is gone, and the column is as it was (`pane`: the pane open before, or none). */
  const closed = async (page: Page, how: string, pane?: string) => {
    await page.waitForTimeout(300);
    if (await page.locator("[data-room-search]").isVisible())
      throw new Error(`${how}: the Search pane stayed open`);
    const open = await page.locator("[data-room-document]").isVisible();
    const now = await page
      .locator("[data-room-layout]")
      .getAttribute("data-pane");
    if (pane ? !open || now !== pane : open)
      throw new Error(
        `${how}: the right column is ${open ? now : "closed"}, not ${pane ?? "closed"}`,
      );
  };

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const desk = await context.newPage();
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await desk
    .locator("[data-chat-message]", { hasText: "números de acesso" })
    .first()
    .waitFor();
  // Start with the pane closed, as in the report: the chat has all the width.
  const toggle = async () => {
    await desk.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await desk.keyboard.press(
      process.platform === "darwin" ? "Meta+Alt+KeyB" : "Control+Alt+KeyB",
    );
    await desk.waitForTimeout(400);
  };
  await desk.waitForTimeout(500);
  if (await desk.locator("[data-room-document]").isVisible()) await toggle();
  if (await desk.locator("[data-room-document]").isVisible())
    throw new Error("the pane did not close before the search");
  const field = desk.locator("[data-room-search-field] input");
  await field.fill("deploy");
  await settled(desk, 3);
  await shot(desk, "search-text-1440.png");
  await desk.locator("[data-search-people]").click();
  await desk.locator("[data-search-people-list]").waitFor();
  await shot(desk, "search-people-1440.png");
  await desk.locator(`[data-search-person-option="${bruno}"]`).click();
  await settled(desk, 2);
  await shot(desk, "search-text-person-1440.png");
  await field.fill("");
  await settled(desk, 4);
  await shot(desk, "search-person-1440.png");
  // × clears the words and the person: the Search pane closes, and the chat has its width back.
  await desk
    .locator("[data-room-search-field] [aria-label='Limpar busca']")
    .click();
  await closed(desk, "×");
  await shot(desk, "search-cleared-1440.png");
  await field.fill("deploy");
  await settled(desk, 3);
  await field.press("Escape");
  await closed(desk, "Esc");
  await field.fill("de");
  await desk.locator("[data-room-search]").waitFor();
  await field.press("Backspace");
  await field.press("Backspace");
  await closed(desk, "Backspace");
  // The doc was open before the search: clearing brings it back.
  await toggle();
  const before = await desk
    .locator("[data-room-layout]")
    .getAttribute("data-pane");
  // The panel toggle opens the pane that was there, not an empty Search pane.
  if (
    before === "search" ||
    (await desk.locator("[data-room-search]").isVisible())
  )
    throw new Error("the panel toggle opened the empty Search pane");
  await field.fill("deploy");
  await settled(desk, 3);
  await field.fill("");
  await closed(desk, "doc open before", before ?? "doc");
  await shot(desk, "search-cleared-doc-1440.png");
  await context.close();

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await phone.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await phone
    .locator("[data-chat-message]", { hasText: "numbers" })
    .or(phone.locator("[data-chat-message]", { hasText: "números de acesso" }))
    .first()
    .waitFor();
  await phone.locator("[data-phone-search]").tap();
  await phone.locator("[data-room-search] [data-room-search-field]").waitFor();
  await shot(phone, "search-phone-390.png");
  await phone.locator("[data-room-search] [data-search-people]").tap();
  await phone.locator(`[data-search-person-option="${bruno}"]`).tap();
  await settled(phone, 4);
  await shot(phone, "search-phone-person-390.png");
  await phone
    .locator("[data-room-search] [data-room-search-field] input")
    .fill("deploy");
  await settled(phone, 2);
  await shot(phone, "search-phone-text-person-390.png");
  // A tap on a match closes the sheet and shows the message in the chat.
  await phone.locator("[data-search-hit]").first().tap();
  await phone.waitForTimeout(800);
  if (await phone.locator("[data-room-search]").isVisible())
    throw new Error(
      "phone: the Search pane stayed over the chat after a tap on a match",
    );
  await shot(phone, "search-phone-jump-390.png");
}

/**
 * The conversation's search that finds nothing (--search-empty), at 1440 px and 390 px, light and dark (Portuguese),
 * and at 1440 px light in English: words, words and a person, a person alone, and a long term. It uses a DM where only
 * Bruno writes, because a room on a desktop searches in its sidebar; the person is the test email, with no message.
 * The run fails if a line is not the expected text, if a long term takes more than two lines, or if the list scrolls
 * sideways.
 */
async function searchEmptyScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const json = (email?: string) => ({
    "content-type": "application/json",
    origin: base,
    ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
  });
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: json(email),
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  const { email: ana } = (await me.clone().json()) as { email: string };
  const bruno = "bruno@example.test";
  await post("/api/me", { name: "Ana Souza" });
  // A DM needs a shared room.
  const { id: shared } = await post("/api/books", { title: "Projeto Aurora" });
  await post(`/api/books/${shared}/members`, { email: bruno });
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  await post(`/api/books/${shared}/invite`, { yes: true }, bruno);
  const secret = (await Bun.file(".dev.vars").text()).match(
    /^SESSION_SECRET=["']?([^"'\n]+)/m,
  )?.[1];
  if (!secret)
    throw new Error("search-empty: SESSION_SECRET is not in .dev.vars");
  const room = await dmId({ SESSION_SECRET: secret } as never, ana, bruno);
  // The first open makes the DM (src/dm.ts, openDm); then Bruno can write in it.
  const opener = await browser.newPage();
  await opener.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await opener.close();
  const say = (text: string) =>
    post(`/api/books/${room}/post`, { text, thread: "main" }, bruno);
  await say("Bom dia! Hoje sai o deploy da versão nova do site?");
  await say("O deploy fica pra depois do almoço.");
  await say("Amanhã eu olho os números de acesso.");
  const term = "boleto";
  const long =
    "orçamento do segundo semestre com fornecedores novos de embalagem " +
    "e frete para as lojas do sul ".repeat(3) +
    "x".repeat(120);
  const copy = {
    pt: {
      words: (q: string) => `Nada encontrado para “${q}”`,
      room: "Nada encontrado nesta sala",
    },
    en: {
      words: (q: string) => `Nothing found for “${q}”`,
      room: "Nothing found in this room",
    },
  };

  for (const [width, scheme, lang] of [
    [1440, "light", "pt"],
    [1440, "dark", "pt"],
    [390, "light", "pt"],
    [390, "dark", "pt"],
    [1440, "light", "en"],
  ] as const) {
    const phone = width === 390;
    const context = await browser.newContext({
      viewport: phone ? { width, height: 844 } : { width, height: 900 },
      isMobile: phone,
      hasTouch: phone,
      colorScheme: scheme,
      locale: lang === "pt" ? "pt-BR" : "en-US",
    });
    const page = await context.newPage();
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await page
      .locator("[data-chat-message]", { hasText: "deploy" })
      .first()
      .waitFor();
    const scope = phone ? "[data-room-search] " : "";
    if (phone) {
      await page.locator("[data-phone-search]").tap();
      await page
        .locator("[data-room-search] [data-room-search-field]")
        .waitFor();
    }
    const field = page.locator(`${scope}[data-room-search-field] input`);
    const line = page.locator(
      "[data-room-search] ol > li:not(:has([data-search-hit]))",
    );
    const suffix = `${lang === "en" ? "en-" : ""}${scheme}-${width}`;
    /** Waits for the empty line to read `text`, checks that it fits, and saves the screen. */
    const empty = async (text: string, file: string) => {
      await line.filter({ hasText: text }).waitFor();
      const seen = (await line.textContent())?.trim();
      if (seen !== text)
        throw new Error(`${file}: the empty line is "${seen}", not "${text}"`);
      const fit = await line.evaluate((row) => {
        const span = row.firstElementChild as HTMLElement;
        const list = row.parentElement!;
        return {
          lines:
            span.getBoundingClientRect().height /
            parseFloat(getComputedStyle(span).lineHeight),
          sideways: list.scrollWidth > list.clientWidth,
        };
      });
      if (fit.lines > 2.05)
        throw new Error(
          `${file}: the empty line takes ${fit.lines.toFixed(1)} lines`,
        );
      if (fit.sideways)
        throw new Error(`${file}: the search list scrolls sideways`);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    const t = copy[lang];
    await field.fill(term);
    await empty(t.words(term), `search-empty-text-${suffix}.png`);
    const people = page.locator(`${scope}[data-search-people]`);
    const option = page.locator(`[data-search-person-option="${ana}"]`);
    if (phone) await people.tap();
    else await people.click();
    if (phone) await option.tap();
    else await option.click();
    await empty(t.words(term), `search-empty-text-person-${suffix}.png`);
    await field.fill("");
    await empty(t.room, `search-empty-person-${suffix}.png`);
    if (lang === "pt") {
      await field.fill(long);
      await empty(t.words(long.trim()), `search-empty-long-${suffix}.png`);
    }
    await context.close();
  }
}

/**
 * A thread's Webhooks dialog (--webhooks), at 1440 px: the thread row's menu with "Webhooks", the empty state, "Novo webhook" (made at once, card open), the list
 * with its URL and warning, and the revoke confirmation. Then the main thread's menu (a right-click on the room's name
 * on top of the sidebar) and its dialog, and the room's menu in the rail opening the same main-thread dialog.
 * The Worker has no /hooks routes before feat/webhook-server,
 * so the four routes are answered by the in-memory fake (web/features/hooks/fake.ts); drop `page.route` when it lands.
 * The run fails if the new webhook's URL is not on screen or the revoke leaves it in the list.
 */
async function webhookScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const thread = "c0000001";
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const page = await context.newPage();
  const fake = fakeHooksFetch();
  // The fake's picture URLs: a small test PNG (the real route serves the uploaded bytes, members only).
  const picture = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAoUlEQVR4nO3WsQnAMBBDUU/iSTJYRvRMruKAwdjcoSIEqRBcdype+Uu9W3i9XeH9vS9SmvEKQERNAOJqThBds4EUNAskopkgHc0LktKkIJZmvAIQUROAuJoTRNdsIAXNAoloJkhH07P8YGlSEEtT3UPuoe979xDau4fQ3j2E9u4htHcPob17CO3dQ2jvHkJ79xDau4fQ3j2E9u4htHcPof0DUGQe4k86v9wAAAAASUVORK5CYII=",
    "base64",
  );
  await page.route("**/hook-avatar/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: picture }),
  );
  await page.route("**/threads/*/hooks**", async (route) => {
    const request = route.request();
    const answer = await fake(request.url(), {
      method: request.method(),
      headers: request.headers(),
      // A picture goes as raw bytes, anything else as JSON text.
      body: request.headers()["content-type"]?.startsWith("image/")
        ? new Blob([request.postDataBuffer() ?? new Uint8Array()])
        : (request.postData() ?? undefined),
    });
    await route.fulfill({
      status: answer.status,
      contentType: "application/json",
      body: await answer.text(),
    });
  });
  const id = await threadRoom(
    "Sala com webhooks",
    [{ id: thread, title: "Fechamento de hoje", status: "doing" }],
    page,
    "bia@example.test",
  );
  const shot = async (file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  await page.goto(`${base}/b/${id}?t=${thread}`, { waitUntil: "networkidle" });
  await page.locator("[data-list-pill=all]").click();
  const row = page.locator(
    `[data-room-sidebar-panel] [data-inbox-row="${thread}"]`,
  );
  await row.waitFor();
  await row.click({ button: "right" });
  await shot("webhooks-menu-1440.png");
  await page.locator("[data-thread-menu-hooks]").click();
  await page
    .locator("[data-hooks]")
    .getByText("Nenhum webhook ainda")
    .waitFor();
  await shot("webhooks-empty-1440.png");
  // "Novo webhook" makes one at once, named Webhook, with its card open (default tile, URL, curl).
  await page.locator("[data-hook-new]").click();
  const url = page.locator("[data-hook] [data-hook-url]");
  await url.waitFor();
  if (!(await url.textContent())?.includes("/hooks/"))
    throw new Error("webhooks: the new URL is not on screen");
  if ((await page.locator("[data-hook-name]").inputValue()) !== "Webhook")
    throw new Error("webhooks: the default name is not Webhook");
  await shot("webhooks-created-1440.png");
  // Rename in the card (saves when the field loses focus), then a picture.
  await page.locator("[data-hook-name]").fill("Contas a pagar");
  await page.locator("[data-hook-name]").blur();
  await page
    .locator("[data-hook-toggle]")
    .getByText("Contas a pagar")
    .waitFor();
  const chooser = page.waitForEvent("filechooser");
  await page.locator("[data-hook-image]").click();
  await (
    await chooser
  ).setFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: picture,
  });
  await page.locator("[data-hook-card] [data-webhook-picture]").waitFor();
  await shot("webhooks-picture-1440.png");
  // A file over 256 KB is refused before the upload.
  const second = page.waitForEvent("filechooser");
  await page.locator("[data-hook-image]").click();
  await (
    await second
  ).setFiles({
    name: "big.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(256_001),
  });
  await page
    .locator("[data-hooks]")
    .getByText("A imagem passa de 256 KB")
    .waitFor();
  await shot("webhooks-too-big-1440.png");
  await page.locator("[data-hook-revoke]").click();
  await page.getByRole("alertdialog").waitFor();
  await shot("webhooks-revoke-1440.png");
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Revogar" })
    .click();
  await page.locator("[data-hook]").waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
  await page.locator("[data-hooks]").waitFor({ state: "detached" });
  // The main thread: the Webhooks button after the room's name on top of the sidebar (RoomActions), and its dialog
  // says "the room's main conversation".
  await page.locator("[data-sidebar-header] [data-main-hooks]").click();
  await page
    .locator("[data-hooks]")
    .getByText("Nenhum webhook ainda")
    .waitFor();
  await page.getByText("conversa principal da sala, sem conta").waitFor();
  await shot("webhooks-main-empty-1440.png");
  await page.locator("[data-hook-new]").click();
  await page.locator("[data-hook] [data-hook-url]").waitFor();
  await page.locator("[data-hook-name]").fill("Deploys");
  await page.locator("[data-hook-name]").blur();
  await page.locator("[data-hook-toggle]").getByText("Deploys").waitFor();
  await shot("webhooks-main-created-1440.png");
  // A room webhook ("Novo webhook de threads", main only): its card has the curl with title and key, and
  // "Acordar os agents da sala" on.
  await page.locator("[data-hook-new-room]").click();
  await page.locator("[data-hook-wake]").waitFor();
  await page.locator("[data-hook-wake]").click();
  await page.locator('[data-hook-wake][aria-checked="true"]').waitFor();
  await shot("webhooks-main-room-1440.png");
  await page.keyboard.press("Escape");
  await page.locator("[data-hooks]").waitFor({ state: "detached" });
  // The same dialog from the room's menu in the rail: it lists the main thread's webhook made above.
  await page
    .locator(`[data-room-id="${id}"]`)
    .first()
    .click({ button: "right" });
  await page.locator(`[data-room-menu="${id}"]`).waitFor();
  await shot("webhooks-rail-menu-1440.png");
  await page.locator("[data-room-menu-hooks]").click();
  await page.locator("[data-hooks]").waitFor();
  await page
    .locator("[data-hooks] [data-hook-toggle]")
    .getByText("Deploys")
    .waitFor({ timeout: 5_000 })
    .catch(() => {
      throw new Error(
        "webhooks: the rail's Webhooks is not the main thread's (its webhook is not listed)",
      );
    });
  await shot("webhooks-rail-dialog-1440.png");
  await context.close();
}

/**
 * The main thread (--main-actions, Gimenes thread 9111186c): the room's star, "Copiar link da sala" and "Webhooks" are
 * icon buttons in the central top bar (RoomActions in RoomHeader), and the main thread's bar names the room
 * (RoomBarTitle). At 1440 px, light and dark: the room, the Webhooks tooltip, the star on, the room's "Copiado", the
 * main thread's Webhooks dialog, a thread (it keeps its title), and the three menus with their icons (the room's name,
 * a thread row, the rail). At 390 px the phone's bar, which does not change. With --before it saves only what main
 * had. The run fails if a button is missing or does not act, if the sidebar has them too, or if the phone shows them.
 */
async function mainActionsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const before = flag("before");
  const tag = before ? "before" : "after";
  const thread = "e0000001";
  const fake = fakeHooksFetch();
  const hooks = async (page: Page) =>
    page.route("**/threads/*/hooks**", async (route) => {
      const request = route.request();
      const answer = await fake(request.url(), {
        method: request.method(),
        headers: request.headers(),
        body: request.postData() ?? undefined,
      });
      await route.fulfill({
        status: answer.status,
        contentType: "application/json",
        body: await answer.text(),
      });
    });
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const id = await threadRoom(
    "Sala do produto",
    [{ id: thread, title: "Lançamento da versão 2", status: "doing" }],
    setup,
    "bia@example.test",
  );
  await send(setup, "Bom dia! Vamos revisar o lançamento hoje.");
  await setup.close();
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    await hooks(page);
    const shot = async (file: string) => {
      await page.waitForTimeout(400);
      const path = `main-actions-${tag}-${file}-${scheme}-1440.png`;
      await page.screenshot({ path: join(out, path) });
      shots.push(path);
    };
    await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await page.locator("[data-room-bar] [data-thread-title]").waitFor();
    // A clean start: no pane open (before: the chip's ×; now: the bar's panel button).
    const chip = page.locator("[data-header-pane-chip]");
    if (await chip.isVisible()) await chip.getByRole("button").click();
    await closePanel(page);
    await page.mouse.move(700, 600);
    await shot("bar");
    if (!before) {
      // The room's actions: in the central top bar (RoomActions in RoomHeader), none in the sidebar.
      const bar = page.locator("[data-room-bar] [data-room-actions]");
      await bar.waitFor();
      if (
        (await page
          .locator("[data-sidebar-header] [data-room-actions]")
          .count()) > 0
      )
        throw new Error(
          "main-actions: the sidebar still has the room's actions",
        );
      // One star on the screen.
      if ((await page.locator("[data-favorite-star]:visible").count()) !== 1)
        throw new Error(
          "main-actions: the screen does not have exactly one star",
        );
      // The main thread's bar names the room (RoomBarTitle), with no room crumb before it.
      if (
        (
          await page.locator("[data-room-bar] [data-thread-title]").innerText()
        ).trim() !== "Sala do produto" ||
        (await page.locator("[data-room-bar] [data-room-home]").count()) > 0
      )
        throw new Error(
          "main-actions: the main thread's bar does not name the room",
        );
      if (scheme === "light") {
        await bar.locator("[data-main-hooks]").hover();
        await page.getByRole("tooltip", { name: "Webhooks" }).waitFor();
        await shot("tooltip");
        const star = bar.locator(`[data-favorite-star="${id}"]`);
        await star.click();
        await page
          .locator(
            `[data-room-bar] [data-favorite-star="${id}"][aria-pressed="true"]`,
          )
          .waitFor()
          .catch(() => {
            throw new Error("main-actions: the star did not turn on");
          });
        await page.mouse.move(700, 600);
        await shot("star-on");
        await bar.locator("[data-main-copy-link]").click();
        await page
          .locator("aside[role=status]", { hasText: "Copiado" })
          .waitFor();
        const link = await page.evaluate(() => navigator.clipboard.readText());
        if (link !== `${base}/b/${id}`)
          throw new Error(
            `main-actions: the clipboard holds ${JSON.stringify(link)}`,
          );
        await shot("copied");
        // Off again, so the dark run starts as the light one did.
        await star.click();
        await page
          .locator(
            `[data-room-bar] [data-favorite-star="${id}"][aria-pressed="false"]`,
          )
          .waitFor();
      }
      await bar.locator("[data-main-hooks]").click();
      await page.getByText("conversa principal da sala, sem conta").waitFor();
      await shot("webhooks");
      await page.keyboard.press("Escape");
      await page.locator("[data-hooks]").waitFor({ state: "detached" });
    }
    // The menus, with their icons: a thread row, the room in the rail. The room's name has no menu (Gimenes 10178).
    await page
      .locator("[data-room-bar] [data-thread-title]")
      .click({ button: "right" });
    await page.waitForTimeout(300);
    if (!before && (await page.locator("[data-thread-menu]").count()) > 0)
      throw new Error("main-actions: the room's name still opens a menu");
    await page.locator("[data-list-pill=all]").click();
    const row = page.locator(
      `[data-room-sidebar-panel] [data-inbox-row="${thread}"]`,
    );
    await row.click({ button: "right" });
    await page.locator(`[data-thread-menu="${thread}"]`).waitFor();
    await shot("menu-thread");
    await page.keyboard.press("Escape");
    await page
      .locator(`[data-room-id="${id}"]`)
      .first()
      .click({ button: "right" });
    await page.locator(`[data-room-menu="${id}"]`).waitFor();
    await shot("menu-rail");
    await page.keyboard.press("Escape");
    // A thread keeps its title; the room's actions stay in the top bar.
    await row.click();
    await page
      .locator("[data-room-bar] [data-thread-title]", { hasText: "Lançamento" })
      .waitFor();
    if (
      !before &&
      ((await page
        .locator("[data-sidebar-header] [data-room-actions]")
        .count()) > 0 ||
        (await page.locator("[data-room-bar] [data-room-actions]").count()) !==
          1)
    )
      throw new Error(
        "main-actions: a thread's room actions are not only in the top bar",
      );
    await page.mouse.move(700, 600);
    await shot("thread");
    // In a thread, the star is in the rail's room menu.
    if (!before) {
      await page
        .locator(`[data-room-id="${id}"]`)
        .first()
        .click({ button: "right" });
      await page
        .locator(`[data-room-menu="${id}"] [data-room-menu-favorite]`)
        .waitFor();
      await shot("thread-menu-rail");
      await page.keyboard.press("Escape");
    }
    await context.close();
  }
  // The phone's bar: the room's name and subtitle, Doc, Pessoas, search and ⋮, as before.
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "pt-BR",
    isMobile: true,
    hasTouch: true,
  });
  const page = await phone.newPage();
  await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  await page.locator("[data-phone-title]").waitFor();
  if (
    !before &&
    (await page.locator("[data-room-actions]:visible").count()) > 0
  )
    throw new Error("main-actions: the phone's bar shows the room's actions");
  await page.waitForTimeout(400);
  const file = `main-actions-${tag}-bar-light-390.png`;
  await page.screenshot({ path: join(out, file) });
  shots.push(file);
  await phone.close();
}

/**
 * The room's actions (--thread-actions, Gimenes thread 9111186c): the star, "Copiar link da sala" and "Webhooks"
 * always sit in the central top bar (RoomActions in RoomHeader), in a thread and in the main thread, and not in the
 * sidebar. At 1440 px, light and dark, a short and a very long room name: the thread, and the main thread. The run
 * fails (without --before) if the buttons are missing, show twice, leave the bar, overlap the title, or if the long
 * room name in a thread's crumb is not cut with an ellipsis.
 */
async function threadActionsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const before = flag("before");
  const tag = before ? "before" : "after";
  const thread = "f0000001";
  const rooms: [string, string][] = [];
  for (const [kind, title] of [
    ["short", "Sala do produto"],
    [
      "long",
      "Sala de planejamento do lançamento da versão 2 com o time de produto e marketing",
    ],
  ] as const) {
    const setup = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const id = await threadRoom(
      title,
      [{ id: thread, title: "Lançamento da versão 2", status: "doing" }],
      setup,
      "bia@example.test",
    );
    await setup.close();
    rooms.push([kind, id]);
  }
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const page = await context.newPage();
    for (const [kind, id] of rooms) {
      const shot = async (file: string) => {
        await page.mouse.move(700, 600);
        await page.waitForTimeout(400);
        const path = `thread-actions-${tag}-${file}-${kind}-${scheme}-1440.png`;
        await page.screenshot({ path: join(out, path) });
        shots.push(path);
      };
      const header = page.locator("[data-room-bar]");
      // The room's actions in the top bar, inside it, after the title, once on the screen, and the long name cut.
      const placed = async (kind: string, id: string, main: boolean) => {
        const actions = header.locator("[data-room-actions]");
        await actions.waitFor();
        const row = await header.boundingBox();
        const named = await header
          .locator("[data-room-bar-title]")
          .boundingBox();
        for (const button of [
          `[data-favorite-star="${id}"]`,
          "[data-main-copy-link], [data-thread-copy-link]",
          "[data-main-hooks]",
        ]) {
          const box = await actions.locator(button).boundingBox();
          if (
            !box ||
            !row ||
            !named ||
            box.x + box.width > row.x + row.width + 0.5 ||
            box.x < named.x + named.width - 0.5
          )
            throw new Error(
              `thread-actions: ${button} is missing, outside the bar or over the title (${kind})`,
            );
        }
        if ((await page.locator("[data-room-actions]:visible").count()) !== 1)
          throw new Error("thread-actions: the actions show twice");
        if (
          (await page
            .locator("[data-sidebar-header] [data-favorite-star]")
            .count()) > 0
        )
          throw new Error("thread-actions: the sidebar has a star");
        // A thread's crumb cuts the room's name (max-w-56); the main thread's title has the bar's width.
        const title = header.locator(
          "[data-room-home] [data-inbox-crumb-room]",
        );
        if (
          kind === "long" &&
          !main &&
          !(await title.evaluate((node) => node.scrollWidth > node.clientWidth))
        )
          throw new Error("thread-actions: the long name is not cut");
      };
      await page.goto(`${base}/b/${id}?t=${thread}`, {
        waitUntil: "networkidle",
      });
      await page
        .locator("[data-room-bar] [data-thread-title]", {
          hasText: "Lançamento",
        })
        .waitFor();
      if (!before) await placed(kind, id, false);
      await shot("thread");
      if (!before && kind === "short" && scheme === "light") {
        await header.locator("[data-main-hooks]").hover();
        await page.getByRole("tooltip", { name: "Webhooks" }).waitFor();
        await page.waitForTimeout(300);
        const path = `thread-actions-after-tooltip-${kind}-${scheme}-1440.png`;
        await page.screenshot({ path: join(out, path) });
        shots.push(path);
      }
      // The main thread: the same buttons in the same bar, which names the room.
      await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
      await header.locator("[data-thread-title]").waitFor();
      if (!before) await placed(kind, id, true);
      await shot("main");
    }
    await context.close();
  }
}

/**
 * The buttons inside a message (--pills, Valls): a card with its links (a place in the room →, a site ↗) and its
 * buttons, then a question with choices under it, at 1440 px and 390 px, light and dark. Every one is the same DS pill:
 * the run fails if one is not round, or if two differ in height or font.
 */
async function pillScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await tool("create_room", {
    title: "Sala de teste",
  })) as { room_id: string };
  await tool.switchOn(room_id);
  const { id: first } = (await tool("post", {
    room_id,
    text: "Proposta: o login do Dex passa a ser pelo WhatsApp.",
  })) as { id: number };
  await tool("post", {
    room_id,
    text: "Status do Dex no WhatsApp.",
    card: {
      root: "c",
      elements: {
        c: {
          type: "Card",
          props: {
            title: "Dex no WhatsApp: status",
            subtitle: "Login, envio e leitura",
          },
          children: ["t", "a"],
        },
        t: {
          type: "Text",
          props: {
            content:
              "O envio e a leitura funcionam. Falta o login por WhatsApp.",
          },
        },
        a: { type: "Actions", children: ["l1", "l2"] },
        l1: {
          type: "LinkButton",
          props: { label: "Proposta login WhatsApp", url: `#m${first}` },
        },
        l2: {
          type: "LinkButton",
          props: {
            label: "studio#8886",
            url: "https://github.com/decocms/studio/pull/8886",
          },
        },
      },
    },
  });
  await tool("post", {
    room_id,
    text: "Sobe o envio pra produção?",
    card: {
      root: "c",
      elements: {
        c: {
          type: "Card",
          props: { title: "Envio por WhatsApp" },
          children: ["a"],
        },
        a: { type: "Actions", children: ["b1", "b2"] },
        b1: {
          type: "Button",
          props: { label: "Sobe", style: "primary" },
        },
        b2: { type: "Button", props: { label: "Depois" } },
      },
    },
  });
  await tool("post", {
    room_id,
    text: "Faço o login por WhatsApp agora ou seguro?",
    choices: ["Faz o login por WhatsApp", "Segura"],
  });
  let answered = false;
  for (const width of [1440, 390])
    for (const scheme of ["light", "dark"] as const) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        colorScheme: scheme,
      });
      await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
      const choices = page.locator("[data-choices]:visible").last();
      await choices.waitFor();
      // The second card answered (its buttons are chips then, the picked one with ✓).
      if (!answered) {
        await page
          .locator("section", { hasText: "Envio por WhatsApp" })
          .last()
          .getByRole("button", { name: "Depois" })
          .click();
        await page.locator("[data-card-picked]:visible").first().waitFor();
        answered = true;
      }
      const card = page
        .locator("section", { hasText: "Dex no WhatsApp: status" })
        .last();
      const buttons = [
        card.locator("a, button", { hasText: "Proposta login WhatsApp" }),
        card.locator("a, button", { hasText: "studio#8886" }),
        choices.locator('[role="radio"]', { hasText: "Faz o login" }),
        choices.locator('[role="radio"]', { hasText: "Segura" }),
      ];
      const looks = [];
      for (const button of buttons)
        looks.push(
          await button.first().evaluate((node) => {
            const s = getComputedStyle(node);
            return {
              round:
                parseFloat(s.borderTopLeftRadius) >=
                node.getBoundingClientRect().height / 2,
              height: Math.round(node.getBoundingClientRect().height),
              font: `${s.fontSize} ${s.fontWeight}`,
            };
          }),
        );
      if (!flag("before")) {
        if (looks.some((look) => !look.round))
          throw new Error(
            `pills: a button is not round (${JSON.stringify(looks)})`,
          );
        if (new Set(looks.map((l) => `${l.height} ${l.font}`)).size !== 1)
          throw new Error(
            `pills: the buttons differ (${JSON.stringify(looks)})`,
          );
      }
      await choices.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      // Gimenes, df22340d msg 3618: the pills' 1px edge (a box-shadow) and their focus ring were cut by the message's
      // fold (overflow: clip) flush with them. Focus "Segura" from the keyboard, then check that no ancestor that clips
      // cuts a button's border box grown by its ring (outline 2px + offset 2px).
      await choices
        .locator('[role="radio"]', { hasText: "Segura" })
        .evaluate((node: HTMLElement) =>
          node.focus({ focusVisible: true } as FocusOptions),
        );
      const clipped = await page.evaluate(() => {
        const RING = 4;
        const cut: string[] = [];
        const nodes = document.querySelectorAll<HTMLElement>(
          "[data-message-fold] [data-choices] [role=radio], [data-message-fold] section a, [data-message-fold] section button",
        );
        for (const node of nodes) {
          if (!node.checkVisibility()) continue;
          const box = node.getBoundingClientRect();
          const paint = {
            left: box.left - RING,
            right: box.right + RING,
            top: box.top - RING,
            bottom: box.bottom + RING,
          };
          for (
            let up = node.parentElement;
            up && up !== document.body;
            up = up.parentElement
          ) {
            const s = getComputedStyle(up);
            const clipX = s.overflowX !== "visible",
              clipY = s.overflowY !== "visible";
            if (!clipX && !clipY) continue;
            const r = up.getBoundingClientRect();
            const inner = {
              left: r.left + up.clientLeft,
              right: r.left + up.clientLeft + up.clientWidth,
              top: r.top + up.clientTop,
              bottom: r.top + up.clientTop + up.clientHeight,
            };
            // A scroller that scrolls on an axis clips there by design (the chat itself).
            const scrollsY = up.scrollHeight > up.clientHeight + 1,
              scrollsX = up.scrollWidth > up.clientWidth + 1;
            const sides = [
              clipX && !scrollsX && paint.left < inner.left - 0.5 && "left",
              clipX && !scrollsX && paint.right > inner.right + 0.5 && "right",
              clipY && !scrollsY && paint.top < inner.top - 0.5 && "top",
              clipY &&
                !scrollsY &&
                paint.bottom > inner.bottom + 0.5 &&
                "bottom",
            ].filter(Boolean);
            if (sides.length)
              cut.push(
                `"${node.textContent?.trim()}" by ${up.tagName.toLowerCase()}${up.dataset.messageFold !== undefined ? "[data-message-fold]" : ""} (${s.overflowX}/${s.overflowY}) at ${sides.join(", ")}`,
              );
          }
        }
        return cut;
      });
      if (clipped.length)
        console.log(`pills ${scheme} ${width}: clipped ${clipped.join("; ")}`);
      if (clipped.length && !flag("before"))
        throw new Error(`pills: a button is clipped: ${clipped.join("; ")}`);
      const crop = await choices.boundingBox();
      if (crop) {
        const close = `pills-choices-${flag("before") ? "before" : "after"}-${scheme}-${width}.png`;
        await page.screenshot({
          path: join(out, close),
          clip: {
            x: Math.max(0, crop.x - 24),
            y: Math.max(0, crop.y - 16),
            width: Math.min(crop.width + 48, width - Math.max(0, crop.x - 24)),
            height: crop.height + 32,
          },
        });
        shots.push(close);
      }
      const file = `pills-${flag("before") ? "before" : "after"}-${scheme}-${width}.png`;
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
      await page.close();
    }
}

/**
 * The room's menu in the rail with the star (--favorite-menus, Gimenes msgs 10114 and 10178), in the main thread and
 * in a thread, light and dark, at 1440 px: "Favoritar sala", "Copiar link da sala" and "Webhooks" in the order and
 * icons of the room's buttons. The room's name has no menu. The run fails if not.
 */
async function favoriteMenuScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const thread = "f1000001";
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const id = await threadRoom(
    "Sala do produto",
    [{ id: thread, title: "Lançamento da versão 2", status: "doing" }],
    setup,
    "bia@example.test",
  );
  await setup.close();
  const expected = ["star-01", "link-01", "zap"];
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const page = await context.newPage();
    const shot = async (file: string) => {
      await page.waitForTimeout(400);
      const path = `favorite-menus-${file}-${scheme}-1440.png`;
      await page.screenshot({ path: join(out, path) });
      shots.push(path);
    };
    const icons = async (menu: string, from: number) =>
      page
        .locator(`${menu} [role="menuitem"] use`)
        .evaluateAll(
          (uses, from) =>
            uses
              .slice(from as number, (from as number) + 3)
              .map((use) => use.getAttribute("href")?.split("#")[1]),
          from,
        );
    for (const [view, url] of [
      ["main", `${base}/b/${id}`],
      ["thread", `${base}/b/${id}?t=${thread}`],
    ] as const) {
      await page.goto(url, { waitUntil: "networkidle" });
      await page.locator("[data-room-sidebar] [data-room-home]").waitFor();
      await page
        .locator("[data-room-sidebar] [data-room-home]")
        .click({ button: "right" });
      await page.waitForTimeout(300);
      if ((await page.locator("[data-thread-menu]").count()) > 0)
        throw new Error("favorite-menus: the room's name opens a menu");
      await page
        .locator(`[data-room-id="${id}"]`)
        .first()
        .click({ button: "right" });
      await page.locator(`[data-room-menu="${id}"]`).waitFor();
      // After "Marcar como lido", "Editar sala…" and "Mover" (with its chevron).
      const rail = await icons(`[data-room-menu="${id}"]`, 4);
      if (rail.join() !== expected.join())
        throw new Error(`favorite-menus: the rail's menu has ${rail.join()}`);
      await shot(`rail-${view}`);
      await page.keyboard.press("Escape");
    }
    await context.close();
  }
}

/**
 * A message from a webhook in its thread (--webhook-message): a real hook on the local Worker posts a test line, next
 * to a person's message. It saves the thread at 1440 px and 390 px, light and dark, a close-up of the message, and
 * the room search with the hit at 390 px. The run fails if the message has no tag, or (without `--before`) if the tag does not
 * read "BOT" with its full label for the tooltip and a screen reader.
 */
async function webhookMessageScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const thread = "c0000002";
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const id = await threadRoom(
    "Sala com webhook",
    [{ id: thread, title: "Fechamento de hoje", status: "doing" }],
    setup,
    "bia@example.test",
  );
  await setup.close();
  const post = async (path: string, body: unknown) => {
    const response = await fetch(
      path.startsWith("http") ? path : `${base}${path}`,
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: base },
        body: JSON.stringify(body),
      },
    );
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { url?: string };
  };
  await post(`/api/books/${id}/post`, {
    text: "Alguém confere o pagamento do fornecedor?",
    thread,
  });
  const { url } = await post(`/api/books/${id}/threads/${thread}/hooks`, {
    name: "Contas a pagar",
  });
  if (!url) throw new Error("webhook-message: the new hook has no URL");
  await post(url, {
    text: "Pagamento #4821 conciliado. Saldo do dia: R$ 12.400,00.",
  });
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const)
    for (const scheme of ["light", "dark"] as const) {
      const phone = width < 768;
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: scheme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      await page.goto(`${base}/b/${id}?t=${thread}`, {
        waitUntil: "networkidle",
      });
      const row = page
        .locator("[data-chat-message]", { hasText: "Pagamento #4821" })
        .first();
      const mark = row.locator("[data-webhook-mark]");
      await mark.waitFor();
      if (!flag("before")) {
        const label = "Mensagem enviada por um bot";
        if (
          (await mark.locator('[aria-hidden="true"]').textContent()) !==
            "BOT" ||
          (await mark.locator(".sr-only").textContent()) !== label ||
          (await mark.getAttribute("title")) !== label
        )
          throw new Error(`webhook-message ${width}: the tag is not BOT`);
      }
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      const file = `webhook-message-${scheme}-${width}.png`;
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
      const close = `webhook-message-row-${scheme}-${width}.png`;
      await row.screenshot({ path: join(out, close) });
      shots.push(close);
      if (!flag("before") && scheme === "light") {
        // A click on the bot's avatar opens the bot's own card (Gimenes #12343).
        await row.locator("[data-message-avatar] [data-card-trigger]").click();
        await page
          .locator("[data-card-content] [data-agent-card-bot]")
          .waitFor();
        await page.waitForTimeout(400);
        const card = `webhook-message-card-${width}.png`;
        await page.screenshot({ path: join(out, card) });
        shots.push(card);
        await page.keyboard.press("Escape");
      }
      if (phone && scheme === "light") {
        // The search pane (RoomSearch) is the phone's, from the top bar of main; a computer searches in the inbox.
        await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
        await page.locator("[data-phone-search]").tap();
        await page
          .locator("[data-room-search] [data-room-search-field] input")
          .fill("conciliado");
        const hit = page.locator("[data-search-hit]").first();
        await (
          flag("before") ? hit : hit.locator("[data-webhook-mark]")
        ).waitFor();
        await page.waitForTimeout(700);
        await page.screenshot({ path: join(out, "webhook-search-390.png") });
        shots.push("webhook-search-390.png");
        await hit.screenshot({ path: join(out, "webhook-search-hit-390.png") });
        shots.push("webhook-search-hit-390.png");
      }
      await context.close();
    }
}

/**
 * The channel bot's picture (--bot-avatar): a new room with two bots on the local Worker, one with a picture and one
 * without, and a line from the first. It saves People's Bots section and the "Adicionar bot" dialog with the picker
 * at 1440 px, and the bot's line (picture and BOT tag) at 1440 px and 390 px, light and dark. Test data only: the
 * picture is drawn here and the bots' URL is a made-up https one (nothing calls it).
 */
async function botAvatarScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const call = async (path: string, init: RequestInit) => {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        origin: base,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (!response.ok) throw new Error(`bot-avatar ${path}: ${response.status}`);
    return response;
  };
  const made = await call("/api/books", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "Sala com bots" }),
  });
  const { id } = (await made.json()) as { id: string };
  const install = async (name: string) =>
    (await (
      await call(`/api/books/${id}/bots`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, url: "https://bot.example.com/deco" }),
      })
    ).json()) as { id: string; token: string };
  const deploy = await install("Deploy bot");
  await install("Alertas");
  // A 128 px picture drawn in the browser, so no file is kept.
  const draw = await browser.newPage();
  const png = Buffer.from(
    (await draw.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 128;
      const g = canvas.getContext("2d")!;
      const fill = g.createLinearGradient(0, 0, 128, 128);
      fill.addColorStop(0, "#6366f1");
      fill.addColorStop(1, "#ec4899");
      g.fillStyle = fill;
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(64, 64, 28, 0, Math.PI * 2);
      g.fill();
      return canvas.toDataURL("image/png").split(",")[1]!;
    }))!,
    "base64",
  );
  await draw.close();
  const picture = join(out, "bot-picture.png");
  await Bun.write(picture, png);
  await call(`/api/books/${id}/bots/${deploy.id}/avatar`, {
    method: "PUT",
    headers: { "content-type": "image/png" },
    body: png,
  });
  await call(`/bot/${deploy.id}/rooms/${id}/post`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${deploy.token}`,
    },
    body: JSON.stringify({ text: "Deploy da versão 4.2 concluído sem erros." }),
  });
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const)
    for (const scheme of ["light", "dark"] as const) {
      const phone = width < 768;
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: scheme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
      const row = page
        .locator("[data-chat-message]", { hasText: "Deploy da versão 4.2" })
        .first();
      await row.waitFor();
      await row.locator("img").first().waitFor();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(500);
      const message = `bot-message-${scheme}-${width}.png`;
      await page.screenshot({ path: join(out, message) });
      shots.push(message);
      if (!phone) {
        const pane = page.locator('[data-room-pane-button="people"]');
        if ((await pane.getAttribute("aria-pressed")) !== "true")
          await pane.click();
        const bots = page.locator("[data-bots]");
        await bots.waitFor();
        await bots.locator("[data-bot-image] img").first().waitFor();
        await page.waitForTimeout(500);
        const section = `bot-section-${scheme}-${width}.png`;
        await page.screenshot({ path: join(out, section) });
        shots.push(section);
        await bots.locator("[data-bot-add]").click();
        const dialog = page.locator("[data-bot-dialog]");
        await dialog.waitFor();
        await dialog.locator("[data-bot-name]").fill("Novo bot");
        await dialog
          .locator("[data-bot-url]")
          .fill("https://bot.example.com/novo");
        await page.locator("[data-bot-file]").setInputFiles(picture);
        await dialog.locator("[data-bot-picked]").waitFor();
        await page.waitForTimeout(400);
        const adding = `bot-add-${scheme}-${width}.png`;
        await page.screenshot({ path: join(out, adding) });
        shots.push(adding);
      }
      await context.close();
    }
}

/**
 * The pictures of the room's non-person authors (--agent-picture): a test agent of yours with its own picture, a
 * webhook and a channel bot, each with a line in the room, and a reply that quotes each of them. It saves "Seus agents"
 * with the agent's name field open (change and remove picture next to the rename), the chat with the three lines and
 * their quotes, and the room search for "relatório", at 1440 px, light and dark, and the chat and the search at 390 px.
 * The run fails if the agent's picture is not drawn in the chat, the quote or the search. Test data only: the pictures
 * are drawn here.
 */
async function agentPictureScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const ana = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const call = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        origin: base,
        cookie: `dev_as=${encodeURIComponent(ana)}`,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (!response.ok)
      throw new Error(`agent-picture ${path}: ${response.status}`);
    return response;
  };
  const json = (path: string, body: unknown) =>
    call(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).then(
      (r) => r.json() as Promise<{ id: string; url?: string; token?: string }>,
    );
  const { id: room } = await json("/api/books", { title: "Sala dos agents" });
  // Two 128 px pictures drawn in the browser, so no file is kept.
  const draw = await browser.newPage();
  const png = async (from: string, to: string) =>
    Buffer.from(
      (await draw.evaluate(
        ([a, b]) => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 128;
          const g = canvas.getContext("2d")!;
          const fill = g.createLinearGradient(0, 0, 128, 128);
          fill.addColorStop(0, a!);
          fill.addColorStop(1, b!);
          g.fillStyle = fill;
          g.fillRect(0, 0, 128, 128);
          g.fillStyle = "#fff";
          g.beginPath();
          g.arc(64, 64, 28, 0, Math.PI * 2);
          g.fill();
          return canvas.toDataURL("image/png").split(",")[1]!;
        },
        [from, to],
      ))!,
      "base64",
    );
  const agentPng = await png("#f59e0b", "#ef4444");
  const botPng = await png("#6366f1", "#ec4899");
  await draw.close();
  const agentFile = join(out, "agent-picture.png");
  await Bun.write(agentFile, agentPng);
  const put = (path: string, body: Buffer) =>
    call(path, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body,
    });
  // The test agent of Ana's: it speaks in the room, then gets its picture.
  const agent = await connectTestAgent(ana, "Claude Code");
  await agent.switchOn(room);
  const mine = (await (await call(`/api/books/${room}/agents`)).json()) as {
    mine?: { id: string; name: string }[];
  };
  const mark = mine.mine?.[0];
  if (!mark) throw new Error("agent-picture: no agent of yours in the room");
  await agent("post", {
    room_id: room,
    text: "Relatório de testes pronto: 412 passaram, 0 falharam.",
  });
  await put(`/api/books/${room}/room-agents/${mark.id}/avatar`, agentPng);
  const bot = await json(`/api/books/${room}/bots`, {
    name: "Deploy bot",
    url: "https://bot.example.com/deco",
  });
  await put(`/api/books/${room}/bots/${bot.id}/avatar`, botPng);
  await call(`/bot/${bot.id}/rooms/${room}/post`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${bot.token}`,
    },
    body: JSON.stringify({ text: "Relatório do deploy 4.2: sem erros." }),
  });
  const hook = await json(`/api/books/${room}/threads/main/hooks`, {
    name: "Contas a pagar",
  }).catch(() => null);
  if (hook?.url) {
    await fetch(hook.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "Relatório de pagamentos conciliado." }),
    });
  }
  // A reply to each of them, from Ana's own page (the room's socket).
  const setup = await browser.newPage({ locale: "pt-BR" });
  await setup.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  const read = (await (
    await call(`/api/books/${room}/messages?thread=main&limit=50`)
  ).json()) as { messages?: { id: number; text: string }[] };
  const idOf = (text: string) => {
    const found = (read.messages ?? []).find((m) => m.text.includes(text));
    if (!found) throw new Error(`agent-picture: no message "${text}"`);
    return found.id;
  };
  await commands(setup, room, [
    {
      t: "msg",
      text: "Obrigada, olhei o relatório de testes.",
      thread: "main",
      reply_to: idOf("412 passaram"),
    },
    {
      t: "msg",
      text: "Deploy ok, valeu.",
      thread: "main",
      reply_to: idOf("deploy 4.2"),
    },
    ...(hook?.url
      ? [
          {
            t: "msg",
            text: "Pagamentos conferidos.",
            thread: "main",
            reply_to: idOf("pagamentos conciliado"),
          },
        ]
      : []),
  ]);
  await setup.close();
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const)
    for (const scheme of ["light", "dark"] as const) {
      const phone = width < 768;
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: scheme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      await context.addCookies([
        { name: "dev_as", value: encodeURIComponent(ana), url: base },
      ]);
      const page = await context.newPage();
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      const shot = async (file: string) => {
        await page.mouse.move(0, 0);
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      };
      await page
        .locator("[data-chat-message]", { hasText: "412 passaram" })
        .first()
        .waitFor();
      // The agent's tile in its line must be the picture, not the kind's mark.
      await page
        .locator("[data-chat-message]", { hasText: "412 passaram" })
        .first()
        .locator(`img[src*="agent-avatar/${mark.id}"]`)
        .first()
        .waitFor({ timeout: 10_000 });
      await shot(`agent-picture-chat-${scheme}-${width}.png`);
      if (!phone) {
        // "Seus agents": the pencil's "Edit agent" dialog, with the picture to change and to remove, and the name.
        await page.locator("[data-agent-summary]").first().click();
        const row = page.locator(`[data-agent="${mark.id}"]`).first();
        await row.waitFor();
        await row.hover();
        await row.locator("[data-agent-edit]").first().click();
        await page.locator("[data-agent-edit-form]").waitFor();
        await page.waitForTimeout(400);
        await shot(`agent-picture-agents-${scheme}-${width}.png`);
      }
      if (!phone) {
        // A computer searches in the sidebar's inbox (its hits draw a message icon, no pictures).
        await page.locator("[data-inbox-search-input]").click();
        await page.locator("[data-inbox-search-input]").fill("relatório");
        await page.locator("[data-inbox-hit-message]").first().waitFor();
        await shot(`agent-picture-search-${scheme}-${width}.png`);
      } else {
        // The phone's Search pane (RoomSearch) draws who wrote each hit.
        await page.locator("[data-phone-search]").tap();
        await page.locator("[data-room-search-field] input").fill("relatório");
        await page.locator("[data-search-hit]").first().waitFor();
        await page.waitForTimeout(800);
        await shot(`agent-picture-search-${scheme}-${width}.png`);
        const hit = page.locator("[data-search-hit]", {
          hasText: "412 passaram",
        });
        if (!(await hit.locator(`img[src*="agent-avatar/${mark.id}"]`).count()))
          throw new Error("agent-picture: the search hit has no agent picture");
      }
      await context.close();
    }
}

/**
 * "Adicionar bot existente" (--bot-existing): two rooms on the local Worker, a bot in each. In the second room it
 * opens People's Bots, "Adicionar bot", "Bot existente" and saves the list of the first room's bot (with the privacy
 * notice), then "Tenho o token" with a made-up id and token (nothing calls them). In the first room it removes its
 * only bot and saves the last-room confirm text. 1440 px and 390 px, light and dark. Test data only.
 */
async function botExistingScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const call = async (path: string, body: unknown) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(`bot-existing ${path}: ${response.status}`);
    return (await response.json()) as { id: string };
  };
  const first = await call("/api/books", { title: "Sala de deploys" });
  const second = await call("/api/books", { title: "Sala de alertas" });
  const url = "https://bot.example.com/deco";
  await call(`/api/books/${first.id}/bots`, { name: "Deploy bot", url });
  await call(`/api/books/${second.id}/bots`, { name: "Alertas", url });
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const)
    for (const scheme of ["light", "dark"] as const) {
      const phone = width < 768;
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: scheme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      const open = async (room: string) => {
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        const pane = page.locator('[data-room-pane-button="people"]:visible');
        if (await pane.count()) {
          if ((await pane.getAttribute("aria-pressed")) !== "true")
            await pane.click();
        }
        await page.locator("[data-bots]:visible").waitFor();
      };
      const save = async (name: string) => {
        await page.waitForTimeout(400);
        const file = `${name}-${scheme}-${width}.png`;
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      };
      await open(second.id);
      await page.locator("[data-bot-add]:visible").click();
      const dialog = page.locator("[data-bot-dialog]");
      await dialog.waitFor();
      await dialog.locator("[data-bot-mode-existing]").click();
      await dialog.locator("[data-bot-choice]").first().click();
      await dialog.locator("[data-bot-privacy]").scrollIntoViewIfNeeded();
      await save("bot-existing-select");
      await dialog.locator("[data-bot-token-toggle]").click();
      await dialog.locator("[data-bot-token-id]").fill("bot_demo123");
      await dialog.locator("[data-bot-token]").fill("tok-de-exemplo-0000");
      await dialog.locator("[data-bot-name]").fill("Deploy bot");
      await dialog.locator("[data-bot-privacy]").scrollIntoViewIfNeeded();
      await save("bot-existing-token");
      await page.keyboard.press("Escape");
      await open(first.id);
      await page.locator("[data-bot-remove]:visible").first().click();
      await page
        .locator('[role="alertdialog"], [role="dialog"]')
        .last()
        .waitFor();
      await save("bot-last-room-confirm");
      await context.close();
    }
}

/**
 * Who a webhook's line is, everywhere (--webhook-identity): a real hook on the local Worker posts a test line in a
 * thread, next to a message of the test email. At 1440 px and 390 px, light and dark, it saves the thread; at 1440 px
 * the inbox row and the inbox search, at 390 px the room search. Without `--before`, the run fails if the thread shows
 * the "working" bar, if a view shows the bot's handle or its `@webhook.invalid` address, or if a view does not show
 * the name the webhook was given.
 */
async function webhookIdentityScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const thread = "c0000003";
  const name = "Contas a pagar";
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const id = await threadRoom(
    "Sala com webhook",
    [{ id: thread, title: "Fechamento de hoje", status: "doing" }],
    setup,
    "bia@example.test",
  );
  await setup.close();
  const post = async (path: string, body: unknown) => {
    const response = await fetch(
      path.startsWith("http") ? path : `${base}${path}`,
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: base },
        body: JSON.stringify(body),
      },
    );
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { url?: string };
  };
  await post(`/api/books/${id}/post`, {
    text: "Alguém confere o pagamento do fornecedor?",
    thread,
  });
  const { url } = await post(`/api/books/${id}/threads/${thread}/hooks`, {
    name,
  });
  if (!url) throw new Error("webhook-identity: the new hook has no URL");
  await post(url, {
    text: "Pagamento #4821 conciliado. Saldo do dia: R$ 12.400,00.",
  });
  /** The text of a view: the webhook's name and never its bot's handle or address. */
  const named = async (where: string, locator: Locator) => {
    const text = (await locator.innerText()).replace(/\s+/g, " ");
    if (flag("before")) return;
    if (/webhook\.invalid|contas-a-pagar/.test(text) || !text.includes(name))
      throw new Error(`webhook-identity ${where}: ${JSON.stringify(text)}`);
  };
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const)
    for (const scheme of ["light", "dark"] as const) {
      const phone = width < 768;
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: scheme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      const shot = async (file: string) => {
        await page.mouse.move(0, 0);
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      };
      await page.goto(`${base}/b/${id}?t=${thread}`, {
        waitUntil: "networkidle",
      });
      const row = page
        .locator("[data-chat-message]", { hasText: "Pagamento #4821" })
        .first();
      await row.waitFor();
      // The "working" bar would come in at once: give it the time of a room event.
      await page.waitForTimeout(1200);
      await named(`message ${width}`, row);
      if (
        !flag("before") &&
        (await page.locator("[data-chat-working]").count())
      )
        throw new Error(
          `webhook-identity ${width}: ${await page.locator("[data-chat-working]").innerText()}`,
        );
      if (
        !flag("before") &&
        /webhook\.invalid/.test(await page.locator("body").innerText())
      )
        throw new Error(
          `webhook-identity ${width}: the page shows the bot's address`,
        );
      await shot(`webhook-identity-thread-${scheme}-${width}.png`);
      if (scheme !== "light") {
        await context.close();
        continue;
      }
      if (!phone) {
        const inboxRow = page.locator(
          `[data-room-sidebar-panel] [data-inbox-row="${thread}"]`,
        );
        await named("inbox row", inboxRow);
        await inboxRow.screenshot({
          path: join(out, "webhook-identity-inbox-row-1440.png"),
        });
        shots.push("webhook-identity-inbox-row-1440.png");
        await page.locator("[data-inbox-search-input]").click();
        await page.locator("[data-inbox-search-input]").fill("conciliado");
        const hit = page.locator("[data-inbox-hit-message]").first();
        await hit.waitFor();
        await page.waitForTimeout(700);
        await named("inbox search", hit);
        await shot("webhook-identity-inbox-search-1440.png");
      } else {
        // The phone's search pane (RoomSearch), from the top bar of main.
        await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
        await page.locator("[data-phone-search]").tap();
        await page
          .locator("[data-room-search] [data-room-search-field] input")
          .fill("conciliado");
        const hit = page.locator("[data-search-hit]").first();
        await hit.waitFor();
        await page.waitForTimeout(700);
        await named("phone search", hit);
        await shot("webhook-identity-search-390.png");
      }
      await context.close();
    }
}

/**
 * The web as the desktop app (--thread-parity, Pamela 2026-12-17): the room's thread rows with their tasks as "d/n" at
 * the end of the preview line and no progress bar (5/10 muted, 2/2 green, none without tasks, a done thread never
 * green), and the phone's ⋮ in a thread with "Copiar link da thread" before "Renomear thread". At 1440 and 390 px,
 * light and dark.
 * `--before` (a dev server of main) takes the same screens and skips the checks.
 * The run fails if a row draws a bar, a count is wrong, or the link item is missing or copies another link.
 */
async function threadParityScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const before = flag("before");
  const tag = before ? "before" : "after";
  const made = await fetch(`${base}/api/books`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({ title: "Sala com tarefas" }),
  });
  if (!made.ok) throw new Error(`create room: ${made.status}`);
  const { id } = (await made.json()) as { id: string };
  const threads = [
    {
      id: "d0000001",
      title: "Configurar o domínio de teste",
      tasks: 1,
      done: 1,
    },
    {
      id: "d0000002",
      title: "Escrever o guia de onboarding",
      tasks: 0,
      done: 0,
    },
    {
      id: "d0000003",
      title: "Atualizar a página de preços",
      tasks: 2,
      done: 2,
    },
    { id: "d0000004", title: "Preparar a demo de sexta", tasks: 10, done: 5 },
  ];
  const closed = "d0000001",
    open = "d0000004";
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await setup.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  await commands(
    setup,
    id,
    threads.flatMap((thread) => [
      { t: "epic", title: thread.title, id: thread.id },
      ...Array.from({ length: thread.tasks }, (_, n) => ({
        t: "task.add",
        epic: thread.id,
        title: `Tarefa ${n + 1}`,
      })),
    ]),
  );
  // A last message in each, so each row has its preview line (before a thread is closed: a message would open it
  // again).
  for (const [n, thread] of threads.entries()) {
    await setup.goto(`${base}/b/${id}?t=${thread.id}`, {
      waitUntil: "networkidle",
    });
    await send(setup, `Atualização ${n + 1}: segue o andamento.`);
  }
  // The tasks' ids come in the room's state: mark the first `done` of each thread done, then close one thread.
  const state = (await (
    await fetch(`${base}/api/books/${id}/room`)
  ).json()) as { epics: { id: string; tasks: { id: string }[] }[] };
  const tasks = state.epics.map((epic) => ({
    id: epic.id,
    tasks: epic.tasks.map((task) => task.id),
  }));
  await commands(setup, id, [
    ...threads.flatMap((thread) =>
      (tasks.find((epic) => epic.id === thread.id)?.tasks ?? [])
        .slice(0, thread.done)
        .map((task) => ({ t: "task.status", id: task, status: "done" })),
    ),
    { t: "epic.done", id: closed, done: true },
  ]);
  await setup.close();
  const check = (ok: boolean, why: string) => {
    if (!before && !ok) throw new Error(`thread-parity: ${why}`);
  };
  const row = (page: Page, epic: string) =>
    page.locator(`[data-room-sidebar-panel] [data-inbox-row="${epic}"]`);
  const count = async (page: Page, epic: string) => {
    const tasks = row(page, epic).locator("[data-inbox-tasks]");
    return (await tasks.count())
      ? {
          text: (await tasks.textContent())?.trim(),
          state: await tasks.getAttribute("data-inbox-tasks"),
        }
      : null;
  };
  const rows = async (page: Page) => {
    check(
      (await page
        .locator("[data-room-sidebar] [data-inbox-row] progress")
        .count()) === 0,
      "a row still draws its progress bar",
    );
    check(
      JSON.stringify(await count(page, open)) ===
        JSON.stringify({ text: "5/10", state: "open" }),
      "the 5/10 row",
    );
    check(
      JSON.stringify(await count(page, "d0000003")) ===
        JSON.stringify({ text: "2/2", state: "complete" }),
      "the 2/2 row is not green",
    );
    check(
      (await count(page, "d0000002")) === null,
      "a row without tasks shows a count",
    );
  };
  for (const scheme of ["light", "dark"] as const) {
    for (const width of [1440, 390] as const) {
      const phone = width === 390;
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        locale: "pt-BR",
        colorScheme: scheme,
        isMobile: phone,
        hasTouch: phone,
        permissions: ["clipboard-read", "clipboard-write"],
      });
      const page = await context.newPage();
      const shot = async (file: string) => {
        await page.waitForTimeout(400);
        const path = `thread-parity-${tag}-${file}-${scheme}-${width}.png`;
        await page.screenshot({ path: join(out, path) });
        shots.push(path);
      };
      await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
      if (phone) await page.locator("[data-phone-title]").tap();
      await page.locator("[data-list-pill=all]").click();
      await row(page, open).waitFor();
      await page.mouse.move(0, 0);
      await rows(page);
      await shot("sidebar");
      await page.locator("[data-list-pill=all]").click();
      await row(page, closed).waitFor();
      await page.mouse.move(0, 0);
      if (!phone) await shot("sidebar-done");
      // A done thread is never green (the room sends a done thread with no tasks, so it has no count here).
      check(
        (await count(page, closed))?.state !== "complete",
        "a done thread's count is green",
      );
      // ⋮ in a thread: "Copiar link da thread", then "Renomear thread".
      await page.goto(`${base}/b/${id}?t=${open}`, {
        waitUntil: "networkidle",
      });
      if (!phone) {
        // A computer with hover has no ⋮ in the bar (the panes are in the side panel); its thread link is the sidebar
        // row's menu. The ⋮ with the link is the phone's (and a computer's with no hover: the DOM test covers it).
        await page.mouse.move(0, 0);
        await shot("thread");
        await context.close();
        continue;
      }
      const more = phone ? "[data-phone-more]" : "[data-desktop-more]";
      const menu = phone
        ? "[data-phone-more-menu]"
        : "[data-desktop-more-menu]";
      const item = phone ? "data-phone-more-item" : "data-desktop-more-item";
      await page.locator(`[data-room-bar] ${more}`).click();
      await page.locator(menu).waitFor();
      await page.mouse.move(0, 0);
      await shot("menu");
      const link = page.locator(`${menu} [${item}="link"]`);
      check((await link.count()) === 1, "⋮ has no Copiar link da thread");
      if (await link.count()) {
        await link.click();
        await page
          .locator("aside[role=status]", { hasText: "Copiado" })
          .waitFor();
        const copied = await page.evaluate(() =>
          navigator.clipboard.readText(),
        );
        check(
          copied === `${base}/b/${id}?t=${open}`,
          `the clipboard holds ${JSON.stringify(copied)}`,
        );
        await shot("copied");
      } else await page.keyboard.press("Escape");
      await context.close();
    }
  }
}

/**
 * A thread row's menu in the room's inbox (--threadmenu): a right-click at 1440 px, "Copiar link da thread" and the
 * room's "Copiado", "Marcar como feita" (the row reads as done at once and stays in Todas, muted), then Todas with
 * "Reabrir thread".
 * The run fails if the clipboard does not hold the thread's link or the thread is not under Todas.
 */
async function threadMenuScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const colleague = `bia@${domain}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const desk = await context.newPage();
  const thread = "c0000003";
  const id = await threadRoom(
    "Sala com threads",
    [
      { id: "c0000001", title: "Revisar o fluxo de cadastro", pinned: true },
      {
        id: "c0000002",
        title: "Atualizar a página de preços",
        theirs: true,
        status: "doing",
      },
      { id: thread, title: "Preparar a demo de sexta", status: "doing" },
      { id: "c0000004", title: "Escrever o guia de onboarding" },
      { id: "c0000005", title: "Configurar o domínio de teste", done: true },
    ],
    desk,
    colleague,
  );
  await commands(desk, id, [
    { t: "task.add", epic: thread, title: "Montar o roteiro" },
    { t: "task.add", epic: thread, title: "Gravar o vídeo" },
  ]);
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const row = (page: Page, epic: string) =>
    page.locator(`[data-room-sidebar-panel] [data-inbox-row="${epic}"]`);
  const menu = (page: Page) => page.locator(`[data-thread-menu="${thread}"]`);
  await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  await desk.locator("[data-list-pill=all]").click();
  await row(desk, thread).waitFor();
  await row(desk, thread).click({ button: "right" });
  await menu(desk).waitFor();
  await shot(desk, "threadmenu-open-1440.png");
  await menu(desk).locator("[data-thread-menu-link]").click();
  await desk.locator("aside[role=status]", { hasText: "Copiado" }).waitFor();
  const link = await desk.evaluate(() => navigator.clipboard.readText());
  if (link !== `${base}/b/${id}?t=${thread}`)
    throw new Error(`Copiar link: the clipboard holds ${JSON.stringify(link)}`);
  await shot(desk, "threadmenu-copied-1440.png");
  await row(desk, thread).click({ button: "right" });
  await menu(desk).locator("[data-thread-menu-status=done]").click();
  await desk
    .locator("aside[role=status]", { hasText: "Thread marcada como feita" })
    .waitFor();
  await desk.mouse.move(0, 0);
  await shot(desk, "threadmenu-done-all-chip-1440.png");
  await desk.locator("[data-list-pill=all]").click();
  await row(desk, thread).waitFor({ state: "visible" });
  await row(desk, thread).click({ button: "right" });
  await menu(desk).locator("[data-thread-menu-status=reopen]").waitFor();
  await shot(desk, "threadmenu-done-chip-reopen-1440.png");
  await desk.keyboard.press("Escape");
  await context.close();

  // Phones have no threads drawer (Gimenes, df22340d msg 3135): no long press on a row at 390 px.
}

/**
 * "Matar thread" (--kill-thread, shared/threadKill.ts): the test person's agent starts a thread from its own line by
 * mistake. At 1440 px, a right-click on the thread's card in main shows "Matar thread" (danger), then a right-click on
 * its row in the sidebar; "Matar thread" there removes the row at once and the notice says "Thread morta" with
 * "Desfazer". "Desfazer" brings the row back; a second kill stays. The agent's post into the killed thread is refused
 * with thread_killed and a message for the agent.
 * The run fails if the row stays after the kill, does not come back after "Desfazer", or the agent's post is not
 * refused.
 */
async function killThreadScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await tool("create_room", {
    title: "Sala com uma thread errada",
  })) as { room_id: string };
  await tool.switchOn(room_id);
  const start = async (text: string, title: string) => {
    const { id } = (await tool("post", { room_id, text })) as { id: number };
    const out = (await tool("start_thread", {
      room_id,
      title,
      why: text,
      from_message_id: id,
      tasks: ["Fazer"],
    })) as { epic_id?: string };
    if (!out.epic_id) throw new Error(`kill-thread: no thread for "${title}"`);
    return out.epic_id;
  };
  const keep = await start(
    "Vou revisar o fluxo de cadastro.",
    "Cadastro: revisar o fluxo",
  );
  const wrong = await start(
    "Abrindo uma thread para o ajuste do rodapé.",
    "Rodapé: ajuste de espaçamento",
  );
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const row = (page: Page, epic: string) =>
    page.locator(`[data-room-sidebar-panel] [data-inbox-row="${epic}"]`);
  const menu = (page: Page, epic: string) =>
    page.locator(`[data-thread-menu="${epic}"]`);
  const desk = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await desk.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
  await desk.locator("[data-list-pill=all]").click();
  await row(desk, wrong).waitFor();
  // The thread's card under its message in main.
  await desk
    .locator(`[data-thread-card="${wrong}"]`)
    .click({ button: "right" });
  await menu(desk, wrong).locator("[data-thread-menu-kill]").waitFor();
  await shot(desk, "kill-thread-card-menu-1440.png");
  await desk.keyboard.press("Escape");
  // The sidebar's row.
  await row(desk, wrong).click({ button: "right" });
  await menu(desk, wrong).locator("[data-thread-menu-kill]").waitFor();
  await shot(desk, "kill-thread-menu-1440.png");
  await menu(desk, wrong).locator("[data-thread-menu-kill]").click();
  const notice = desk.locator('[data-room-snackbar="notice"]', {
    hasText: "Thread morta",
  });
  await notice.locator("[data-snackbar-action]").waitFor();
  await row(desk, wrong).waitFor({ state: "detached" });
  await desk.mouse.move(0, 0);
  await shot(desk, "kill-thread-killed-1440.png");
  // Desfazer: the row comes back.
  await notice.locator("[data-snackbar-action]").click();
  await row(desk, wrong).waitFor();
  await shot(desk, "kill-thread-undone-1440.png");
  // Kill it again, for good.
  await row(desk, wrong).click({ button: "right" });
  await menu(desk, wrong).locator("[data-thread-menu-kill]").click();
  await row(desk, wrong).waitFor({ state: "detached" });
  await desk
    .locator('[data-room-snackbar="notice"]', { hasText: "Thread morta" })
    .waitFor({ state: "detached" });
  if (await desk.locator(`[data-thread-card="${wrong}"]`).count())
    throw new Error("kill-thread: the thread's card is still in main");
  await shot(desk, "kill-thread-gone-1440.png");
  // The agent can no longer write there, and is told why.
  const refused = (await tool("post", {
    room_id,
    thread: wrong,
    text: "Continuo o rodapé aqui.",
  })) as { ok?: boolean; error?: string; message?: string };
  if (
    refused.ok !== false ||
    refused.error !== "thread_killed" ||
    !refused.message?.includes("killed this thread")
  )
    throw new Error(
      `kill-thread: the agent's post was not refused: ${JSON.stringify(refused)}`,
    );
  console.log(`kill-thread: agent post refused: ${refused.message}`);
  await desk.close();

  // Phones have no threads drawer (Gimenes, df22340d msg 3135): no row to long-press at 390 px.
}

/**
 * Click the doc to edit it, and copy it (--doc-click, Pamela, deco.chat thread 831557c7). At 1440 px in light and
 * dark: the doc with the pointer on its text (the copy button next to the pencil, the text's outline), after a click on
 * copy ("Copiado", the doc's Markdown on the clipboard), and the editor after a click on a word (the caret at that word).
 * A click on a link opens it and does not edit. The run fails if one of these is not so.
 */
async function docClickScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const check = (ok: boolean, text: string) => {
    if (!ok) throw new Error(`doc-click: ${text}`);
    console.log(`doc-click: ok: ${text}`);
  };
  const doc = [
    "# Lançamento 1.11",
    "",
    "**Agora:** a beta está com 12 pessoas. Falta o ícone novo e revisar a [nota da versão](https://example.test/notas).",
    "",
    "## Objetivo",
    "",
    "Pôr a 1.11 nas lojas até sexta, com o doc da sala fácil de ler, copiar e editar.",
    "",
    "## Escopo",
    "",
    "- Clicar no texto do doc abre a edição no ponto clicado",
    "- O botão de copiar copia o doc em `Markdown`",
    "",
  ].join("\n");
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const desk = await context.newPage();
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title: `Doc clicável (${scheme})` }),
    });
    if (!made.ok) throw new Error(`doc-click: create room: ${made.status}`);
    const { id: room_id } = (await made.json()) as { id: string };
    await desk.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    await commands(desk, room_id, [{ t: "doc", text: doc }]);
    const pane = desk.locator("[data-room-document]"),
      button = desk.locator('[data-room-pane-button="doc"]:visible'),
      preview = desk.locator("[data-document] [data-document-preview]:visible");
    if (!(await pane.isVisible())) await button.click();
    await pane.waitFor();
    if (
      (await desk.locator("[data-room-layout]").getAttribute("data-pane")) !==
      "doc"
    )
      await button.click();
    await preview.getByText("Pôr a 1.11 nas lojas").waitFor();
    const copy = desk.locator("[data-document-copy]");
    await desk.mouse.move(0, 0);
    await desk.waitForTimeout(300);
    check(
      (await copy.evaluate((node) => getComputedStyle(node).opacity)) === "0",
      `${scheme}: copy is hidden while the pointer is off the doc`,
    );
    const word = preview.getByText("Pôr a 1.11 nas lojas");
    await word.hover();
    await desk.waitForTimeout(400);
    check(
      (await copy.evaluate((node) => getComputedStyle(node).opacity)) === "1",
      `${scheme}: copy shows with the pointer on the doc`,
    );
    await desk.waitForTimeout(300);
    await desk.screenshot({
      path: join(out, `doc-click-hover-${scheme}-1440.png`),
    });
    shots.push(`doc-click-hover-${scheme}-1440.png`);
    await copy.click();
    await desk.getByText("Copiado").first().waitFor({ timeout: 3000 });
    check(
      (await desk.evaluate(() => navigator.clipboard.readText())) === doc,
      `${scheme}: copy puts the doc's Markdown on the clipboard`,
    );
    await desk.screenshot({
      path: join(out, `doc-click-copied-${scheme}-1440.png`),
    });
    shots.push(`doc-click-copied-${scheme}-1440.png`);
    const link = preview.getByRole("link", { name: "nota da versão" });
    const [popup] = await Promise.all([
      context.waitForEvent("page", { timeout: 3000 }).catch(() => null),
      link.click(),
    ]);
    await popup?.close();
    await desk.waitForTimeout(300);
    check(
      (await desk
        .locator("[data-document-edit]")
        .getAttribute("aria-pressed")) === "false",
      `${scheme}: a click on a link does not edit`,
    );
    // Click inside "lojas": the caret goes there in the editor.
    const point = await word.evaluate((node) => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let text = walker.nextNode();
      while (text && !text.textContent!.includes("lojas"))
        text = walker.nextNode();
      if (!text) throw new Error("no text with lojas");
      const range = document.createRange();
      const offset = text.textContent!.indexOf("lojas") + 2;
      range.setStart(text, offset);
      range.setEnd(text, offset + 1);
      const rect = range.getBoundingClientRect();
      return { x: rect.left + 1, y: rect.top + rect.height / 2 };
    });
    await desk.mouse.click(point.x, point.y);
    const editor = desk.locator("[data-document-editor] .cm-content");
    await editor.waitFor();
    await desk.waitForFunction(() =>
      (
        document.querySelector("[data-document-editor] .cm-content")
          ?.textContent ?? ""
      ).includes("Pôr a 1.11"),
    );
    await desk.waitForTimeout(500);
    const caret = await desk.evaluate(() => {
      const selection = getSelection();
      if (!selection?.rangeCount) return "";
      const range = selection.getRangeAt(0);
      const text = range.startContainer.textContent ?? "";
      return text.slice(range.startOffset - 4, range.startOffset + 3);
    });
    await desk.screenshot({
      path: join(out, `doc-click-edit-${scheme}-1440.png`),
    });
    shots.push(`doc-click-edit-${scheme}-1440.png`);
    check(
      caret === "s lojas",
      `${scheme}: the caret is in the clicked word (${JSON.stringify(caret)})`,
    );

    await context.close();
  }
}

/**
 * A doc's table as cards on a phone (--doc-table, Pamela, deco.chat thread f1559c1d). At 390 px in light and dark it
 * saves a doc with a 4-column table (a link, inline code, a mention and an empty first cell), as cards and as the
 * grid after "Tabela" (scrolled sideways, the first column fixed), and a message with the same table (a grid, as
 * before). At 1440 px the doc's table is a grid. A 2-column table stays a grid. A doc with a 100-row table scrolls.
 * With --doc-table-before it saves only the message and the doc at 390 px (for main, before the change). The run fails if a
 * check fails.
 */
async function docTableScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const before = flag("doc-table-before");
  const check = (ok: boolean, text: string) => {
    if (!ok) throw new Error(`doc-table: ${text}`);
    console.log(`doc-table: ok: ${text}`);
  };
  const table = [
    "| Fornecedor | Entrega | Prazo | Onde |",
    "|---|---|---|---|",
    "| Buffet Sabor & Cia | Almoço para 80 pessoas, com opção vegana | até 15/01 | Salão 2, entrada lateral |",
    "| Gráfica Rápida | Crachás e 3 banners, ver [o pedido](https://example.test/pedido) | até 10/01 | `retirada na loja` |",
    "|  | Microfone sem fio e 2 caixas, @Ana confirma | no dia, 8h | Palco principal |",
  ].join("\n");
  const doc = [
    "# Fornecedores do evento",
    "",
    "## Quem entrega o quê",
    "",
    table,
    "",
    "## Contatos",
    "",
    "| Nome | Telefone |",
    "|---|---|",
    "| Ana | 11 5555-0101 |",
    "",
  ].join("\n");
  const rows = [
    "| Item | Dono | Prazo | Status |",
    "|---|---|---|---|",
    ...Array.from(
      { length: 100 },
      (_, i) =>
        `| Item ${i + 1} | Pessoa ${(i % 7) + 1} | ${(i % 28) + 1}/01 | ${i % 3 ? "a fazer" : "feito"} |`,
    ),
  ].join("\n");
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const preview = (page: Page) =>
    page.locator("[data-document] [data-document-preview]:visible");
  async function room(title: string) {
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title }),
    });
    if (!made.ok) throw new Error(`doc-table: create room: ${made.status}`);
    const { id } = (await made.json()) as { id: string };
    return id;
  }
  async function openDoc(page: Page) {
    const button = page.locator('[data-room-pane-button="doc"]:visible');
    if (!(await preview(page).count())) await button.first().tap();
    await preview(page).first().waitFor();
  }
  // An agent's message is Markdown (a person's is not): its table is the grid to compare.
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  for (const scheme of ["light", "dark"] as const) {
    const { room_id: id } = (await tool("create_room", {
      title: `Doc com tabela (${scheme})`,
    })) as { room_id: string };
    await tool.switchOn(id);
    await tool("post", { room_id: id, text: table });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
      colorScheme: scheme,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const phone = await context.newPage();
    await phone.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await commands(phone, id, [{ t: "doc", text: doc }]);
    // The message with the table: the same grid as before the change.
    const message = phone.locator("[data-chat-message]", {
      hasText: "Gráfica Rápida",
    });
    await message.first().waitFor();
    await message.first().scrollIntoViewIfNeeded();
    await shot(phone, `doc-table-message-${scheme}-390.png`);
    check(
      (await message.locator("[data-doc-table-card]").count()) === 0 &&
        (await message.locator("table").count()) === 1,
      `${scheme}: a message's table stays a grid`,
    );
    await openDoc(phone);
    const doc390 = preview(phone);
    await doc390.getByText("Buffet Sabor & Cia").first().waitFor();
    await shot(phone, `doc-table-cards-${scheme}-390.png`);
    // main, before the change: the doc's table as it was is the screen to compare.
    if (before) {
      await context.close();
      continue;
    }
    const cards = doc390.locator("[data-doc-table-card]");
    check((await cards.count()) === 3, `${scheme}: 3 rows are 3 cards`);
    check(
      (await cards.nth(2).innerText()).includes("Linha 3"),
      `${scheme}: an empty first cell has the title "Linha 3"`,
    );
    check(
      (await cards.nth(1).getByRole("link", { name: "o pedido" }).count()) ===
        1 && (await cards.nth(1).locator("code").count()) === 1,
      `${scheme}: a link and inline code work in a card`,
    );
    check(
      (await doc390.locator("table").count()) === 1,
      `${scheme}: a 2-column table stays a grid`,
    );
    const overflow = await cards.evaluateAll((nodes) =>
      nodes.some((node) => node.scrollWidth > node.clientWidth + 1),
    );
    check(!overflow, `${scheme}: a long cell wraps in its card`);
    // The toggle does not open the editor.
    const toggle = doc390.locator("[data-doc-table-toggle]");
    await toggle.getByRole("radio", { name: "Tabela" }).tap();
    await phone.waitForTimeout(300);
    check(
      (await phone
        .locator("[data-document-edit]")
        .first()
        .getAttribute("aria-pressed")) === "false",
      `${scheme}: the toggle does not open the editor`,
    );
    const grid = doc390
      .locator('[data-doc-table="table"] div:has(> table)')
      .first();
    await grid.evaluate((node) => node.scrollBy(300, 0));
    await shot(phone, `doc-table-grid-${scheme}-390.png`);
    const fixed = await grid.evaluate((node) => {
      const first = node.querySelector("tbody tr > :first-child")!;
      return (
        getComputedStyle(first).position === "sticky" &&
        Math.abs(
          first.getBoundingClientRect().left -
            node.getBoundingClientRect().left,
        ) < 2 &&
        node.scrollLeft > 0
      );
    });
    check(
      fixed,
      `${scheme}: the grid scrolls sideways, its first column fixed`,
    );
    await toggle.getByRole("radio", { name: "Cartões" }).tap();
    // Copy doc: the doc's Markdown, byte for byte.
    await phone.locator("[data-document-copy]").first().tap();
    await phone.waitForTimeout(300);
    check(
      (await phone.evaluate(() => navigator.clipboard.readText())) === doc,
      `${scheme}: copy doc puts the doc's Markdown on the clipboard`,
    );
    // A selection of the cards has each value once and no labels.
    const selected = await cards.first().evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
      return getSelection()!.toString();
    });
    check(
      !selected.includes("Entrega") && selected.includes("até 15/01"),
      `${scheme}: a selection of a card has no labels`,
    );
    // A tap on a card's value opens the editor at that cell.
    await phone.evaluate(() => getSelection()!.removeAllRanges());
    await cards.first().getByText("Salão 2, entrada lateral").tap();
    await phone.waitForFunction(() =>
      (
        document.querySelector("[data-document-editor] .cm-content")
          ?.textContent ?? ""
      ).includes("Salão 2"),
    );
    await phone.waitForTimeout(500);
    const caret = await phone.evaluate(() => {
      const selection = getSelection();
      if (!selection?.rangeCount) return "";
      const range = selection.getRangeAt(0);
      return range.startContainer.textContent ?? "";
    });
    await shot(phone, `doc-table-edit-${scheme}-390.png`);
    check(
      caret.includes("Salão 2"),
      `${scheme}: a tap on a value edits its table row (${JSON.stringify(caret.slice(0, 60))})`,
    );
    await context.close();
    // A computer: the doc is wide, so the table stays a grid.
    const desk = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    const pane = desk.locator("[data-room-document]");
    if (!(await pane.isVisible()))
      await desk
        .locator('[data-room-pane-button="doc"]:visible')
        .first()
        .click();
    await preview(desk).getByText("Buffet Sabor & Cia").first().waitFor();
    const wide = await preview(desk).evaluate((node) => node.clientWidth);
    await shot(desk, `doc-table-wide-${scheme}-1440.png`);
    check(
      wide < 600 ||
        (await preview(desk).locator("[data-doc-table-card]").count()) === 0,
      `${scheme}: a doc ${wide} px wide keeps the grid`,
    );
    await desk.close();
  }
  if (before) return;
  // 100 rows: the cards scroll without long frames.
  const id = await room("Doc com 100 linhas");
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
  });
  await phone.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  await commands(phone, id, [{ t: "doc", text: rows }]);
  await openDoc(phone);
  await preview(phone).getByText("Item 100").first().waitFor();
  const frames = await preview(phone)
    .first()
    .evaluate(async (node) => {
      const times: number[] = [];
      let last = performance.now();
      for (let i = 0; i < 120; i++) {
        node.scrollTop += 80;
        await new Promise(requestAnimationFrame);
        const now = performance.now();
        times.push(now - last);
        last = now;
      }
      times.sort((a, b) => a - b);
      return {
        p95: times[Math.floor(times.length * 0.95)]!,
        max: times.at(-1)!,
      };
    });
  console.log(
    `doc-table: 100 rows: frame p95 ${frames.p95.toFixed(1)} ms, max ${frames.max.toFixed(1)} ms`,
  );
  await shot(phone, "doc-table-100-rows-390.png");
  check(
    (await preview(phone).locator("[data-doc-table-card]").count()) === 100,
    "100 rows are 100 cards",
  );
  check(
    frames.p95 < 50,
    `100 rows scroll (frame p95 ${frames.p95.toFixed(1)} ms)`,
  );
  await phone.close();
}

/**
 * The message box under a doc (--doc-message, Gui #11950), in a thread with a long doc, two tasks and a long chat.
 * At 390 px: the top bar's Doc button opens the doc and closes it, back to the same place in the chat; so does Back. The
 * message box stays under the doc while it scrolls, its draft is the chat's, and a message goes to the doc's own
 * thread (the room's doc: the main thread). At 1440 px: one message box beside the doc, over the doc in Expand.
 * The run fails if one of these is not so.
 */
async function docMessageScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await tool("create_room", {
    title: "Oficina de cerâmica",
  })) as { room_id: string };
  await tool.switchOn(room_id);
  const { id: first } = (await tool("post", {
    room_id,
    text: "Vou organizar a oficina de sábado.",
  })) as { id: number };
  const { epic_id: thread } = (await tool("start_thread", {
    room_id,
    title: "Oficina de sábado",
    why: "Organizar a oficina",
    from_message_id: first,
  })) as { epic_id: string };
  const check = (ok: boolean, text: string) => {
    if (!ok) throw new Error(`doc-message: ${text}`);
    console.log(`doc-message: ok: ${text}`);
  };
  const steps = Array.from(
    { length: 30 },
    (_, i) =>
      `${i + 1}. Passo ${i + 1} da oficina: preparar a mesa, a argila e as ferramentas.`,
  ).join("\n");
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
  });
  await phone.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
  await commands(phone, room_id, [
    {
      t: "doc",
      epic: thread,
      text: `# Oficina de sábado\n\n**Objetivo:** doze pessoas fazem a primeira caneca.\n\n${steps}\n\n## Tarefas\n- [ ] Comprar a argila\n- [ ] Reservar o forno\n`,
    },
    {
      t: "doc",
      text: "# Oficina de cerâmica\n\nAulas abertas, uma por mês.\n",
    },
    ...Array.from({ length: 25 }, (_, i) => ({
      t: "msg",
      thread,
      text: `Recado ${i + 1} da oficina.`,
    })),
  ]);
  const layout = (page: Page) => page.locator("[data-room-layout]");
  const button = (page: Page) =>
    page.locator('[data-room-pane-button="doc"]:visible');
  const box = (page: Page) =>
    page.locator("[data-room-composer] [data-composer]:visible");
  const field = (page: Page) => box(page).getByRole("textbox").first();
  const preview = (page: Page) =>
    page.locator("[data-document] [data-document-preview]:visible");
  const peek = (page: Page) => page.locator("[data-focus-peek]");
  const typed = (page: Page) =>
    field(page).evaluate((node) =>
      node instanceof HTMLTextAreaElement ? node.value : node.textContent,
    );
  const top = () =>
    phone.locator("[data-room-chat]").evaluate((node) => node.scrollTop);
  const closed = () =>
    phone.waitForFunction(
      () => !document.querySelector("[data-room-layout][data-sheet]"),
    );
  const opened = () =>
    phone.locator('[data-room-layout][data-sheet="doc"]').waitFor();
  const url = `${base}/b/${room_id}?t=${thread}`;
  await phone.goto(url, { waitUntil: "networkidle" });
  await phone
    .locator("[data-chat-message]", { hasText: "Recado 25 da oficina." })
    .waitFor();
  await phone
    .locator("[data-room-chat]")
    .evaluate((node) => node.scrollBy(0, -300));
  await phone.waitForTimeout(300);
  const before = await top();
  await shot(phone, "doc-message-chat-390.png");
  await button(phone).tap();
  await opened();
  await shot(phone, "doc-message-open-390.png");
  check(
    (await button(phone).getAttribute("aria-pressed")) === "true",
    "the open doc's button is pressed",
  );
  check(
    (await phone.locator("[data-document-tasks] form").count()) === 0,
    "the doc has no field to add a task",
  );
  const at = (await box(phone).boundingBox())!;
  await preview(phone).evaluate((node) => node.scrollTo(0, node.scrollHeight));
  await shot(phone, "doc-message-end-390.png");
  const after = (await box(phone).boundingBox())!,
    last = (await phone.locator("[data-task]").last().boundingBox())!;
  check(
    after.y === at.y && after.y + after.height <= 844,
    "the message box stays at the foot while the doc scrolls",
  );
  check(last.y + last.height <= after.y, "the doc's last task is over it");
  const draft = "Troca o passo 3 pelo";
  await field(phone).fill(draft);
  await button(phone).tap();
  await closed();
  check(
    (await button(phone).getAttribute("aria-pressed")) === "false" &&
      phone.url() === url,
    "the same button closes the doc, in the same thread",
  );
  check(
    Math.abs((await top()) - before) < 2,
    "the chat is where the person left it",
  );
  check((await typed(phone)) === draft, "the draft is in the chat's box too");
  await shot(phone, "doc-message-closed-390.png");
  await button(phone).tap();
  await opened();
  await phone.goBack();
  await closed();
  check(phone.url() === url, "Back closes the doc, in the same thread");
  await button(phone).tap();
  await opened();
  const message = `${draft} passo 4, por favor.`;
  await field(phone).fill(message);
  await box(phone).locator("[data-composer-send]").tap();
  await peek(phone).filter({ hasText: message }).waitFor();
  await shot(phone, "doc-message-sent-390.png");
  check(
    (await layout(phone).getAttribute("data-sheet")) === "doc" &&
      (await typed(phone)) === "",
    "after the send the person is in the doc, with an empty box",
  );
  await tool("post", {
    room_id,
    thread,
    text: "Troquei: o passo 4 agora vem antes do 3.",
  });
  await peek(phone).filter({ hasText: "Troquei" }).waitFor();
  await shot(phone, "doc-message-reply-390.png");
  await phone.locator("[data-document-edit]").tap();
  await box(phone).waitFor({ state: "hidden" });
  await shot(phone, "doc-message-edit-390.png");
  await phone.locator("[data-document-edit]").tap();
  await box(phone).waitFor();
  // The room's doc, from the thread: the message goes to the main thread.
  await phone.locator("[data-document-more]").tap();
  await phone.locator("[data-document-scope=room]").click();
  await preview(phone).getByText("Aulas abertas").waitFor();
  const toMain = "Coloca também uma aula de torno.";
  await field(phone).fill(toMain);
  await box(phone).locator("[data-composer-send]").tap();
  await peek(phone).filter({ hasText: toMain }).waitFor();
  await shot(phone, "doc-message-room-390.png");
  await peek(phone).tap();
  await closed();
  const row = (page: Page, text: string) =>
    page.locator("[data-chat-message]", { hasText: text });
  await row(phone, toMain).waitFor();
  check(
    !phone.url().includes(thread) && (await row(phone, message).count()) === 0,
    "the room doc's message is in the main thread, the thread doc's is not",
  );
  await phone.goto(url, { waitUntil: "networkidle" });
  await row(phone, message).waitFor();
  check(
    (await row(phone, toMain).count()) === 0,
    "the thread doc's message is in its thread",
  );
  await phone.close();

  const desk = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await desk.goto(url, { waitUntil: "networkidle" });
  const pane = desk.locator("[data-room-document]");
  if (!(await pane.isVisible())) await button(desk).click();
  await pane.waitFor();
  if ((await layout(desk).getAttribute("data-pane")) !== "doc")
    await button(desk).click();
  await preview(desk).waitFor();
  check((await box(desk).count()) === 1, "one message box beside the doc");
  await shot(desk, "doc-message-split-1440.png");
  await button(desk).click();
  await pane.waitFor({ state: "hidden" });
  await shot(desk, "doc-message-closed-1440.png");
  await button(desk).click();
  await pane.waitFor();
  await desk.locator("[data-document-expand]").click();
  const over = "Acrescenta o horário de chegada.";
  await field(desk).fill(over);
  await preview(desk).evaluate((node) => node.scrollTo(0, node.scrollHeight));
  await desk.waitForTimeout(300);
  const end = (await desk.locator("[data-task]").last().boundingBox())!;
  check(
    end.y + end.height <= (await box(desk).boundingBox())!.y,
    "Expand: the doc's last task is over the message box",
  );
  await desk.keyboard.press("Enter");
  await peek(desk).filter({ hasText: over }).waitFor();
  await shot(desk, "doc-message-expand-1440.png");
  await desk.close();
}

/**
 * A done thread's avatar at 45% (--done-avatar, room f94aedb83899): a room with two open threads and two done (one of a
 * colleague), at 1440 px, light and dark, under Todas and Done: the sidebar and a close-up of the rows. The run fails if
 * a done row's avatar is not at 0.45 or an open row's avatar is not at 1.
 */
async function doneAvatarScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const colleague = `bia@${domain}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const desk = await context.newPage();
    await threadRoom(
      "Sala com threads feitas",
      [
        { id: "f0000001", title: "Revisar o fluxo de cadastro" },
        {
          id: "f0000002",
          title: "Atualizar a página de preços",
          theirs: true,
        },
        { id: "f0000003", title: "Preparar a demo de sexta", done: true },
        {
          id: "f0000004",
          title: "Corrigir o link do rodapé",
          theirs: true,
          done: true,
        },
      ],
      desk,
      colleague,
    );
    for (const chip of ["all", "done"] as const) {
      await desk.locator(`[data-list-pill=${chip}]`).click();
      await desk.mouse.move(0, 0);
      await desk.waitForTimeout(400);
      const looks = await desk
        .locator("[data-room-sidebar] [data-inbox-wrap]:visible")
        .evaluateAll((rows) =>
          rows.map((row) => ({
            id: row.getAttribute("data-inbox-wrap")!,
            opacity: getComputedStyle(row.querySelector("[data-inbox-avatar]")!)
              .opacity,
          })),
        );
      for (const look of looks) {
        const done = look.id === "f0000003" || look.id === "f0000004";
        if (look.opacity !== (done ? "0.45" : "1"))
          throw new Error(
            `${chip}: the avatar of ${look.id} is at ${look.opacity}`,
          );
      }
      const file = `done-avatar-${chip}-${scheme}-1440.png`;
      await desk.screenshot({ path: join(out, file) });
      shots.push(file);
      const rows = `done-avatar-${chip}-${scheme}-rows.png`;
      await desk
        .locator("[data-room-sidebar] [data-inbox-wrap]:visible")
        .first()
        .locator("xpath=..")
        .screenshot({ path: join(out, rows) });
      shots.push(rows);
    }
    await context.close();
  }
}

/**
 * The room inbox's pills and its empty "Pra você" (--for-you-empty, Pamela 2026-12-16; opens on Pra você, deco.chat
 * c0078524 m6025): three rooms where only test colleagues opened threads (3 open threads by 3 people, 1 open thread, and
 * 1 thread that is done). At 1440 px, light and dark, it saves each room as it opens (on Pra você, empty: the line and
 * the pill with its faces), the pill under the pointer and with the keyboard's focus, and Todas after a click on the
 * pill; in light also in English. The run fails if a room does not show the pills, does not open on Pra você, if the
 * pill has the wrong text or faces, if the done room shows a pill, or if the pill does not open Todas. `--before` takes
 * the screens without the checks.
 */
/** --review-ask: a task of yours in review, the card over the composer and its pill (Pamela, deco.chat thread
 *  3bf05c29, "Pedido de ok"). A test agent of the dev email finishes a task in a thread with a pull request link, and
 *  another without a link. At 1440 and 390 px, light and dark: the card, the pill (Depois), and "Pedir ajuste" open.
 *  `--before` names the files before-… and skips what main does not have. */
async function reviewAskScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const tag = flag("before") ? "before" : "after";
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const colleague = `bia@${email.split("@")[1] ?? "example.test"}`;
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const room = await threadRoom(
    "Produto · Web",
    [
      { id: "c0000001", title: "Link mágico expirado" },
      { id: "c0000002", title: "Busca sem resultado" },
    ],
    setup,
    colleague,
  );
  await setup.close();
  const agent = await connectTestAgent(email, "Claude Code (test)");
  await agent.switchOn(room);
  const finish = async (thread: string, title: string, text: string) => {
    const made = (await agent("add_task", {
      room_id: room,
      epic_id: thread,
      title,
      owner: email,
    })) as { id?: string; task_id?: string };
    const task = made.id ?? made.task_id;
    assert(task, `--review-ask: add_task gave no id (${JSON.stringify(made)})`);
    await agent("post", { room_id: room, thread, text });
    await agent("set_task_status", {
      room_id: room,
      task_id: task,
      status: "review",
    });
  };
  await finish(
    "c0000001",
    "Tela de link expirado",
    'A tela explica que o link venceu e oferece "Mandar um novo link".\n\nPR: https://github.com/decocms/chat/pull/1612',
  );
  await finish(
    "c0000002",
    "Mensagem de busca vazia",
    "Pronto: a busca vazia repete o termo que a pessoa procurou.",
  );
  for (const scheme of ["light", "dark"] as const)
    for (const width of [1440, 390]) {
      const page = await browser.newPage({
        viewport: { width, height: width > 500 ? 900 : 844 },
        colorScheme: scheme,
      });
      const shot = async (what: string) => {
        await page.mouse.move(0, 0);
        await page.waitForTimeout(500);
        const file = `review-ask-${what}-${scheme}-${width}-${tag}.png`;
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      };
      for (const [thread, what] of [
        ["c0000001", "card"],
        ["c0000002", "nolink"],
      ] as const) {
        await page.goto(`${base}/b/${room}?t=${thread}`, {
          waitUntil: "networkidle",
        });
        const card = page.locator("[data-ask-wait]:visible");
        const pill = page.locator("[data-ask-pill]:visible");
        await card.or(pill).first().waitFor({ timeout: 15000 });
        if (!(await card.count())) await pill.click();
        await card.waitFor();
        await shot(what);
        if (what !== "card") continue;
        const later = page.locator("[data-review-later]:visible");
        if (await later.count()) await later.click();
        else await page.keyboard.press("Escape");
        await pill.waitFor();
        await shot("pill");
        const adjust = page.locator("[data-review-adjust]:visible");
        await pill.click();
        if (!(await adjust.count())) continue;
        await adjust.click();
        await page
          .locator("[data-review-reason]:visible")
          .fill("o botão tá muito escondido");
        await shot("adjust");
      }
      await page.close();
    }
}

async function forYouEmptyScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const before = flag("before");
  const tag = before ? "before" : "after";
  const check = (ok: boolean, what: string) => {
    if (!ok && !before) throw new Error(`--for-you-empty: ${what}`);
  };
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const people = [
    ["bia", "Bia de Teste"],
    ["caio", "Caio de Teste"],
    ["dani", "Dani de Teste"],
  ].map(([user, name]) => ({ email: `${user}@${domain}`, name: name! }));
  for (const person of people)
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${person.email}', '${person.name}')`}`.quiet();
  // A room where each colleague opens one thread and writes in it; `done` marks the threads done.
  async function room(title: string, who: typeof people, done = false) {
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title }),
    });
    if (!made.ok) throw new Error(`create room: ${made.status}`);
    const { id } = (await made.json()) as { id: string };
    const titles = [
      "Revisar o fluxo de cadastro",
      "Atualizar a página de preços",
      "Preparar a demo de sexta",
    ];
    for (const [index, person] of who.entries()) {
      await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO members (book_id, email) VALUES ('${id}', '${person.email}')`}`.quiet();
      const page = await browser.newPage();
      await page.goto(
        `${base}/api/dev/as?email=${encodeURIComponent(person.email)}`,
      );
      await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
      const thread = crypto.randomUUID().slice(0, 8);
      await commands(page, id, [
        { t: "epic", title: titles[index]!, id: thread },
        {
          t: "msg",
          thread,
          text: "Vou olhar isto hoje.",
          client_id: crypto.randomUUID(),
        },
        ...(done ? [{ t: "epic.done", id: thread, done: true }] : []),
      ]);
      await page.close();
    }
    return id;
  }
  const rooms = [
    { id: await room("Sala com três threads", people), open: 3 },
    { id: await room("Sala com uma thread", people.slice(0, 1)), open: 1 },
    {
      id: await room("Sala com tudo feito", people.slice(0, 1), true),
      open: 0,
    },
  ];
  const chips = (page: Page) =>
    page
      .locator("[data-room-sidebar] [data-list-pill]")
      .evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-list-pill")),
      );
  const selected = (page: Page) =>
    page
      .locator("[data-room-sidebar] [data-list-pill][aria-selected=true]")
      .getAttribute("data-list-pill");
  const runs = [
    { scheme: "light", locale: "pt-BR" },
    { scheme: "dark", locale: "pt-BR" },
    { scheme: "light", locale: "en-US" },
  ] as const;
  for (const { scheme, locale } of runs) {
    const en = locale === "en-US";
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale,
      colorScheme: scheme,
    });
    const desk = await context.newPage();
    await context.addCookies([
      { name: "vb_lang", value: en ? "en" : "pt", url: base },
    ]);
    for (const { id, open } of en ? rooms.slice(0, 1) : rooms) {
      const name = `for-you-${open}-${tag}-${scheme}${en ? "-en" : ""}`;
      await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
      await desk
        .locator("[data-room-sidebar] [data-list-pill]")
        .first()
        .waitFor();
      await desk.mouse.move(0, 0);
      await desk.waitForTimeout(400);
      check(
        JSON.stringify((await chips(desk)).slice(0, 3)) ===
          '["you","all","unread"]',
        `${name}: the chips are ${JSON.stringify(await chips(desk))}`,
      );
      check(
        (await selected(desk)) === "you",
        `${name}: it opened on ${await selected(desk)}`,
      );
      await desk.screenshot({ path: join(out, `${name}-landing-1440.png`) });
      shots.push(`${name}-landing-1440.png`);
      const you = desk.locator('[data-room-sidebar] [data-list-pill="you"]');
      if (!(await you.count())) continue;
      if ((await selected(desk)) !== "you") {
        await you.click();
        await desk.mouse.move(0, 0);
        await desk.waitForTimeout(300);
      }
      await desk.screenshot({ path: join(out, `${name}-empty-1440.png`) });
      shots.push(`${name}-empty-1440.png`);
      const sidebar = desk.locator("[data-room-sidebar] [data-sidebar-inbox]");
      await sidebar.screenshot({ path: join(out, `${name}-empty-inbox.png`) });
      shots.push(`${name}-empty-inbox.png`);
      const pill = desk.locator(
        "[data-room-sidebar] [data-inbox-open-threads]",
      );
      if (!open) {
        check(
          (await pill.count()) === 0,
          `${name}: a pill with no open thread`,
        );
        continue;
      }
      const text = (await pill.textContent())?.trim();
      const want = en
        ? open === 1
          ? "1 open thread"
          : `${open} open threads`
        : open === 1
          ? "1 thread aberta"
          : `${open} threads abertas`;
      check(text === want, `${name}: the pill says ${text}`);
      check(
        (await pill.locator("[data-avatar-stack-item]").count()) ===
          Math.min(open, 3),
        `${name}: the pill has the wrong number of faces`,
      );
      await pill.hover();
      await desk.waitForTimeout(250);
      await sidebar.screenshot({ path: join(out, `${name}-hover-inbox.png`) });
      shots.push(`${name}-hover-inbox.png`);
      await desk.mouse.move(0, 0);
      await pill.focus();
      await desk.keyboard.press("Shift+Tab");
      await desk.keyboard.press("Tab");
      await desk.waitForTimeout(200);
      await sidebar.screenshot({ path: join(out, `${name}-focus-inbox.png`) });
      shots.push(`${name}-focus-inbox.png`);
      await desk.keyboard.press("Enter");
      await desk.waitForTimeout(300);
      check(
        (await selected(desk)) === "all",
        `${name}: the pill did not open Todas`,
      );
      await desk.screenshot({ path: join(out, `${name}-after-pill-1440.png`) });
      shots.push(`${name}-after-pill-1440.png`);
    }
    await context.close();
  }
}

/** "Arquivar sala" for everyone (thread a84eeb49): the confirm, the archived room (banner, read-only composer, the
 *  line) and "Salas arquivadas" (the company's rooms, member or not, and Minhas with an old archive only for you), in
 *  light and dark at 1440 and 390. Test rooms and people only. */
async function archiveScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(`archive: ${path} answered ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  const { email } = (await (await fetch(`${base}/api/me`)).json()) as {
    email: string;
  };
  const domain = email.split("@")[1];
  const bia = `bia@${domain}`;
  await post("/api/me", { name: "Bia Souza" }, bia);
  // Bia's room, archived by her: in the company's list, "Ver" (you are not a member).
  const { id: biaRoom } = await post(
    "/api/books",
    { title: "Feira 2026" },
    bia,
  );
  await post(`/api/books/${biaRoom}/org`, { open: true }, bia);
  await post(
    `/api/books/${biaRoom}/archive`,
    { archived: true, scope: "room" },
    bia,
  );
  // A room you archived only for yourself, before "Arquivar sala": Minhas, "Só para você".
  const { id: old } = await post("/api/books", { title: "Rascunhos antigos" });
  await post(`/api/books/${old}/archive`, { archived: true });
  // The room archived from its menu, for everyone.
  const { id: room } = await post("/api/books", {
    title: "Lançamento do site",
  });
  await post(`/api/books/${room}/org`, { open: true });
  const take = async (page: Page, file: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const desk = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await send(desk, "Subimos a versão nova na sexta.");
  await send(desk, "Fechado: o lançamento fica para janeiro.");
  await desk
    .locator(`[data-room-id="${room}"]`)
    .first()
    .click({ button: "right" });
  await desk.locator("[data-room-menu-archive]").click();
  await desk.locator("[data-room-archive-points]").waitFor();
  await take(desk, "archive-confirm-1440.png");
  await desk.locator("[data-room-archive] button").last().click();
  await desk.locator("[data-room-archived]").waitFor({ timeout: 15_000 });
  const listed = (
    (await (await fetch(`${base}/api/me`)).json()) as {
      books: { id: string }[];
    }
  ).books.some((b) => b.id === room);
  if (listed) throw new Error("archive: the room is still in /api/me");
  for (const [width, scheme] of [
    [1440, "light"],
    [1440, "dark"],
    [390, "light"],
    [390, "dark"],
  ] as const) {
    const phone = width === 390;
    const context = await browser.newContext({
      viewport: phone ? { width, height: 844 } : { width, height: 900 },
      isMobile: phone,
      hasTouch: phone,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await page.locator("[data-archived-composer]").waitFor();
    await take(page, `archive-room-${width}-${scheme}.png`);
    await page.goto(`${base}/archived`, { waitUntil: "networkidle" });
    await page.locator(`[data-archived-room="${room}"]`).waitFor();
    await take(page, `archive-list-${width}-${scheme}.png`);
    await context.close();
  }
  // Restore from the room: the composer comes back and the room is in /api/me again.
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await desk.locator("[data-room-restore]").click();
  await desk.locator("[data-archived-composer]").waitFor({ state: "detached" });
  const back = (
    (await (await fetch(`${base}/api/me`)).json()) as {
      books: { id: string }[];
    }
  ).books.some((b) => b.id === room);
  if (!back) throw new Error("archive: the restored room is not in /api/me");
  await take(desk, "archive-restored-1440.png");
  await desk.close();
}

/**
 * The smart Inbox v5 (--smart-inbox, approved mock smart-inbox-v5): at 1440 px in light and dark, the rail's cube opens
 * it in the home's frame, with the sidebar's Conversas (threads and rooms, newest first) and DMs, the agent's review in
 * the chat, and the doc "Hoje" with "Uso da semana" (no "Precisa de você" and no agents' questions at the sidebar's
 * foot: chat's summary has them); "Seus agents" from the box over your name (Agents: today's list of agents) and
 * from the usage card (Uso e ritmo). At 390 px in light and dark, the foot bar's
 * Inbox (the room, no usage), Threads and Salas, and "Seus agents" from the bar on both tabs. Then a normal person with
 * no agent (everyone has it since 2026-12-15) at 1440 px and 390 px in light and dark: their own Inbox with "Seu agent · Conectar" at the sidebar's foot. The run fails if Equipe shows, if a tab or the usage card is
 * missing, or if the phone's Inbox starts with the usage. The
 * waits, threads, agents and usage are test data (the local D1, a test agent, faked answers).
 */
async function smartInboxScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      json: (await response.json()) as { id?: string },
    };
  };
  const sql = (query: string) =>
    $`bunx wrangler d1 execute chat --local --command ${query}`.quiet();
  const { email } = (await (await fetch(`${base}/api/me`)).json()) as {
    email: string;
  };
  const bia = "bia@example.test";
  await post("/api/me", { name: "Bia Souza" }, bia);
  const { id: site } = (await post("/api/books", { title: "Site novo" })).json;
  const { id: loja } = (await post("/api/books", { title: "Loja" })).json;
  const waits = [
    [
      loja,
      "a5",
      "main",
      "",
      email,
      "Posso rodar a migração no banco de teste?",
      4,
    ],
    [
      site,
      "m3",
      "f0000001",
      "Página de preços",
      bia,
      "Ana, confirma o preço do plano anual?",
      12,
    ],
    [
      loja,
      "m4",
      "f0000002",
      "Frete grátis",
      bia,
      "Qual é o valor mínimo pro frete grátis?",
      90,
    ],
    [
      site,
      "t7",
      "f0000003",
      "Busca",
      bia,
      "Revisar o texto da busca vazia",
      180,
    ],
    [site, "ef0000004", "f0000004", "Rodapé", "", "review|3/3", 1500],
  ] as const;
  const take = async (page: Page, file: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  /** Your agents in the smart Inbox: a Claude Code on this computer (free, with a usage reading), a Codex on this
   *  computer that works (a reading that runs out before the reset: "acaba …"), a Claude on a Mac mini switched off here (no reading: "sem dado"), and
   *  the Codex of a server that never joined (Ligar como). Faked answers, test data only. */
  const fakeAgents = async (page: Page) => {
    const now = Date.now();
    const machine = (
      id: string,
      name: string,
      kinds: Record<string, string>,
    ) => ({
      id,
      name,
      kind: "herdr-app",
      online: true,
      seen_at: now,
      on: true,
      kinds,
    });
    const week = (pct: number) => ({
      at: now,
      seven_day: {
        pct,
        resets_at: Math.round((now + 0.54 * 7 * 864e5) / 1000),
      },
    });
    const agent = (
      id: string,
      name: string,
      kind: string,
      at: string,
      on: boolean,
      working: boolean,
      usage?: object,
    ) => ({
      id,
      name,
      kind,
      machine: at,
      machine_name:
        at === "m_mac" ? "MacBook da Ana" : "Mac mini do escritório",
      managed: true,
      online: true,
      on,
      listening: on && !working,
      working,
      ...(usage ? { usage } : {}),
    });
    // Each agent is also its own @name row (shared/callable.ts), as the server lists it: the agents' list reads both.
    const withCallable = (mine: ReturnType<typeof agent>[]) => ({
      mine,
      callable: mine.map((p) => ({
        id: p.id,
        name: p.name,
        email,
        source: "agent" as const,
        kind: p.kind,
        machine: p.machine,
        process: p.on ? "a_" + "9".repeat(32) : null,
        on: p.on,
        listening: p.listening,
        context: null,
      })),
    });
    await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
      const response = await route.fetch();
      const data = (await response.json()) as Record<string, unknown>;
      await route.fulfill({
        response,
        json: {
          ...data,
          machines: [
            machine("m_mac", "MacBook da Ana", {
              claude: "2.1.0",
              codex: "0.9.0",
            }),
            machine("m_mini", "Mac mini do escritório", {
              claude: "2.1.0",
              codex: "0.9.0",
            }),
          ],
          ...withCallable([
            agent(
              "a_" + "1".repeat(32),
              "claude",
              "claude",
              "m_mac",
              true,
              false,
              {
                ...week(10),
                five_hour: {
                  pct: 22,
                  resets_at: Math.round(now / 1000) + 3 * 3600,
                },
              },
            ),
            agent(
              "a_" + "2".repeat(32),
              "codex",
              "codex",
              "m_mac",
              true,
              true,
              week(62),
            ),
            agent(
              "a_" + "3".repeat(32),
              "claude-mini",
              "claude",
              "m_mini",
              false,
              false,
            ),
          ]),
        },
      });
    });
  };
  // Conversas: threads of yours and of Bia in two rooms, and a room of its own.
  const page0 = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await threadRoom(
    "Loja de plantas",
    [{ id: "f0000002", title: "Frete grátis acima de 150", theirs: true }],
    page0,
    bia,
  );
  await threadRoom(
    "Café da esquina",
    [{ id: "f0000005", title: "Cardápio de verão" }],
    page0,
    bia,
  );
  await send(page0, "Troquei a foto do suco.");
  await page0.close();
  const { id: mine } = (await post("/api/smart-inbox", {})).json;
  // The agent's review, as the smart Inbox's rules ask (shared/agentRules.ts "smart-inbox"): a test agent of the dev
  // email posts it in the room.
  const agent = await connectTestAgent(email, "Claude Code (test)");
  await agent.switchOn(mine!);
  await agent("post", {
    room_id: mine,
    text: [
      "Bom dia, Ana. Li tudo desde ontem: 4 salas e 2 DMs. **Semana sobrando** (sobra 78%): deixei a busca vazia pronta pra passar pro Codex. Quatro coisas precisam de você, cada uma com o próximo passo pronto.",
      "",
      "1. **Página de preços** (Site novo) · Bia espera há 12 min. Eu confirmaria R$ 990 no anual: bate com a tabela. _Responder com o rascunho?_",
      "2. **Frete grátis** (Loja) · Bia pergunta há 1 h. Eu testaria só no Sul por 2 semanas. _Mandar a proposta pra Bia?_",
      "3. **Busca** (Site novo) · tarefa em revisão há 3 h. É pequena: o aviso está em inglês. _Passar pro Codex?_",
      "4. **Rodapé** (Site novo) · pronto pra fechar há 1 dia. _Fechar a thread?_",
    ].join("\n"),
  });
  const open = async (page: Page) => {
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    await page.locator("[data-tour=inbox] button:visible").click();
    await page.waitForURL(/\/b\/si[0-9a-f]{20}/);
    await page.locator("[data-smart-brief]:visible").waitFor();
  };
  for (const scheme of ["light", "dark"] as const) {
    await sql(`DELETE FROM waits WHERE email = '${email}'`);
    const now = Date.now();
    await sql(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ${waits
        .map(
          ([book, ref, thread, topic, author, text, minutes]) =>
            `('${book}', '${ref}', '${email}', '${thread}', '${topic}', '${author}', '${text}', ${now - minutes * 60_000})`,
        )
        .join(", ")}`,
    );
    await post("/api/me", { name: "Ana Lima" }); // also makes /api/me read D1 again
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const desk = await context.newPage();
    await fakeAgents(desk);
    await desk.goto(`${base}/`, { waitUntil: "networkidle" });
    await desk.evaluate(() => localStorage.removeItem("vb:smart-sidebar"));
    await open(desk);
    // One Inbox: no Inbox row, the sidebar is Todas | DMs, no Equipe, the usage card on top of "Hoje".
    assert.equal(await desk.locator("[data-home-inbox-desk]").count(), 0);
    assert.equal(
      await desk
        .locator("[data-home-tab]")
        .evaluateAll((tabs) =>
          tabs.map((tab) => tab.getAttribute("data-home-tab")).join(),
        ),
      "all,dms",
    );
    assert.equal(
      await desk.locator("[data-room-pane-button=people]").count(),
      0,
    );
    await desk.locator("[data-smart-usage=card]:visible").waitFor();
    await desk.locator("[data-conversa-room]:visible").first().waitFor();
    await desk.locator("[data-thread-inbox-row]:visible").nth(2).waitFor();
    // No "Precisa de você" in the doc pane and no agents' questions at the sidebar's foot: chat's summary has them
    // (Pamela, 2026-12-17, "Tira os repetidos"). The agents' box over your name stays.
    for (const gone of [
      "[data-wait]",
      "[data-agent-ask]",
      "[data-inbox-shortcut]",
    ])
      assert.equal(await desk.locator(`${gone}:visible`).count(), 0, gone);
    await desk.locator("[data-agent-footer]:visible").waitFor();
    await take(desk, `smart-v5-conversas-${scheme}-1440.png`);
    await desk.locator("[data-list-pill=dms]").click();
    await desk.locator("[data-dm-nav]:visible").waitFor();
    await take(desk, `smart-v5-dms-${scheme}-1440.png`);
    await desk.locator("[data-list-pill=all]").click();
    {
      // "Seus agents" from the box over your name: Agents (today's list, AgentRows), then Uso e ritmo from the usage
      // card.
      await desk.locator("[data-agent-summary]:visible").click();
      await desk.locator("[data-smart-agents]").waitFor();
      for (const state of ["listening", "working", "off"])
        assert.ok(
          await desk
            .locator(`[data-smart-agent-list] [data-agent-stage=${state}]`)
            .count(),
          `Seus agents: no agent ${state}`,
        );
      assert.ok(
        await desk.locator("[data-smart-agent=never]").count(),
        "Seus agents: no Ligar como",
      );
      await take(desk, `smart-v5-agents-${scheme}-1440.png`);
      await desk.keyboard.press("Escape");
      await desk.locator("[data-smart-usage=card]").click();
      await desk.locator("[data-smart-usage=full]:visible").waitFor();
      await take(desk, `smart-v5-usage-${scheme}-1440.png`);
      await desk.keyboard.press("Escape");
    }
    await context.close();
  }
  for (const scheme of ["light", "dark"] as const) {
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const page = await phone.newPage();
    await fakeAgents(page);
    await page.goto(`${base}/b/${mine}`, { waitUntil: "networkidle" });
    await page.locator("[data-phone-tabs]").waitFor();
    // The phone's Inbox is the review, not the usage.
    assert.equal(await page.locator("[data-smart-usage]:visible").count(), 0);
    await take(page, `smart-v5-phone-inbox-${scheme}-390.png`);
    await page.locator("[data-phone-tab=threads]").click();
    await page.locator("[data-home-tab=threads]").waitFor();
    await take(page, `smart-v5-phone-threads-${scheme}-390.png`);
    await page.locator("[data-phone-tab=rooms]").click();
    await page.locator("[data-home-tab=rooms]").waitFor();
    await take(page, `smart-v5-phone-salas-${scheme}-390.png`);
    {
      await page.locator("[data-phone-tab=inbox]").click();
      await page.waitForURL(/\/b\/si[0-9a-f]{20}/);
      await page.locator("[data-smart-agents-button]").click();
      await page.locator("[data-smart-agents]").waitFor();
      await take(page, `smart-v5-phone-agents-${scheme}-390.png`);
      await page.locator("[data-smart-tab=usage]").click();
      await page.locator("[data-smart-usage=full]:visible").waitFor();
      await take(page, `smart-v5-phone-usage-${scheme}-390.png`);
    }
    await phone.close();
  }
  // A normal person (everyone has the smart Inbox, 2026-12-15): Bia, with no agent on. Her cube (computer) or the
  // foot bar's Inbox (phone) makes her own room on the first open; with no agent on there, the doc shows the hint and
  // nothing is posted. Ana's room stays closed to her.
  for (const scheme of ["light", "dark"] as const)
    for (const [width, height, tag] of [
      [1440, 900, "1440"],
      [390, 844, "390"],
    ] as const) {
      const other = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: scheme,
        ...(width < 900 ? { isMobile: true, hasTouch: true } : {}),
      });
      await other.addCookies([{ name: "dev_as", value: bia, url: base }]);
      const page = await other.newPage();
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      if (width > 900) {
        await page.locator("[data-list-pills]").waitFor();
        assert.equal(await page.locator("[data-home-inbox-desk]").count(), 0);
        await page.locator("[data-tour=inbox] button:visible").click();
      } else {
        await page.locator("[data-phone-tabs]").waitFor();
        await take(page, `smart-everyone-home-${scheme}-${tag}.png`);
        await page.locator('[data-phone-tab="inbox"]').click();
      }
      await page.waitForURL(/\/b\/si[0-9a-f]{20}/);
      assert.notEqual(new URL(page.url()).pathname, `/b/${mine}`);
      // With no agent: the sidebar foot's "Seu agent · Conectar" on a computer, as in any room (no banner: Pamela,
      // 2026-12-17); the bar's agent button on a phone.
      await page
        .locator(
          width < 900
            ? "[data-smart-agents-button]:visible"
            : "[data-agent-footer] [data-agent-connect]:visible",
        )
        .waitFor();
      if (width < 900) {
        // A phone's Inbox starts with the chat; its Doc shows "Hoje".
        await page.locator("[data-phone-tabs]").waitFor();
        await take(page, `smart-everyone-inbox-${scheme}-${tag}.png`);
        await page
          .locator('[data-room-pane-button="doc"]:visible')
          .first()
          .click();
      }
      await take(
        page,
        `smart-everyone-${width < 900 ? "hoje" : "inbox"}-${scheme}-${tag}.png`,
      );
      if (width > 900 && scheme === "light") {
        await page.goto(`${base}/b/${mine}`, { waitUntil: "networkidle" });
        assert.equal(await page.locator("[data-smart-brief]").count(), 0);
        await take(page, "smart-v5-outsider-1440.png");
      }
      await other.close();
    }
}

/**
 * chat's summary of the day in the smart Inbox (--inbox-brief, approved mock 7e0ce96a fluxo-1..4): at 1440 px and 390 px
 * in light and dark, the summary (Precisa de você, Parecem concluídas with its proof, Paradas with "Lembrar Bia"), the
 * sidebar foot's "Seu agent · Conectar" (a computer; no banner over the composer), then at 1440 px "Triar agora" one row at a time (receipts on top) and its end. The run
 * fails if a group is missing, the summary is posted twice, or anything around it repeats it (a "Precisa de você" list,
 * or the agents' questions at the sidebar's foot). Then a room (a phone: the home) shows the agents'
 * questions as one line, "2 precisam de você · Abrir Inbox", that opens the Inbox. The rooms, threads, waits and
 * for_you rows are test data (the local D1).
 */
async function inboxBriefScreens(
  browser: import("playwright").Browser,
  shots: string[],
  chat = false,
) {
  const call = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  const sql = (query: string) =>
    $`bunx wrangler d1 execute chat --local --command ${query}`.quiet();
  const { email } = (await (await fetch(`${base}/api/me`)).json()) as {
    email: string;
  };
  const bia = "bia@example.test";
  await call("/api/me", { name: "Bia Souza" }, bia);
  await call("/api/me", { name: "Ana Lima" });
  // A clean slate for the summary: the threads of an earlier run (local D1, test data) do not count.
  await sql(`DELETE FROM for_you WHERE email = '${email}'`);
  const page0 = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const produto = await threadRoom(
    "Produto",
    [
      { id: "b0000001", title: "Webhook do PR feed" },
      { id: "b0000002", title: "Review #1308" },
      { id: "b0000003", title: "Paridade do layout" },
      { id: "b0000004", title: "Plano do Q1" },
      { id: "b0000005", title: "Preço do plano anual" },
    ],
    page0,
    bia,
  );
  const loja = await threadRoom(
    "Loja",
    [{ id: "b0000006", title: "Frete grátis" }],
    page0,
    bia,
  );
  await page0.close();
  for (const book of [produto, loja]) {
    await call(`/api/books/${book}/members`, { email: bia }).catch(() => {});
    await call(`/api/books/${book}/invite`, { yes: true }, bia).catch(() => {});
  }
  const say = (book: string, thread: string, text: string, as?: string) =>
    call(`/api/books/${book}/post`, { text, thread }, as);
  await say(produto, "b0000001", "O token do webhook é por sala?", bia);
  await say(
    produto,
    "b0000001",
    "Bia, é por sala. Consegue trocar o do Produto até sexta?",
  );
  await say(
    produto,
    "b0000003",
    "Os dois lados batem, pronto pra fechar.",
    bia,
  );
  const H = 3600e3;
  const now = Date.now();
  // The for_you rows as the rooms leave them, aged: a thread you answered 3 days ago (stuck on Bia), one an agent
  // delivered, one whose last line says it can close.
  await sql(
    `UPDATE for_you SET ts = ${now - 74 * H}, last_author = '${email}', last_kind = NULL, last_text = 'Bia, é por sala. Consegue trocar o do Produto até sexta?' WHERE email = '${email}' AND book_id = '${produto}' AND thread = 'b0000001'`,
  );
  await sql(
    `UPDATE for_you SET ts = ${now - 5 * H}, status = 'review', last_kind = 'agent', last_text = 'Revisei os 12 arquivos, está pronto.' WHERE email = '${email}' AND book_id = '${produto}' AND thread = 'b0000002'`,
  );
  await sql(
    `UPDATE for_you SET ts = ${now - 20 * H}, last_author = '${bia}', last_text = 'Os dois lados batem, pronto pra fechar.' WHERE email = '${email}' AND book_id = '${produto}' AND thread = 'b0000003'`,
  );
  const waits = [
    [
      produto,
      "a9",
      "b0000004",
      "Plano do Q1",
      "",
      "Claude: qual canal entra primeiro, Pix ou boleto?",
      6,
    ],
    [
      produto,
      "m3",
      "b0000005",
      "Preço do plano anual",
      bia,
      "Ana, confirma o preço do plano anual?",
      12,
    ],
    [
      loja,
      "a5",
      "b0000006",
      "Frete grátis",
      "",
      "Codex pede permissão para rodar a migração no banco de teste",
      3,
    ],
    [loja, "t7", "main", "", bia, "Revisar o texto da busca vazia", 180],
  ] as const;
  await sql(`DELETE FROM waits WHERE email = '${email}'`);
  await sql(
    `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ${waits
      .map(
        ([book, ref, thread, topic, author, text, minutes]) =>
          `('${book}', '${ref}', '${email}', '${thread}', '${topic}', '${author}', '${text}', ${now - minutes * 60_000})`,
      )
      .join(", ")}`,
  );
  // --inbox-chat: chat's official notices, written in the person's Inbox ("chat") by the admin route (local token of
  // .dev.vars; src/chatChannel.ts). Carla gets older ones first (one with a file, as the retros of 2026-12-17 had), so
  // the Inbox shows its history (Gimenes, msg 3122: one Inbox, no separate channel).
  const admin = async (path: string, init: RequestInit) => {
    const vars = readFileSync(".dev.vars", "utf8");
    const token = /^MCP_AUTH_TOKEN=(.+)$/m.exec(vars)?.[1]?.trim();
    if (!token)
      throw new Error("--inbox-chat needs MCP_AUTH_TOKEN in .dev.vars");
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${token}` },
    });
    if (!response.ok)
      throw new Error(`${path}: ${response.status} ${await response.text()}`);
    return (await response.json()) as { file_id?: string; room_id?: string };
  };
  const send = (to: string, key: string, text: string, files?: string[]) =>
    admin("/api/admin/chat-channel/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: to, key, text, files }),
    });
  const notice = async (to: string) => {
    if (!chat) return;
    await send(
      to,
      `inbox-chat-${to.split("@")[0]}-v1`,
      "O Inbox agora mora no chat: avisos, novidades e o seu resumo do dia numa conversa só.",
    );
  };
  const history = [
    "Sua retro da semana está pronta: o que foi entregue, o que travou e o próximo passo.",
    "Lembrete: a retro fica aqui no chat, junto com os outros avisos.",
  ];
  const olderNotices = async (to: string) => {
    if (!chat) return;
    const name = to.split("@")[0];
    const { file_id } = await admin(
      `/api/admin/chat-channel/files?email=${encodeURIComponent(to)}&name=retro.html&key=inbox-chat-${name}-retro-file`,
      {
        method: "POST",
        headers: { "content-type": "text/html" },
        body: "<!doctype html><title>Retro</title><h1>Retro da semana</h1>",
      },
    );
    await send(to, `inbox-chat-${name}-retro`, history[0]!, [file_id!]);
    await send(to, `inbox-chat-${name}-retro-note`, history[1]!);
  };
  await notice(email);
  await call("/api/me", { name: "Ana Lima" }); // makes /api/me read D1 again
  const { id: inbox } = await call("/api/smart-inbox", {});
  const take = async (page: Page, file: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  if (chat) {
    // The default open (mock chat-inbox-v3, item 1): a person with nothing waiting and no agent. The Inbox is "chat":
    // the official notice, the summary ("só você vê"), and the notice bar in the composer's place.
    const carla = "carla@example.test";
    await call("/api/me", { name: "Carla Dias" }, carla);
    await olderNotices(carla);
    await notice(carla);
    const { id: carlaInbox } = await call("/api/smart-inbox", {}, carla);
    for (const scheme of ["light", "dark"] as const)
      for (const [width, height] of [
        [1440, 900],
        [390, 844],
      ] as const) {
        const context = await browser.newContext({
          viewport: { width, height },
          locale: "pt-BR",
          colorScheme: scheme,
          ...(width < 900 ? { isMobile: true, hasTouch: true } : {}),
        });
        await context.addCookies([
          { name: "dev_as", value: encodeURIComponent(carla), url: base },
        ]);
        const page = await context.newPage();
        await page.goto(`${base}/b/${carlaInbox}`, {
          waitUntil: "networkidle",
        });
        await page
          .locator("[data-smart-brief]:visible")
          .last()
          // A new person's first summary can take a while on a busy local Worker.
          .waitFor({ timeout: 45_000 });
        await page.locator("[data-chat-notice]:visible").first().waitFor();
        await page.locator("[data-smart-agent-off]:visible").waitFor();
        // The older notices are in the Inbox's own chat, in order, the file with its message (no separate channel).
        const older = page.locator("[data-chat-message]:visible", {
          hasText: history[0]!,
        });
        await older.waitFor();
        assert.ok(
          await older.getByText("retro.html").count(),
          "the retro's file is in the Inbox",
        );
        const ids = await Promise.all(
          [...history, "O Inbox agora mora no chat"].map(async (text) =>
            Number(
              await page
                .locator("[data-chat-message]:visible", { hasText: text })
                .last()
                .getAttribute("data-chat-message"),
            ),
          ),
        );
        assert.deepEqual(
          ids,
          [...ids].sort((x, y) => x - y),
          "the notices in the order they were sent",
        );
        // The Inbox's chat is as wide as a thread's: the same timeline (Chat.svelte), the same column.
        if (width > 900) {
          const timeline = await page
            .locator("[data-chat-timeline]:visible")
            .boundingBox();
          const column = await page
            .locator("[data-room-chat]:visible")
            .boundingBox();
          assert.ok(
            timeline &&
              column &&
              Math.abs(column.width - timeline.width - 48) <= 2,
            `timeline ${timeline?.width} in column ${column?.width}: not a thread's gutters`,
          );
        }
        assert.equal(
          (await page.locator("[data-chat-private]:visible").count()) > 0,
          true,
          "the summary says only you see it",
        );
        await take(page, `inbox-chat-default-${scheme}-${width}.png`);
        await older.scrollIntoViewIfNeeded();
        await take(page, `inbox-chat-history-${scheme}-${width}.png`);
        await context.close();
      }
  }
  for (const scheme of ["light", "dark"] as const)
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: scheme,
        ...(width < 900 ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      // Test data stays as seeded for the next scheme: E (done) and S (snooze) answer here, not on the server.
      await page.route(
        /\/api\/(books\/[^/]+\/threads\/[^/]+\/done|waits\/resolve-many|smart-inbox\/snooze)(\?|$)/,
        (route) => route.fulfill({ json: { ok: true } }),
      );
      await page.route(/\/api\/smart-inbox\/keep(\?|$)/, (route) =>
        route.fulfill({ json: { ok: true } }),
      );
      await page.goto(`${base}/b/${inbox}`, { waitUntil: "networkidle" });
      const brief = page.locator("[data-smart-brief]:visible").last();
      await brief.waitFor({ timeout: 20_000 });
      assert.equal(
        await page.locator("[data-smart-brief]").count(),
        1,
        "one summary a day",
      );
      for (const group of [
        "[data-brief-need]",
        "[data-brief-done]",
        "[data-brief-stuck]",
      ])
        assert.ok(await brief.locator(group).count(), `summary: no ${group}`);
      // No priority pill in the sidebar's rows (Pamela, 2026-12-17): the priority shows only in the summary.
      assert.equal(await page.locator("[data-inbox-priority]").count(), 0);
      // Nothing around the summary repeats it (Pamela, 2026-12-17, "Tira os repetidos"): no "Precisa de você" in the
      // doc pane and no agents' questions at the sidebar's foot. No banner over the composer either (Pamela,
      // 2026-12-17: the default): with no agent, the sidebar foot's "Seu agent · Conectar" as in any room (a
      // computer), the bar's agent button (a phone).
      for (const gone of [
        "[data-wait]",
        "[data-agent-ask]",
        "[data-inbox-shortcut]",
      ])
        assert.equal(await page.locator(`${gone}:visible`).count(), 0, gone);
      await page
        .locator(
          width < 900
            ? "[data-smart-agents-button]:visible"
            : "[data-agent-footer] [data-agent-connect]:visible",
        )
        .waitFor();
      if (chat) {
        // Needs you, with "Parecem concluídas" one by one (mock chat-inbox-v3, item 2): one row concluded (its receipt
        // with Desfazer in place), the pointer on the next one (✓ and x; a phone shows them always).
        const rows = brief.locator("[data-brief-done-row]");
        await rows.first().waitFor();
        const first = (await rows.first().getAttribute("data-brief-done-row"))!;
        await brief
          .locator(`[data-brief-done-conclude="${first}"]`)
          .click({ force: true });
        await brief.locator(`[data-brief-done-receipt="${first}"]`).waitFor();
        await brief.locator("[data-brief-done]").scrollIntoViewIfNeeded();
        if (width > 900) {
          const next = brief.locator("[data-brief-done-row]").first();
          await next.hover();
          await next.locator("[data-brief-done-conclude]").hover();
          await page.waitForTimeout(900);
          await page.screenshot({
            path: join(out, `inbox-chat-needs-${scheme}-${width}.png`),
          });
          shots.push(`inbox-chat-needs-${scheme}-${width}.png`);
        } else await take(page, `inbox-chat-needs-${scheme}-${width}.png`);
        if (width > 900) {
          // "chat" pinned on top of both tabs of the sidebar (mock chat-inbox-v3, item 4).
          const aside = page.locator("[data-home-dms]:visible");
          await aside.locator("[data-chat-pinned]").waitFor();
          // "chat" is the other rows' row (ConversationRow; Gimenes, deco.chat 38fcd452 msg 3126): the same box width,
          // height and padding as a thread's row under it, and on the DMs tab the same width and padding as a DM's.
          const box = (row: Locator) =>
            row.evaluate((el) => {
              const s = getComputedStyle(el);
              const r = el.getBoundingClientRect();
              return {
                left: Math.round(r.left),
                width: Math.round(r.width),
                height: Math.round(r.height),
                padding: s.padding,
              };
            });
          const chatRow = aside.locator("[data-chat-pinned] > :is(a, button)");
          const threadRow = aside.locator("[data-thread-inbox-row]").first();
          await threadRow.waitFor();
          assert.deepEqual(
            await box(chatRow),
            await box(threadRow),
            `chat's row is a thread row's box (${scheme})`,
          );
          await aside.screenshot({
            path: join(out, `inbox-chat-sidebar-all-${scheme}-${width}.png`),
          });
          shots.push(`inbox-chat-sidebar-all-${scheme}-${width}.png`);
          await aside.locator('[data-list-pill="dms"]').click();
          await aside
            .locator('[data-home-pane="dms"] [data-chat-pinned]')
            .waitFor();
          await page.mouse.move(0, 0);
          await page.waitForTimeout(400);
          // Measured once the list came in (it slides in from the side).
          {
            const dm = await box(
              aside.locator("[data-dm] > :is(a, button)").first(),
            );
            const chatBox = await box(chatRow);
            assert.deepEqual(
              {
                left: chatBox.left,
                width: chatBox.width,
                padding: chatBox.padding,
              },
              { left: dm.left, width: dm.width, padding: dm.padding },
              `chat's row is a DM row's box (${scheme})`,
            );
          }
          await aside.screenshot({
            path: join(out, `inbox-chat-sidebar-dms-${scheme}-${width}.png`),
          });
          shots.push(`inbox-chat-sidebar-dms-${scheme}-${width}.png`);
          await aside.locator('[data-list-pill="all"]').click();
        }
        // Triage (T) on a row that looks done: E Concluir, M Manter aberta, Enter Abrir (mock chat-inbox-v3, item 3).
        await page.mouse.click(width > 900 ? 900 : 200, 160);
        await page.keyboard.press("t");
        const card = brief.locator("[data-brief-card]");
        await card.waitFor();
        for (let i = 0; i < 12; i++) {
          if (((await card.textContent()) ?? "").includes("parece concluída"))
            break;
          await page.keyboard.press(i % 2 ? "s" : "e");
          await page.waitForTimeout(150);
        }
        assert.match((await card.textContent()) ?? "", /parece concluída/);
        assert.ok(
          await card.locator('[data-brief-key="M"]').count(),
          "triage: no M",
        );
        await take(page, `inbox-chat-triage-${scheme}-${width}.png`);
        await page.keyboard.press("Escape");
        await context.close();
        continue;
      }
      await take(page, `inbox-brief-${scheme}-${width}.png`);
      if (width > 900) {
        await brief.locator("[data-brief-done-row]").first().hover();
        await take(page, `inbox-brief-proofs-${scheme}-${width}.png`);
        await brief.locator("[data-brief-remind]").first().click();
        await brief.locator("[data-brief-remind-confirm]").waitFor();
        await take(page, `inbox-brief-remind-${scheme}-${width}.png`);
        await brief.locator("[data-brief-remind-cancel]").click();
        await page.keyboard.press("t");
        await brief.locator("[data-brief-card]").waitFor();
        await take(page, `inbox-brief-triage-${scheme}-${width}.png`);
        await page.keyboard.press("e");
        await page.keyboard.press("s");
        await brief.locator("[data-brief-receipts]").waitFor();
        await take(page, `inbox-brief-triage-receipts-${scheme}-${width}.png`);
        // The queue is the 4 needs, then the 2 that look done (#1379, mock chat-inbox-v3 item 3), then the 1 stuck: E
        // and S took the first two, J walks the other five to the end.
        const progress = brief.locator("[data-brief-progress]");
        for (let at = 3; at <= 7; at++) {
          await progress
            .filter({ hasText: new RegExp(`^\\s*${at} de 7\\s*$`) })
            .waitFor();
          await page.keyboard.press("j");
        }
        const end = brief.locator("[data-brief-end]");
        await end.waitFor();
        assert.match(
          (await end.textContent())?.replace(/\s+/g, " ") ?? "",
          /Fim da triagem\s*· 1 concluída, 1 adiada, 5 para depois · próximo resumo amanhã/,
        );
        await take(page, `inbox-brief-end-${scheme}-${width}.png`);
        await page.keyboard.press("Escape");
        await page.locator("[data-document-bar]:visible").first().waitFor();
        await page
          .locator("[data-document-bar]:visible")
          .first()
          .screenshot({
            path: join(out, `inbox-brief-doc-header-${scheme}-${width}.png`),
          });
        shots.push(`inbox-brief-doc-header-${scheme}-${width}.png`);
        await page.locator("[data-agent-footer]:visible").screenshot({
          path: join(out, `inbox-brief-agent-foot-${scheme}-${width}.png`),
        });
        shots.push(`inbox-brief-agent-foot-${scheme}-${width}.png`);
      }
      // Outside the Inbox your agents' two questions are one quiet line, "2 precisam de você · Abrir Inbox", that
      // answers nothing and opens the Inbox: a room's sidebar on a computer. Not on a phone: the foot bar's Inbox tab
      // has the number and opens it (Gimenes, df22340d msg 3484).
      if (width < 900) {
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.locator("[data-phone-tabs]").waitFor();
        // :visible: the computer's sidebar (AppShell) keeps its line in the DOM, hidden under md.
        assert.equal(
          await page.locator("[data-inbox-shortcut]:visible").count(),
          0,
          "the phone home shows the Inbox shortcut",
        );
        await context.close();
        continue;
      }
      await page.goto(`${base}/b/${produto}`, {
        waitUntil: "networkidle",
      });
      const shortcut = page.locator('[data-inbox-shortcut="2"]:visible');
      await shortcut.waitFor();
      assert.match(
        (await shortcut.textContent()) ?? "",
        /2 precisam de você\s*·\s*Abrir Inbox/,
      );
      assert.equal(await page.locator("[data-agent-ask]").count(), 0);
      await take(page, `inbox-shortcut-${scheme}-${width}.png`);
      await shortcut.click();
      await page.waitForURL(new RegExp(`/b/${inbox}`));
      await context.close();
    }
}

/** "Nova thread" (--new-thread-launcher; Viktor, deco.chat b1e9be13fb69, approved mock v2): three new rooms, opened
 *  Financeiro, Marketing, then Produto (the one opened last). At 1440 px in light and dark: the Inbox's + with Nova
 *  thread first, the launcher on Produto with a prompt, its room picker, Ctrl+↓ to the next room (the header's "Agora
 *  em"), Esc and Ctrl+Alt+N back to the same draft and room, Ctrl+Enter (the thread is made, you stay, its toast),
 *  the toast's Abrir (the thread beside the Inbox's list), and a room's + (the room fixed, no picker; Enter opens the
 *  thread in the room). At 390 px in light and dark: the phone's + sheet → Nova thread as a bottom drawer, and a
 *  room's +. The run fails if Nova thread is not the +'s first row, the launcher does not start on the room opened
 *  last, Ctrl+↓ does not change the room, Esc loses the draft, Ctrl+Enter navigates, Abrir does not open the thread
 *  beside the list, a room's launcher has a picker, or the thread's first message is not the prompt. */
async function newThreadLauncherScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const rooms: Record<string, string> = {};
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  for (const title of ["Financeiro", "Marketing", "Produto"]) {
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title }),
    });
    if (!made.ok) throw new Error(`create room: ${made.status}`);
    rooms[title] = ((await made.json()) as { id: string }).id;
    await setup.goto(`${base}/b/${rooms[title]}`, {
      waitUntil: "networkidle",
    });
    await setup.waitForTimeout(1200);
  }
  await setup.close();
  // Bia in Produto: the launcher's @ list has someone to offer (the room composer's own list).
  const bia = `bia${crypto.randomUUID().slice(0, 8)}@example.test`;
  const as = (email?: string) => ({
    "content-type": "application/json",
    origin: base,
    ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
  });
  await fetch(`${base}/api/me`, {
    method: "POST",
    headers: as(bia),
    body: JSON.stringify({ name: "Bia Lima" }),
  });
  await fetch(`${base}/api/books/${rooms.Produto}/members`, {
    method: "POST",
    headers: as(),
    body: JSON.stringify({ email: bia }),
  });
  await fetch(`${base}/api/books/${rooms.Produto}/invite`, {
    method: "POST",
    headers: as(bia),
    body: JSON.stringify({ yes: true }),
  });
  // Seven more people in Produto: a long @ list, which scrolls inside itself.
  for (const name of [
    "Caio Reis",
    "Duda Alves",
    "Enzo Lima",
    "Fabi Rocha",
    "Gabi Souza",
    "Hugo Melo",
    "Iara Costa",
  ]) {
    const email = `${name.split(" ")[0]!.toLowerCase()}${crypto.randomUUID().slice(0, 6)}@example.test`;
    await fetch(`${base}/api/me`, {
      method: "POST",
      headers: as(email),
      body: JSON.stringify({ name }),
    });
    await fetch(`${base}/api/books/${rooms.Produto}/members`, {
      method: "POST",
      headers: as(),
      body: JSON.stringify({ email }),
    });
    await fetch(`${base}/api/books/${rooms.Produto}/invite`, {
      method: "POST",
      headers: as(email),
      body: JSON.stringify({ yes: true }),
    });
  }
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const launcher = (page: Page) => page.locator("[data-new-thread-launcher]");
  // The room composer's @ list, inside the launcher: it offers Bia; Esc closes the list only.
  const mention = async (page: Page, file: string) => {
    await page.keyboard.type(" @");
    const list = launcher(page).locator('[role="listbox"]');
    await list.waitFor();
    assert.match(
      (await list.textContent()) ?? "",
      /Bia Lima/,
      `the launcher's @ list does not offer the room's people (${file})`,
    );
    const [listBox, headBox] = await Promise.all([
      list.boundingBox(),
      launcher(page)
        .locator("[data-new-thread-fixed], [data-new-thread-room]")
        .first()
        .boundingBox(),
    ]);
    const fieldBox = await field(page).boundingBox();
    // Above the dialog on a computer (it sits in the middle of the screen), under the field in a phone's drawer:
    // never over the header (Viktor: the list covered "Nova thread").
    assert.ok(
      listBox &&
        fieldBox &&
        headBox &&
        (listBox.y + listBox.height <= headBox.y + 1 ||
          listBox.y >= fieldBox.y + fieldBox.height - 1),
      `the @ list covers the launcher's header (${file})`,
    );
    // Whole on screen (no panel clips it), and a long list scrolls inside itself.
    const scroll = await list.evaluate((node) => ({
      overflows: node.scrollHeight > node.clientHeight + 1,
      bottom: node.getBoundingClientRect().bottom,
      clipped: (() => {
        const box = node.getBoundingClientRect();
        for (let up = node.parentElement; up; up = up.parentElement) {
          const style = getComputedStyle(up);
          if (style.overflowY === "visible" && style.overflowX === "visible")
            continue;
          const outer = up.getBoundingClientRect();
          if (box.top < outer.top - 1 || box.bottom > outer.bottom + 1)
            return true;
        }
        return false;
      })(),
    }));
    const viewport = page.viewportSize()!;
    assert.ok(
      scroll.overflows,
      `a long @ list does not scroll inside itself (${file})`,
    );
    assert.ok(
      !scroll.clipped && scroll.bottom <= viewport.height + 1,
      `the @ list is clipped (${file})`,
    );
    await shot(page, file);
    await page.keyboard.press("Escape");
    await list.waitFor({ state: "detached" });
    assert.ok(
      await launcher(page).isVisible(),
      `Esc in the @ list closed the launcher (${file})`,
    );
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
  };
  const field = (page: Page) => launcher(page).locator("textarea");
  const roomOf = (page: Page) =>
    launcher(page)
      .locator("[data-new-thread-room]")
      .getAttribute("data-new-thread-room");
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
      locale: "pt-BR",
    });
    const page = await context.newPage();
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    await page.waitForURL(/\/b\/si[0-9a-f]{20}/);
    // The Inbox's +: Nova thread first.
    await page
      .locator("[data-home-sidebar] [data-new-message]")
      .first()
      .click();
    const panel = page.locator("[data-new-message-panel]");
    await panel.waitFor();
    assert.equal(
      await page
        .locator("[data-new-message-panel] > button")
        .first()
        .getAttribute("data-new-thread-row"),
      "",
      `Nova thread is not the +'s first row (${scheme})`,
    );
    await shot(page, `new-thread-menu-1440-${scheme}.png`);
    await page.locator("[data-new-thread-row]").click();
    await launcher(page).waitFor();
    assert.equal(
      await roomOf(page),
      rooms.Produto,
      `the launcher does not start on the room opened last (${scheme})`,
    );
    await page.waitForTimeout(300);
    assert.ok(
      await field(page).evaluate((node) => node === document.activeElement),
      `the launcher's field has no focus (${scheme})`,
    );
    const prompt = `Fechar o relatório de custos de novembro e listar o que passou do orçamento (${scheme})`;
    await page.keyboard.type(prompt);
    await launcher(page)
      .locator(`[data-new-thread-composer="${rooms.Produto}"] textarea`)
      .waitFor();
    await shot(page, `new-thread-open-1440-${scheme}.png`);
    await mention(page, `new-thread-mention-1440-${scheme}.png`);
    // The room picker, then Esc closes only the picker.
    await launcher(page).locator("[data-new-thread-room]").click();
    await page.locator("[data-new-thread-rooms]").waitFor();
    await shot(page, `new-thread-picker-1440-${scheme}.png`);
    await page.keyboard.press("Escape");
    await page
      .locator("[data-new-thread-rooms]")
      .waitFor({ state: "detached" });
    assert.ok(
      await launcher(page).isVisible(),
      `Esc in the picker closed the launcher (${scheme})`,
    );
    // Ctrl+↓ (⌘↓ on a Mac): the next room, from the field.
    await field(page).focus();
    await page.keyboard.press("ControlOrMeta+ArrowDown");
    await launcher(page).locator("[data-new-thread-switched]").waitFor();
    const next = await roomOf(page);
    assert.equal(
      next,
      rooms.Marketing,
      `Ctrl+↓ did not go to the next room (${scheme})`,
    );
    await shot(page, `new-thread-switched-1440-${scheme}.png`);
    // Esc keeps the draft and the room; Ctrl+Alt+N (⌥⌘N) opens them again.
    await page.keyboard.press("Escape");
    await launcher(page).waitFor({ state: "detached" });
    await page.keyboard.press("ControlOrMeta+Alt+KeyN");
    await launcher(page).waitFor();
    assert.equal(
      await field(page).inputValue(),
      prompt,
      `Esc lost the draft (${scheme})`,
    );
    assert.equal(await roomOf(page), next, `Esc lost the room (${scheme})`);
    // Ctrl+Enter: the thread is made, you stay, a toast offers Abrir.
    const before = page.url();
    await page.keyboard.press("ControlOrMeta+Enter");
    const made = page.locator("[data-new-thread-made]");
    await made.waitFor({ timeout: 15000 });
    await launcher(page).waitFor({ state: "detached" });
    assert.equal(page.url(), before, `Ctrl+Enter navigated (${scheme})`);
    await shot(page, `new-thread-made-1440-${scheme}.png`);
    await made.locator("[data-snackbar-action]").click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/b/${rooms.Marketing}` &&
        /^[0-9a-f]{8}$/.test(url.searchParams.get("t") ?? "") &&
        url.searchParams.has("inbox"),
    );
    await page
      .locator("[data-chat-message]:visible", { hasText: prompt })
      .first()
      .waitFor();
    await page.mouse.move(900, 400);
    await shot(page, `new-thread-opened-1440-${scheme}.png`);
    // A room's +: the room is fixed (no picker); Enter opens the thread in the room.
    await page.goto(`${base}/b/${rooms.Produto}`, { waitUntil: "networkidle" });
    await page.locator("[data-room-new-thread-open]:visible").first().click();
    await launcher(page).waitFor();
    assert.equal(
      await launcher(page).locator("[data-new-thread-room]").count(),
      0,
      `a room's launcher has a room picker (${scheme})`,
    );
    await launcher(page).locator("[data-new-thread-fixed]").waitFor();
    await field(page).waitFor();
    await page.waitForTimeout(300);
    const inRoom = `Revisar o roteiro da pesquisa e cortar as perguntas que se repetem (${scheme})`;
    await page.keyboard.type(inRoom);
    await shot(page, `new-thread-room-1440-${scheme}.png`);
    await page.keyboard.press("Enter");
    await page.waitForURL(
      (url) =>
        url.pathname === `/b/${rooms.Produto}` &&
        /^[0-9a-f]{8}$/.test(url.searchParams.get("t") ?? ""),
    );
    await page
      .locator("[data-chat-message]:visible", { hasText: inRoom })
      .first()
      .waitFor();
    await context.close();
    // A phone: the + sheet's Nova thread is a bottom drawer; a room's + too, with the room fixed.
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: scheme,
      locale: "pt-BR",
    });
    const mobile = await phone.newPage();
    await mobile.goto(`${base}/`, { waitUntil: "networkidle" });
    await mobile.locator("[data-home-new]").first().click();
    await mobile.locator("[data-new-message-sheet]").waitFor();
    await mobile.locator("[data-new-thread-row]").click();
    await mobile.locator("[data-new-thread-launcher=drawer]").waitFor();
    await mobile.waitForTimeout(500);
    await field(mobile).fill("Revisar o funil de novembro por canal");
    await shot(mobile, `new-thread-inbox-390-${scheme}.png`);
    await field(mobile).focus();
    await mention(mobile, `new-thread-mention-390-${scheme}.png`);
    await phone.close();
    const phoneRoom = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: scheme,
      locale: "pt-BR",
    });
    const roomPage = await phoneRoom.newPage();
    await roomPage.goto(`${base}/b/${rooms.Produto}?threads=1`, {
      waitUntil: "networkidle",
    });
    await roomPage
      .locator("[data-room-new-thread-open]:visible")
      .first()
      .click();
    await roomPage.locator("[data-new-thread-launcher=drawer]").waitFor();
    await roomPage.waitForTimeout(500);
    await field(roomPage).fill("Revisar o roteiro da pesquisa");
    await shot(roomPage, `new-thread-room-390-${scheme}.png`);
    await phoneRoom.close();
  }
}

/** The sidebar's top bar, version B (--top-bar-pills; Gimenes, deco.chat df22340d msgs 4726, 4745): the search
 *  always open with its "/" and the +, then one row of pills that scrolls sideways (the Inbox: Pra você, DMs, Não
 *  lidas, Esperando você, Abertas; a room: Pra você, Todas, Não lidas, Fixados). A new Ana, Bia and Caio each run: two
 *  rooms with threads where Ana wrote and the others answered (her red numbers), a done thread, and a DM from Bia. At
 *  1440 px (the Inbox with a thread open beside it; a room with a thread open, then its + with Nova thread) and 390 px
 *  (the phone's Threads; a room's threads panel), light and dark. `--before` saves the same places with main's bar
 *  (no + in the room, no pill checks). The run fails if a list does not show its rows, or (not `--before`) if a bar
 *  has no search field, a room's + does not open Nova thread with the focus in its field, or a pill does not filter.
 *  The first room has 18 older threads more, so each list scrolls: every place is saved again scrolled to its end
 *  (`-scrolled`), and (not `--before`) the run fails if the pills move or leave the screen (Gimenes, df22340d msg
 *  4928: the bar and the pills stay on top), or if a phone's pill is under 44px of hit area (msg 4924). */
async function topBarPillsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const before = flag("before");
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  const stamp = crypto.randomUUID().slice(0, 8);
  const ana = `ana${stamp}@example.test`,
    bia = `bia${stamp}@example.test`,
    caio = `caio${stamp}@example.test`;
  await post("/api/me", { name: "Ana Souza" }, ana);
  await post("/api/me", { name: "Bia Lima" }, bia);
  await post("/api/me", { name: "Caio Reis" }, caio);
  const as = [{ name: "dev_as", value: encodeURIComponent(ana), url: base }];
  const seeding = await browser.newContext();
  await seeding.addCookies(as);
  const seed = await seeding.newPage();
  const tid = () => crypto.randomUUID().slice(0, 8);
  type Seed = {
    title: string;
    mine: string;
    reply?: [string, string];
    done?: boolean;
  };
  const makeRoom = async (title: string, threads: Seed[]) => {
    const { id } = await post("/api/books", { title }, ana);
    for (const who of [bia, caio]) {
      await post(`/api/books/${id}/members`, { email: who }, ana);
      await post(`/api/books/${id}/invite`, { yes: true }, who);
    }
    const ids = threads.map(() => tid());
    await seed.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await commands(
      seed,
      id!,
      threads.flatMap((thread, i) => [
        { t: "epic", title: thread.title, id: ids[i] },
        {
          t: "msg",
          thread: ids[i],
          text: thread.mine,
          client_id: crypto.randomUUID(),
        },
        ...(thread.done ? [{ t: "epic.done", id: ids[i], done: true }] : []),
      ]),
    );
    for (const [i, thread] of threads.entries())
      if (thread.reply) {
        await post(
          `/api/books/${id}/post`,
          { text: thread.reply[1], thread: ids[i] },
          thread.reply[0],
        );
        await new Promise((ok) => setTimeout(ok, 150));
      }
    return { id: id!, ids };
  };
  // Older threads first, so the ones below stay at the top of each list and every list scrolls.
  const filler: Seed[] = Array.from({ length: 18 }, (_, i) => ({
    title: `Tarefa ${i + 1}: revisar o item`,
    mine: `Revisa o item ${i + 1}?`,
    reply: [i % 2 ? bia : caio, "Revisado."],
  }));
  const F = filler.length;
  const web = await makeRoom("Produto · Web", [
    ...filler,
    {
      title: "Release 1.10 — checklist",
      mine: "Abri a checklist da release.",
      reply: [caio, "Falta só o changelog."],
    },
    {
      title: "Cores do modo escuro",
      mine: "Subi as cores novas do escuro.",
      done: true,
    },
    {
      title: "Ordenar threads por atividade",
      mine: "Abri o PR #212.",
    },
    {
      title: "Onboarding: texto da tela 2",
      mine: "Mandei o texto novo da tela 2.",
      reply: [bia, "Ficou bom, só troquei uma palavra."],
    },
    {
      title: "Upload de PDF falha no Safari",
      mine: "Consegue reproduzir no Safari?",
      reply: [caio, "Reproduzi, é o content-type."],
    },
  ]);
  const design = await makeRoom("Design · Sistema", [
    {
      title: "Tokens do dark",
      mine: "Revisei os tokens do dark.",
      reply: [bia, "Atualizei os tokens, pode olhar?"],
    },
  ]);
  await seeding.close();
  await post(
    "/api/friends",
    { email: ana, text: "Oi Ana! Viu a proposta?" },
    bia,
  );
  const thread = web.ids[F + 4]!,
    roomThread = web.ids[F + 3]!;
  for (const scheme of ["light", "dark"] as const) {
    const shot = async (page: Page, file: string) => {
      await page.mouse.move(1, 1);
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    /** Scrolls the list under `pills` (the scroller around its last row, or the page) to its end, saves `file`, and
     *  (not `--before`) fails if the pills moved or left the screen, or a phone's pill has under 44px to tap. */
    const scrolled = async (
      page: Page,
      list: string,
      pills: string,
      file: string,
    ) => {
      const pill = page.locator(`${pills} [data-list-pill]:visible`).first();
      const at = before ? null : await pill.boundingBox();
      const moved = await page
        .locator(list)
        .last()
        .evaluate((row) => {
          let box: Element | null = row.parentElement;
          while (box && box !== document.documentElement) {
            const { overflowY } = getComputedStyle(box);
            if (
              /auto|scroll/.test(overflowY) &&
              box.scrollHeight > box.clientHeight + 1
            )
              break;
            box = box.parentElement;
          }
          const scroller =
            box && box !== document.documentElement
              ? box
              : document.scrollingElement!;
          const from = scroller.scrollTop;
          scroller.scrollTop = scroller.scrollHeight;
          return scroller.scrollTop - from;
        });
      await page.waitForTimeout(300);
      await shot(page, file);
      if (before) return;
      assert.ok(moved > 0, `${file}: the list did not scroll`);
      const now = await pill.boundingBox();
      assert.ok(
        at && now && now.y >= 0 && Math.abs(now.y - at.y) < 1,
        `${file}: the pills scrolled with the list`,
      );
      if (page.viewportSize()!.width <= 900) {
        const hit = await pill.evaluate((el) => {
          const after = getComputedStyle(el, "::after");
          return Math.max(
            el.getBoundingClientRect().height,
            parseFloat(after.height) || 0,
          );
        });
        assert.ok(
          hit >= 44,
          `${file}: a pill's hit area is ${hit}px high, under 44`,
        );
      }
    };
    // A computer: the Inbox with a thread open beside its list, then a room with a thread open.
    const desk = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    await desk.addCookies(as);
    const page = await desk.newPage();
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    const row = page
      .locator(`[data-thread-inbox-row="${web.id}/${thread}"]:visible`)
      .first();
    await row.waitFor({ timeout: 15000 });
    await row.click();
    await page.waitForURL((url) => url.searchParams.get("t") === thread);
    await page
      .locator("[data-chat-message]:visible", { hasText: "content-type" })
      .first()
      .waitFor();
    if (!before) {
      const bar = page.locator("[data-home-sidebar] [data-list-top-bar]");
      await bar.locator("[data-inbox-search-input]").waitFor();
      assert.equal(
        await page.locator("[data-home-sidebar] [data-list-pill]").count(),
        5,
        "the Inbox has not five pills",
      );
    }
    await shot(page, `top-bar-pills-inbox-1440-${scheme}.png`);
    await scrolled(
      page,
      "[data-home-sidebar] [data-thread-inbox-row]:visible",
      "[data-home-sidebar]",
      `top-bar-pills-inbox-1440-scrolled-${scheme}.png`,
    );
    if (!before) {
      // Não lidas: only the rows with something new for Ana (her three answered threads and Bia's DM).
      await page.locator("[data-home-sidebar] [data-list-pill=unread]").click();
      await page.waitForTimeout(400);
      assert.equal(
        await page
          .locator(
            `[data-thread-inbox-row="${web.id}/${web.ids[F + 2]}"]:visible`,
          )
          .count(),
        0,
        "Não lidas shows a thread with nothing new",
      );
      await shot(page, `top-bar-pills-inbox-unread-1440-${scheme}.png`);
      await page.locator("[data-home-sidebar] [data-list-pill=all]").click();
    }
    await page.goto(`${base}/b/${web.id}?t=${roomThread}`, {
      waitUntil: "networkidle",
    });
    await page
      .locator("[data-chat-message]:visible", { hasText: "troquei" })
      .first()
      .waitFor();
    await page
      .locator("[data-sidebar-inbox] [data-inbox-row]")
      .first()
      .waitFor();
    await shot(page, `top-bar-pills-room-1440-${scheme}.png`);
    await scrolled(
      page,
      "[data-sidebar-inbox] [data-inbox-row]:visible",
      "[data-sidebar-inbox]",
      `top-bar-pills-room-1440-scrolled-${scheme}.png`,
    );
    if (!before) {
      await page.locator("[data-sidebar-inbox] [data-list-new]").click();
      const form = page.locator("[data-new-thread-launcher]");
      await form.waitFor();
      await page.waitForTimeout(300);
      assert.ok(
        await form
          .locator("textarea")
          .evaluate((field) => field === document.activeElement),
        "the room's + did not focus its prompt",
      );
      await form.locator("textarea").fill("Revisar o texto da tela 3");
      await shot(page, `top-bar-pills-room-new-1440-${scheme}.png`);
      await page.keyboard.press("Escape");
      await form.waitFor({ state: "detached" });
      // The launcher gives the focus back to the bar's +, and its tooltip opens over the pills: let it go first.
      await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
      await page.locator("[role=tooltip]").waitFor({ state: "detached" });
      // Fixados: the room's pinned items, in the list's place.
      await page.locator("[data-sidebar-inbox] [data-list-pill=pins]").click();
      await page.locator("[data-sidebar-inbox] [data-inbox-pinned]").waitFor();
      await shot(page, `top-bar-pills-room-pins-1440-${scheme}.png`);
    }
    await desk.close();
    // A phone: the Threads tab (the Inbox's list), then a room's threads panel.
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
      colorScheme: scheme,
    });
    await phone.addCookies(as);
    const mobile = await phone.newPage();
    await mobile.goto(`${base}/`, { waitUntil: "networkidle" });
    await mobile.locator("[data-phone-tab=threads]").first().click();
    await mobile
      .locator(`[data-thread-inbox-row="${web.id}/${thread}"]:visible`)
      .first()
      .waitFor({ timeout: 15000 });
    await shot(mobile, `top-bar-pills-inbox-390-${scheme}.png`);
    await scrolled(
      mobile,
      "[data-thread-inbox-row]:visible",
      "[data-view=home]",
      `top-bar-pills-inbox-390-scrolled-${scheme}.png`,
    );
    await mobile.goto(`${base}/b/${web.id}?threads=1`, {
      waitUntil: "networkidle",
    });
    await mobile
      .locator("[data-room-threads-panel] [data-inbox-row]")
      .first()
      .waitFor({ timeout: 15000 });
    await shot(mobile, `top-bar-pills-room-390-${scheme}.png`);
    await scrolled(
      mobile,
      "[data-room-threads-panel] [data-inbox-row]:visible",
      "[data-room-threads-panel]",
      `top-bar-pills-room-390-scrolled-${scheme}.png`,
    );
    await phone.close();
  }
  void design;
}

// A DM's search is only the last button of the sidebar's bar, "Buscar na conversa (/)", as a room's (Gimenes,
// 2026-12-18): the DM's bar has no search field, and "/" opens the sidebar's. Local D1 only.
async function dmSearchScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const colleague = `bia@${email.split("@")[1] ?? ""}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const secret = (await Bun.file(".dev.vars").text()).match(
    /^SESSION_SECRET=["']?([^"'\n]+)/m,
  )?.[1];
  if (!secret) throw new Error("dm-search: SESSION_SECRET is not in .dev.vars");
  const dm = await dmId({ SESSION_SECRET: secret } as never, email, colleague);
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
      locale: "pt-BR",
    });
    const page = await context.newPage();
    await page.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
    if (scheme === "light") await send(page, "Oi! Mensagem de teste na DM.");
    const bar = "[data-home-sidebar]";
    const open = page.locator(`${bar} [data-inbox-search-input]`);
    await open.waitFor();
    assert(
      (await page
        .locator("[data-room-bar] [data-room-search-field]")
        .count()) === 0,
      "dm-search: the DM's bar still has a search field",
    );
    await page.mouse.move(900, 600);
    await page.waitForTimeout(400);
    await open.hover();
    await page.locator("[data-slot=tooltip-content]").waitFor();
    const tip = await page.locator("[data-slot=tooltip-content]").innerText();
    assert(
      tip.includes("Buscar na conversa (/)"),
      `dm-search: the tooltip is "${tip}"`,
    );
    await page.waitForTimeout(300);
    const file = `dm-search-1440-${scheme}.png`;
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
    await page.mouse.move(900, 600);
    await page.locator("body").click({ position: { x: 900, y: 300 } });
    await page.keyboard.press("/");
    await page.locator(`${bar} [data-inbox-search-input]`).waitFor();
    await page.keyboard.type("teste");
    await page.waitForTimeout(800);
    // One x, the close (Gimenes, 2026-12-18): no clear x in the sidebar's field.
    assert(
      (await page
        .locator(`${bar} [data-inbox-search] [aria-label='Limpar busca']`)
        .count()) === 0,
      "dm-search: the sidebar's field still has a clear x",
    );
    const typed = `dm-search-open-1440-${scheme}.png`;
    await page.screenshot({ path: join(out, typed) });
    shots.push(typed);
    await context.close();
  }
}

// The sidebar's top bar always has its search, last, with the view's tooltip (Gimenes, 2026-12-18): a room and a
// thread in it, a DM, the smart Inbox (`/`), `/?inbox` and a thread the Inbox opened (`?inbox=1`). Local D1 only.
async function sidebarSearchScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const colleague = `bia@${email.split("@")[1] ?? ""}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const secret = (await Bun.file(".dev.vars").text()).match(
    /^SESSION_SECRET=["']?([^"'\n]+)/m,
  )?.[1];
  if (!secret)
    throw new Error("sidebar-search: SESSION_SECRET is not in .dev.vars");
  const dm = await dmId({ SESSION_SECRET: secret } as never, email, colleague);
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const id = await threadRoom(
    "Sala da busca",
    [
      { id: "e0000c01", title: "Revisar o fluxo de cadastro" },
      { id: "e0000c02", title: "Atualizar a página de preços" },
    ],
    setup,
    colleague,
  );
  await setup.close();
  const room = "[data-sidebar-inbox]",
    home = "[data-home-sidebar]";
  const views = [
    ["room", `/b/${id}`, room, "Buscar na sala (/)"],
    ["room-thread", `/b/${id}?t=e0000c01`, room, "Buscar na sala (/)"],
    ["dm", `/b/${dm}`, home, "Buscar na conversa (/)"],
    ["inbox", "/", home, "Buscar no Inbox (/)"],
    ["inbox-list", "/?inbox", home, "Buscar no Inbox (/)"],
    [
      "inbox-thread",
      `/b/${id}?t=e0000c01&inbox=1`,
      home,
      "Buscar no Inbox (/)",
    ],
  ] as const;
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
      locale: "pt-BR",
    });
    const page = await context.newPage();
    // The smart Inbox's id is asked once per account (inboxId.ts): #1429 asked on each remount, ~4x the POSTs.
    let smartInboxPosts = 0;
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        new URL(request.url()).pathname === "/api/smart-inbox"
      )
        smartInboxPosts++;
    });
    for (const [where, path, bar, tooltip] of views) {
      await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
      const open = page.locator(`${bar} [data-inbox-search-input]`).first();
      await open.waitFor({ timeout: 10_000 }).catch(() => {
        throw new Error(`sidebar-search: ${where} has no search in its bar`);
      });
      // Last: no button after it in the bar.
      const last = await page
        .locator(`${bar} [data-sidebar-header]`)
        .first()
        .evaluate((header) => {
          const all = [...header.querySelectorAll("button")].filter(
            (b) =>
              b.getAttribute("role") !== "tab" &&
              !b.closest("[data-inbox-search]") &&
              b.offsetParent,
          );
          return all.at(-1)?.hasAttribute("data-inbox-search-open") ?? false;
        });
      assert(last, `sidebar-search: ${where}: search is not the last button`);
      await page.mouse.move(900, 600);
      await page.waitForTimeout(300);
      await open.hover();
      const tip = page.locator("[data-slot=tooltip-content]").first();
      await tip.waitFor();
      const text = await tip.innerText();
      assert(
        text.includes(tooltip),
        `sidebar-search: ${where}: the tooltip is "${text}", not "${tooltip}"`,
      );
      if (where === "inbox-thread") {
        await page.waitForTimeout(300);
        const file = `sidebar-search-inbox-thread-1440-${scheme}.png`;
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      }
    }
    assert(
      smartInboxPosts <= 1,
      `sidebar-search: ${smartInboxPosts} POST /api/smart-inbox across ${views.length} views, not at most 1`,
    );
    await context.close();
  }
}

// A video at 1440 of a thread the Inbox opened (`?inbox=1`) → the room's crumb → Back → Forward → Back, twice: the
// frame changes inside a view transition (roomTransition), with no cut to the room's skeleton (Gimenes, 2026-12-18).
async function inboxCrumbVideo(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('bia@${email.split("@")[1] ?? ""}', 'Bia de Teste')`}`.quiet();
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const id = await threadRoom(
    "Sala do crumb",
    [{ id: "e0000d01", title: "Revisar o fluxo de cadastro" }],
    setup,
    `bia@${email.split("@")[1] ?? ""}`,
  );
  await setup.close();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
    recordVideo: { dir: out, size: { width: 1440, height: 900 } },
  });
  const page = await context.newPage();
  await page.goto(`${base}/b/${id}?t=e0000d01&inbox=1`, {
    waitUntil: "networkidle",
  });
  await page.waitForTimeout(1500);
  for (let i = 0; i < 2; i++) {
    await page.locator("[data-room-home]:visible").first().click();
    await page.waitForTimeout(1200);
    await page.goBack();
    await page.waitForTimeout(1200);
    await page.goForward();
    await page.waitForTimeout(1200);
    await page.goBack();
    await page.waitForTimeout(1200);
  }
  const video = page.video();
  await context.close();
  const file = "inbox-crumb-1440.webm";
  await video?.saveAs(join(out, file));
  shots.push(file);
}

// A video at 1440, light and dark, of the right dock (the side panel, Doc open) close → open → close → open (Gimenes,
// 2026-12-18): ✕ in its header shuts it, the card beside the chat opens it. The
// dock fades and slides with transform and opacity only (compositor), and the chat column changes its width once per
// toggle, never on each frame. The run fails if the chat column has more than one width in a toggle, or the dock's
// transition is not on translate and opacity.
async function dockVideo(browser: import("playwright").Browser) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const colleague = `bia@${email.split("@")[1] ?? ""}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const id = await threadRoom(
    "Sala do dock",
    [
      { id: "d0000d01", title: "Revisar o fluxo de cadastro", status: "doing" },
      { id: "d0000d02", title: "Preparar a demo de sexta", theirs: true },
    ],
    setup,
    colleague,
  );
  await setup.close();
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
      recordVideo: {
        dir: join(out, "dock-video"),
        size: { width: 1440, height: 900 },
      },
    });
    const page = await context.newPage();
    await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await page
      .locator(
        "[data-side-panel-close]:visible, [data-side-panel-card]:visible",
      )
      .first()
      .waitFor();
    if (await page.locator("[data-side-panel-close]").count()) {
      await closePanel(page);
      await page.waitForTimeout(600);
    }
    await page
      .locator('[data-side-panel-card] [data-room-pane-button="doc"]')
      .click();
    await page.locator("[data-side-panel-header]").waitFor();
    await page.waitForTimeout(800);
    // Click ◫ and sample, on each frame for 700 ms, the chat column's width and the dock's opacity.
    const toggleDock = (direction: "open" | "close") =>
      page.evaluate(async (direction) => {
        // Shut with the panel's ✕, open from the card beside the chat (Gimenes, 2026-12-18).
        document
          .querySelector<HTMLElement>(
            direction === "open"
              ? '[data-side-panel-card] [data-room-pane-button="doc"]'
              : "[data-side-panel-header] [data-side-panel-close]",
          )!
          .click();
        const chat = document.querySelector<HTMLElement>("[data-room-chat]")!;
        const dock = document.querySelector<HTMLElement>(
          "[data-room-document]",
        )!;
        const widths: number[] = [],
          opacities: number[] = [];
        const end = performance.now() + 700;
        while (performance.now() < end) {
          await new Promise<void>((done) =>
            requestAnimationFrame(() => done()),
          );
          widths.push(Math.round(chat.getBoundingClientRect().width));
          opacities.push(Number(getComputedStyle(dock).opacity));
        }
        return {
          widths: [...new Set(widths)],
          faded: opacities.some((value) => value > 0.02 && value < 0.98),
          transition: getComputedStyle(dock).transitionProperty,
        };
      }, direction);
    for (const direction of ["close", "open", "close", "open"] as const) {
      const { widths, faded, transition } = await toggleDock(direction);
      console.log(
        `dock ${scheme} ${direction}: chat widths ${widths.join(" → ")}, faded ${faded}, transition ${transition}`,
      );
      if (!process.env.DOCK_BEFORE) {
        assert(
          widths.length <= 2,
          `dock ${direction}: the chat column had ${widths.length} widths (${widths.join(", ")}), not one change`,
        );
        assert(faded, `dock ${direction}: the dock did not fade`);
        assert(
          transition
            .split(",")
            .every((name) => ["translate", "opacity"].includes(name.trim())),
          `dock ${direction}: the dock transitions ${transition}, not translate and opacity`,
        );
      }
      await page.waitForTimeout(700);
    }
    const video = page.video();
    await context.close();
    const file = `dock-1440-${scheme}${process.env.DOCK_BEFORE ? "-before" : ""}.webm`;
    await video?.saveAs(join(out, file));
    await rm(join(out, "dock-video"), { recursive: true, force: true });
    videos.push(file);
  }
}

/**
 * A clicked thread stays in the room's list (--stays, Gui and Gimenes, thread 000df478): at 1440 px, light and dark,
 * a new room each (reading is not undone). Todas is by time alone; with "Não lidas" on, a click reads the thread and it
 * stays at its place, selected and not bold, until another thread opens; then ⌘⇧E marks the open one done.
 */
async function staysScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const colleague = `bia@${domain}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const titles = [
    "Revisar o fluxo de cadastro",
    "Atualizar a página de preços",
    "Preparar a demo de sexta",
    "Escrever o guia de onboarding",
  ];
  const tid = (index: number) => `e000000${index + 1}`;
  const order = (p: Page) =>
    p
      .locator("[data-inbox-wrap]:visible")
      .evaluateAll((rows) =>
        rows.map((row) => row.getAttribute("data-inbox-wrap")),
      );
  for (const scheme of ["light", "dark"] as const) {
    const setup = await browser.newContext({ locale: "pt-BR" });
    const page = await setup.newPage();
    const id = await threadRoom(
      `Sala que não some (${scheme})`,
      titles.map((title, index) => ({ id: tid(index), title })),
      page,
      colleague,
    );
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    // You write in the two oldest threads first; then the colleague in the two newest: unread for you, on top by time.
    await commands(page, id, [
      { t: "msg", thread: tid(0), text: "Eu vejo isto hoje." },
      { t: "msg", thread: tid(1), text: "Eu vejo isto amanhã." },
    ]);
    const other = await browser.newContext({ locale: "pt-BR" });
    await other.addCookies([
      { name: "dev_as", value: encodeURIComponent(colleague), url: base },
    ]);
    const bia = await other.newPage();
    await bia.goto(`${base}/`, { waitUntil: "networkidle" });
    await commands(bia, id, [
      { t: "msg", thread: tid(2), text: "Pode olhar isto?" },
      { t: "msg", thread: tid(3), text: "Atualizei os valores." },
    ]);
    await other.close();
    await setup.close();
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const desk = await context.newPage();
    await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await desk.locator("[data-list-pill=all]:visible").click();
    await desk.locator("[data-inbox-wrap]:visible").first().waitFor();
    const toggle = desk.locator("[data-list-pill=unread]:visible");
    await toggle.waitFor();
    const shot = async (file: string) => {
      await desk.mouse.move(1000, 450);
      await desk.waitForTimeout(500);
      await desk.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    const all = await order(desk);
    assert.deepEqual(
      all,
      [tid(3), tid(2), tid(1), tid(0)],
      "Todas not by time",
    );
    await shot(`stays-todas-${scheme}-1440.png`);
    await toggle.click();
    await desk.waitForTimeout(400);
    assert.deepEqual(await order(desk), [tid(3), tid(2)]);
    await shot(`stays-unread-${scheme}-1440.png`);
    const selected = (index: number) =>
      desk.locator(`[data-inbox-wrap="${tid(index)}"] [aria-current="page"]`);
    // The second unread thread: read at once, it stays in "Não lidas" at its place, selected.
    await desk
      .locator(`[data-inbox-wrap="${tid(2)}"] button`)
      .first()
      .click();
    await selected(2).first().waitFor();
    await desk.waitForTimeout(1500);
    assert.deepEqual(
      await order(desk),
      [tid(3), tid(2)],
      "the clicked thread left the list",
    );
    await shot(`stays-clicked-${scheme}-1440.png`);
    // ⌘⇧E marks it done (with decocms/chat#1457 the next thread opens). Out of the composer, which takes ⌘⇧E for a
    // code block.
    await desk.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    await desk.keyboard.press("Meta+Shift+E");
    await desk.waitForTimeout(1500);
    await shot(`stays-done-${scheme}-1440.png`);
    // Another thread opens: the read one goes.
    await desk
      .locator(`[data-inbox-wrap="${tid(3)}"] button`)
      .first()
      .click();
    await selected(3).first().waitFor();
    await desk.waitForTimeout(1500);
    assert.deepEqual(
      await order(desk),
      [tid(3)],
      "the read thread stayed after another opened",
    );
    if ((await toggle.getAttribute("aria-pressed")) === "true")
      await toggle.click();
    await context.close();
  }
}
/**
 * The digits of the room's inbox (--digits): at 1440 px, under each chip, the first 8 rows as drawn carry the keys of
 * 1 to 8 as a hint that shows only while the pointer is on the row, and the modifier with 2 opens the second row, also
 * from the composer.
 */
async function digitScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const colleague = `bia@${domain}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const desk = await context.newPage();
  const titles = [
    "Revisar o fluxo de cadastro",
    "Atualizar a página de preços",
    "Preparar a demo de sexta",
    "Escrever o guia de onboarding",
    "Configurar o domínio de teste",
    "Trocar o ícone do app",
    "Medir o tempo de carga",
    "Corrigir o link do rodapé",
    "Planejar a pesquisa com clientes",
    "Organizar a pasta de arquivos",
    "Fechar o relatório do mês",
    "Testar o convite por e-mail",
  ];
  const id = await threadRoom(
    "Sala com atalhos",
    titles.map((title, index) => ({
      id: `d00000${String(index + 1).padStart(2, "0")}`,
      title,
      // Three of a colleague and two done: each chip draws another list.
      theirs: index % 4 === 1,
      done: index % 6 === 3,
    })),
    desk,
    colleague,
  );
  // The test email writes in every second thread: those are "Pra você".
  await commands(
    desk,
    id,
    titles.flatMap((_, index) =>
      index % 2
        ? []
        : [
            {
              t: "msg",
              thread: `d00000${String(index + 1).padStart(2, "0")}`,
              text: "Eu vejo isto hoje.",
            },
          ],
    ),
  );
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  /** The rows a person sees, in the page's order, each with its hint: the text, if it shows now, and the row's box. */
  const drawn = (page: Page) =>
    page
      .locator("[data-room-sidebar] [data-inbox-wrap]:visible")
      .evaluateAll((rows) =>
        rows.map((row) => {
          const hint = row.querySelector("[data-inbox-digit]");
          const box = row.getBoundingClientRect();
          return {
            id: row.getAttribute("data-inbox-wrap")!,
            digit: hint?.textContent ?? null,
            shown: hint ? getComputedStyle(hint).opacity !== "0" : false,
            box: [box.x, box.y, box.width, box.height].join(),
          };
        }),
      );
  // The hint's keys as this computer writes them: "⌘3" on a Mac, "Ctrl+3" elsewhere.
  const mod = (await desk.evaluate(() =>
    /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent),
  ))
    ? "⌘"
    : "Ctrl+";
  const opened = (page: Page, thread: string) =>
    page.waitForFunction(
      (t) => new URL(location.href).searchParams.get("t") === t,
      thread,
      { timeout: 5000 },
    );
  await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  const lists: string[] = [];
  for (const chip of ["you", "all", "done"]) {
    await desk.locator(`[data-list-pill=${chip}]`).click();
    await desk.waitForTimeout(400);
    const rows = await drawn(desk);
    if (rows.length < 2) throw new Error(`digits: ${chip} has no two rows`);
    rows.forEach((row, index) => {
      const want = index < 8 ? `${mod}${index + 1}` : null;
      if (row.digit !== want)
        throw new Error(
          `digits: ${chip}, row ${index + 1} has ${row.digit}, not ${want}`,
        );
    });
    lists.push(rows.map((row) => row.id).join());
    // At rest no row shows its hint.
    await desk.mouse.move(700, 450);
    if ((await drawn(desk)).some((row) => row.shown))
      throw new Error(`digits: ${chip} shows a hint with no pointer on a row`);
    await shot(desk, `digits-${chip}-1440.png`);
    if (chip === "all") {
      // The pointer on the third row: only that row shows its hint, and no row moves.
      await desk
        .locator(`[data-room-sidebar-panel] [data-inbox-row="${rows[2]!.id}"]`)
        .hover();
      const hovered = await drawn(desk);
      if (hovered.filter((row) => row.shown).length !== 1 || !hovered[2]!.shown)
        throw new Error("digits: the pointer on a row does not show its hint");
      if (hovered.some((row, index) => row.box !== rows[index]!.box))
        throw new Error("digits: a row moved when the hint showed");
      await desk.screenshot({
        path: join(out, "digits-hover-1440.png"),
        clip: { x: 0, y: 0, width: 520, height: 520 },
      });
      shots.push("digits-hover-1440.png");
      await desk.mouse.move(700, 450);
    }
    await desk.keyboard.press("ControlOrMeta+Digit2");
    await opened(desk, rows[1]!.id);
    if (chip === "all") await shot(desk, "digits-all-second-1440.png");
  }
  if (new Set(lists).size !== 3)
    throw new Error("digits: two chips drew the same list");
  // From the composer, with text in it: the digit opens the row and types nothing.
  await desk.locator("[data-list-pill=all]").click();
  await desk.waitForTimeout(400);
  const all = await drawn(desk);
  const field = desk.locator("[data-composer] textarea:visible").first();
  await field.click();
  await desk.keyboard.type("rascunho");
  await desk.keyboard.press("ControlOrMeta+Digit5");
  await opened(desk, all[4]!.id);
  // The row's tooltip names the keys.
  await desk
    .locator(`[data-room-sidebar-panel] [data-inbox-row="${all[0]!.id}"]`)
    .hover();
  await desk.getByText(/Atalho: /).waitFor();
  await shot(desk, "digits-tip-1440.png");
  // A search draws another list: no digits, and the keys do nothing.
  await desk.mouse.move(700, 450);
  await desk.locator("[data-inbox-search-input]").click();
  await desk.locator("[data-inbox-search-input]").fill("teste");
  await desk.locator("[data-inbox-hit-thread]").first().waitFor();
  const before = desk.url();
  await desk.keyboard.press("ControlOrMeta+Digit1");
  await desk.waitForTimeout(300);
  if (
    desk.url() !== before ||
    (await desk.locator("[data-inbox-digit]").count())
  )
    throw new Error("digits: the search results took a digit");
  await shot(desk, "digits-search-1440.png");
  await context.close();

  // Phones have no threads drawer (Gimenes, df22340d msg 3135), so no rows to check at 390 px.
}

/**
 * The unsent drafts in the room's inbox (--drafts): at 1440 px in Portuguese, a thread with text in its composer shows
 * the pencil and "Rascunho: …" on its row after you open another thread, the room's name shows the pencil for the
 * main thread, and the open thread's row shows nothing. The marks stay after a reload (light and dark), and leave when
 * the draft is sent or erased.
 */
async function draftScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const colleague = `bia@${domain}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const desk = await context.newPage();
  const titles = [
    "Revisar o fluxo de cadastro",
    "Atualizar a página de preços",
    "Preparar a demo de sexta",
    "Escrever o guia de onboarding",
  ];
  const ids = titles.map((_, index) => `d10000${index + 1}0`);
  const id = await threadRoom(
    "Sala com rascunhos",
    titles.map((title, index) => ({ id: ids[index]!, title })),
    desk,
    colleague,
  );
  await commands(
    desk,
    id,
    ids.map((thread) => ({ t: "msg", thread, text: "Eu vejo isto hoje." })),
  );
  const shot = async (page: Page, file: string) => {
    await page.mouse.move(700, 450);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const opened = (page: Page, thread: string | null) =>
    page.waitForFunction(
      (t) => new URL(location.href).searchParams.get("t") === t,
      thread,
      { timeout: 5000 },
    );
  const row = (page: Page, thread: string) =>
    page.locator(`[data-inbox-row="${thread}"]:visible`);
  const draft = (page: Page, thread: string) =>
    row(page, thread).locator("[data-inbox-draft]");
  const type = async (page: Page, text: string) => {
    const field = page.locator("[data-composer] textarea:visible").first();
    await field.click();
    await page.keyboard.type(text);
  };
  /** Each thread's row must show its draft line, or none. */
  const expectDrafts = async (
    page: Page,
    step: string,
    want: Record<string, string | null>,
  ) => {
    for (const [thread, text] of Object.entries(want)) {
      if (text === null) {
        await draft(page, thread).waitFor({ state: "detached" });
        continue;
      }
      await draft(page, thread).waitFor();
      const shown = (await draft(page, thread).innerText())
        .replace(/\s+/g, " ")
        .trim();
      if (shown !== text)
        throw new Error(`drafts: ${step}, the row shows "${shown}"`);
    }
  };
  const [a, b, c, d] = ids as [string, string, string, string];
  await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  await desk.locator("[data-list-pill=all]").click();
  // A draft in the first thread, then another thread: the first row shows it, the open row does not.
  await row(desk, a).click();
  await opened(desk, a);
  await type(desk, "Falta conferir o texto do botão antes de publicar");
  await expectDrafts(desk, "the open thread", { [a]: null });
  await row(desk, b).click();
  await opened(desk, b);
  await type(desk, "Os preços novos entram na segunda");
  await expectDrafts(desk, "after leaving the thread", {
    [a]: "Rascunho: Falta conferir o texto do botão antes de publicar",
    [b]: null,
  });
  // The main thread: the room's name shows the pencil.
  await desk.locator("[data-room-home]").click();
  await opened(desk, null);
  await type(desk, "Lembrar de avisar a sala");
  if (await desk.locator("[data-main-draft]").count())
    throw new Error("drafts: the open main thread shows the pencil");
  await row(desk, c).click();
  await opened(desk, c);
  await desk.locator("[data-room-home] [data-main-draft]").waitFor();
  await expectDrafts(desk, "two drafts", {
    [a]: "Rascunho: Falta conferir o texto do botão antes de publicar",
    [b]: "Rascunho: Os preços novos entram na segunda",
    [c]: null,
    [d]: null,
  });
  await shot(desk, "drafts-1440.png");
  // After a reload the marks are there, before any of these composers opens.
  await desk.reload({ waitUntil: "networkidle" });
  await desk.locator("[data-list-pill=all]").click();
  await desk.locator("[data-room-home] [data-main-draft]").waitFor();
  await expectDrafts(desk, "after a reload", {
    [a]: "Rascunho: Falta conferir o texto do botão antes de publicar",
    [b]: "Rascunho: Os preços novos entram na segunda",
    [c]: null,
  });
  await shot(desk, "drafts-reload-1440.png");
  await desk.emulateMedia({ colorScheme: "dark" });
  await shot(desk, "drafts-dark-1440.png");
  await desk.emulateMedia({ colorScheme: "light" });
  // Sent: the mark leaves. Erased: the mark leaves.
  await row(desk, a).click();
  await opened(desk, a);
  await desk.locator("[data-composer] textarea:visible").first().click();
  await desk.keyboard.press("Enter");
  await desk
    .locator("[data-chat-message]", { hasText: "Falta conferir o texto" })
    .first()
    .waitFor();
  await row(desk, b).click();
  await opened(desk, b);
  await desk.locator("[data-composer] textarea:visible").first().fill("");
  await row(desk, d).click();
  await opened(desk, d);
  await expectDrafts(desk, "after a send and an erase", {
    [a]: null,
    [b]: null,
  });
  await desk.locator("[data-room-home] [data-main-draft]").waitFor();
  await shot(desk, "drafts-sent-1440.png");
  await context.close();

  // Phones have no threads drawer (Gimenes, df22340d msg 3135): no row to show a draft at 390 px.
}

/**
 * The side panel (--side-panel, Valls, side panel preview) at 1440 x 900 px in light and dark, at 1100 px and on a 390
 * px phone (Valls, mocks 1, 3 and 4). No pane open: the card "Abrir nesta sala" with every pane, and the bar has only
 * the search, the invite, the call and the panel button. A pane from the card: its chip and Equipe's in the top bar,
 * "+" with the other panes, and no tab row in the panel. The run fails if the card misses a pane, the bar has a chip
 * with no pane open, Equipe is not the second chip, a chip's × does not close it, or the card does not come back after
 * the last ×. It also saves the top bar's "Call" menu, and the launcher that ◫ opens with no item picked (it fails on a missing tile).
 */
async function sidePanelScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const colleague = `bia@${domain}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const setup = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const id = await threadRoom(
    "Sala do painel",
    [
      { id: "c0000001", title: "Revisar o fluxo de cadastro", status: "doing" },
      { id: "c0000002", title: "Preparar a demo de sexta", theirs: true },
      { id: "c0000003", title: "Testar o modo escuro" },
    ],
    await setup.newPage(),
    colleague,
  );
  await setup.close();
  const panes = ["doc", "files", "apps", "reminders", "people"];
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const desk = await context.newPage();
    const shot = async (file: string) => {
      await desk.waitForTimeout(400);
      await desk.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    const slidePanel = async (direction: "open" | "close") => {
      const frames = await desk.evaluate(async (direction) => {
        const column = document.querySelector<HTMLElement>(
          "[data-room-document]",
        )!;
        const composer = document.querySelector<HTMLElement>(
          "[data-room-composer]",
        )!;
        const button = document.querySelector<HTMLElement>(
          direction === "open"
            ? "[data-no-panel-button]"
            : "[data-side-panel-header] [data-side-panel-close]",
        );
        const sample = () => ({
          column: column.getBoundingClientRect().width,
          composer: composer.getBoundingClientRect().width,
          opacity: Number(getComputedStyle(column).opacity),
        });
        const frames = [sample()];
        // Where the card shows, the bar has no ◫: ⌥⌘B opens the panel with no pick.
        if (button?.getClientRects().length) button.click();
        else {
          const mac = /Mac/.test(navigator.platform);
          window.dispatchEvent(
            new KeyboardEvent("keydown", {
              code: "KeyB",
              altKey: true,
              metaKey: mac,
              ctrlKey: !mac,
            }),
          );
        }
        const deadline = performance.now() + 1_500;
        while (performance.now() < deadline) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve()),
          );
          frames.push(sample());
          const last = frames.at(-1)!,
            open = last.column > 0;
          if (
            !column.dataset.columnSliding &&
            open === (direction === "open") &&
            (!open || last.opacity >= 0.98)
          )
            break;
        }
        return frames;
      }, direction);
      // The column fades and slides (translate and opacity); its width changes at once (Gimenes, 2026-12-18).
      if (!frames.some(({ opacity }) => opacity > 0.02 && opacity < 0.98))
        throw new Error(`the launcher column did not fade ${direction}`);
      const sign = direction === "open" ? 1 : -1;
      if (
        frames
          .slice(1)
          .some(
            ({ composer }, index) =>
              sign * (composer - frames[index]!.composer) > 1,
          )
      )
        throw new Error(
          `the composer changed direction as the panel slid ${direction}`,
        );
    };
    await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await desk
      .locator(
        "[data-side-panel-close]:visible, [data-side-panel-card]:visible",
      )
      .first()
      .waitFor();
    await closePanel(desk);
    const card = desk.locator("[data-side-panel-card]");
    await card.waitFor();
    // The card opens the panel: the bar has no ◫ beside it (Gimenes, 2026-12-18).
    if (
      await desk.locator("[data-room-bar] [data-room-panel-toggle]").isVisible()
    )
      throw new Error("the top bar has ◫ beside the card");
    const listed = await card
      .locator("[data-room-pane-button]")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-room-pane-button")),
      );
    if (listed.join() !== panes.join())
      throw new Error(`the card lists ${listed.join()}`);
    if (await desk.locator("[data-room-bar] [data-room-pane-button]").count())
      throw new Error("the top bar still has pane buttons");
    await shot(`side-panel-card-${scheme}-1440.png`);
    // One labelled "Call" button; with a call without recording it opens a menu with the two calls (Valls).
    const callButton = desk.locator("[data-room-bar] [data-room-call-button]");
    if (await callButton.count()) {
      await callButton.click();
      if (await desk.locator("[data-room-call-menu]").count()) {
        await shot(`side-panel-call-menu-${scheme}-1440.png`);
        await desk.keyboard.press("Escape");
      }
    }
    await card.locator('[data-room-pane-button="doc"]').click();
    const tabs = desk.locator("[data-side-panel-tabs]");
    await tabs
      .locator('[data-room-pane-button="doc"][aria-pressed="true"]')
      .waitFor();
    await tabs.locator('[data-room-pane-button="people"]').waitFor();
    await shot(`side-panel-doc-${scheme}-1440.png`);
    const chipPanes = await tabs
      .locator("[data-room-pane-button]")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-room-pane-button")),
      );
    if (chipPanes.join() !== "doc,people")
      throw new Error(`the chips are ${chipPanes.join()}`);
    if (await desk.locator("[data-room-bar] [data-side-panel-tabs]").count())
      throw new Error("the room's top bar has the panel's chips");
    await desk
      .locator("[data-side-panel-header] [data-side-panel-add]")
      .click();
    await desk.locator("[data-side-panel-add-menu]").waitFor();
    await shot(`side-panel-add-${scheme}-1440.png`);
    await desk.locator('[data-side-panel-add-item="files"]').click();
    await tabs
      .locator('[data-room-pane-button="files"][aria-pressed="true"]')
      .waitFor();
    await tabs.locator('[data-room-pane-button="people"]').click();
    await desk.locator("[data-pane-people]").waitFor();
    await shot(`side-panel-people-${scheme}-1440.png`);
    // Equipe in a wide column (Valls asked how a member list looks wide): drag the column's border to 760 px.
    if (scheme === "light") {
      await desk.locator("[data-room-width]").evaluate((node) => {
        const input = node as HTMLInputElement;
        input.value = "760";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await shot("side-panel-people-wide-light-1440.png");
    }
    // The last × closes the panel and brings the card back, as on the desktop (chat-desktop#268). The last one from
    // the keyboard: the focus goes to the card's first row, which opens the panel again.
    for (const pane of ["doc", "files", "people"]) {
      const close = desk.locator(`[data-side-panel-tab-close="${pane}"]`);
      if (pane === "people") {
        await close.focus();
        await desk.keyboard.press("Enter");
        continue;
      }
      await desk.locator(`[data-side-panel-chip="${pane}"]`).hover();
      await close.click();
      await desk
        .locator(`[data-side-panel-chip="${pane}"]`)
        .waitFor({ state: "detached" });
    }
    await card.waitFor();
    await desk
      .locator("[data-side-panel-header]")
      .waitFor({ state: "detached" });
    const launcher = desk.locator("[data-side-panel-launcher]");
    if (await launcher.count())
      throw new Error("the last tab's × left the launcher");
    await desk
      .waitForFunction(
        () =>
          document.activeElement ===
          document.querySelector(
            "[data-side-panel-card] [data-room-pane-button]",
          ),
        undefined,
        { timeout: 2_000 },
      )
      .catch(() => null);
    if (
      !(await card
        .locator("[data-room-pane-button]")
        .first()
        .evaluate((node) => node === document.activeElement))
    )
      throw new Error(
        "the last tab's × from the keyboard did not focus the card",
      );
    // ⌥⌘B with no tab open: the launcher again.
    await slidePanel("open");
    await launcher.waitFor();
    const composerConfined = await desk
      .locator("[data-room-composer]")
      .evaluate((composer) => {
        const column = document.querySelector<HTMLElement>(
          "[data-room-document]",
        )!;
        return (
          composer.getBoundingClientRect().right <=
          column.getBoundingClientRect().left + 1
        );
      });
    if (!composerConfined) throw new Error("the composer overlaps the column");
    const tiles = await launcher
      .locator("[data-side-panel-launcher-item]")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-side-panel-launcher-item")),
      );
    if (tiles.join() !== panes.join())
      throw new Error(`the launcher lists ${tiles.join()}`);
    await shot(`side-panel-launcher-${scheme}-1440.png`);
    await launcher.locator('[data-side-panel-launcher-item="files"]').click();
    await desk
      .locator(
        '[data-side-panel-tabs] [data-room-pane-button="files"][aria-pressed="true"]',
      )
      .waitFor();
    // ✕ with the mouse: the panel shuts, and no tooltip stays open (Gimenes, 2026-12-18).
    await desk
      .locator("[data-side-panel-header] [data-side-panel-close]")
      .click();
    await card.waitFor();
    await desk.waitForTimeout(400);
    if (await desk.locator('[data-slot="tooltip-content"]').count())
      throw new Error("a tooltip stays open after ✕");
    // With tabs open, ⌥⌘B opens the panel on an active tab, never on the launcher (Valls, msg 217).
    await openPanel(desk);
    await desk
      .locator(
        '[data-side-panel-tabs] [data-room-pane-button="files"][aria-pressed="true"]',
      )
      .waitFor();
    if (await launcher.count())
      throw new Error("the launcher shows with tabs open");
    await desk.locator('[data-side-panel-chip="files"]').hover();
    await desk.locator('[data-side-panel-tab-close="files"]').click();
    await desk.locator('[data-side-panel-chip="people"]').hover();
    await desk.locator('[data-side-panel-tab-close="people"]').click();
    await card.waitFor();
    if (await launcher.count())
      throw new Error("the last tab's × left the launcher");
    await context.close();
  }
  // Round 4 (Valls): the Doc expanded, a file beside the chat (then expanded), and Equipe in a wide column with the
  // preview's options (none, A: the column narrows, B: a grid of cards). Light only.
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
    });
    const desk = await context.newPage();
    const shot = async (file: string) => {
      await desk.mouse.move(0, 0);
      await desk.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await desk.waitForTimeout(500);
      await desk.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    const header = desk.locator("[data-side-panel-header]");
    const show = async (pane: string) => {
      await desk
        .locator(
          "[data-side-panel-close]:visible, [data-side-panel-card]:visible",
        )
        .first()
        .waitFor();
      if (!(await desk.locator("[data-side-panel-close]").count())) {
        await desk
          .locator(`[data-side-panel-card] [data-room-pane-button="${pane}"]`)
          .click();
      } else if (
        await header.locator(`[data-room-pane-button="${pane}"]`).count()
      ) {
        await header.locator(`[data-room-pane-button="${pane}"]`).click();
      } else {
        await header.locator("[data-side-panel-add]").click();
        await desk.locator(`[data-side-panel-add-item="${pane}"]`).click();
      }
      await header
        .locator(`[data-room-pane-button="${pane}"][aria-pressed="true"]`)
        .waitFor();
    };
    const width = (value: number) =>
      desk.locator("[data-room-width]").evaluate((node, value) => {
        const input = node as HTMLInputElement;
        input.value = String(value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }, value);
    await desk.goto(`${base}/b/${id}?team=off`, { waitUntil: "networkidle" });
    await show("doc");
    await width(480);
    await header.locator("[data-document-expand]").click();
    await shot("side-panel-r4-doc-expanded-light-1440.png");
    await header.locator("[data-document-expand]").click();
    await desk.locator('[data-composer] input[type="file"]').setInputFiles({
      name: "roteiro-da-demo.md",
      mimeType: "text/markdown",
      buffer: Buffer.from(
        "# Roteiro da demo\n\n1. Abrir a sala\n2. Mostrar o painel ao lado\n3. Expandir o doc\n\n> Dados de teste.\n",
      ),
    });
    await desk.waitForTimeout(1500);
    await send(desk, "O roteiro da demo de sexta.");
    await desk.locator("[data-file-open-beside]").last().click();
    await header
      .locator('[data-room-pane-button="view"][aria-pressed="true"]')
      .waitFor();
    if (
      await desk
        .locator("[data-room-document] [data-file-expand]:visible")
        .count()
    )
      throw new Error("the file keeps its own expand beside the column's");
    await shot("side-panel-r4-file-light-1440.png");
    await header.locator("[data-document-expand]").click();
    await shot("side-panel-r4-file-expanded-light-1440.png");
    await header.locator("[data-document-expand]").click();
    await show("people");
    await width(760);
    await shot("side-panel-r4-people-wide-light-1440.png");
    await desk.goto(`${base}/b/${id}?team=b`, { waitUntil: "networkidle" });
    await show("people");
    await shot("side-panel-r4-people-b-light-1440.png");
    // One width for every pane (Gimenes msg 3035): Equipe opens, shows its people, and has the Doc's width.
    await desk.goto(`${base}/b/${id}?team=off`, { waitUntil: "networkidle" });
    const columnWidth = () =>
      desk
        .locator("[data-room-document]")
        .evaluate((node) => Math.round(node.getBoundingClientRect().width));
    await show("doc");
    await desk.waitForTimeout(400);
    const docWidth = await columnWidth();
    await show("people");
    await desk.locator("[data-pane-people]").waitFor();
    if (!(await desk.locator("[data-pane-people] [data-person]").count()))
      throw new Error("Equipe opened with no people");
    await desk.waitForTimeout(400);
    const peopleWidth = await columnWidth();
    if (Math.abs(peopleWidth - docWidth) > 1)
      throw new Error(
        `the dock is ${docWidth} px for the Doc and ${peopleWidth} px for Equipe`,
      );
    await shot("side-panel-r4-people-same-width-light-1440.png");
    await context.close();
  }
  // A narrow window: no card, so the bar has ◫ ("Painel"), no menu (Gimenes msg 3032). A click opens the panel on its
  // list (the launcher, the card's items), and a pick shows that pane inside the panel. Light and dark. The run fails if
  // ◫ is missing or the bar has a menu, if the list does not open or lacks an item, if Enter on ◫ does not put the
  // focus on the first item, if Esc does not close it and give the focus back to ◫, or if a pick does not open the Doc.
  let small!: Page;
  let narrow!: import("playwright").BrowserContext;
  for (const scheme of ["light", "dark"] as const) {
    narrow = await browser.newContext({
      viewport: { width: 1100, height: 800 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    small = await narrow.newPage();
    await small.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await small
      .locator(
        "[data-side-panel-close], [data-room-bar] [data-room-panel-toggle]",
      )
      .first()
      .waitFor();
    await closePanel(small);
    const dock = small.locator("[data-room-bar] [data-room-panel-toggle]");
    await dock.waitFor();
    if ((await dock.getAttribute("aria-label")) !== "Painel")
      throw new Error("the narrow ◫ is not labelled Painel");
    if (
      (await dock.getAttribute("aria-haspopup")) ||
      (await small.locator('[data-room-bar] [role="menu"]').count())
    )
      throw new Error("the narrow top bar has a menu");
    await small.waitForTimeout(400);
    await small.screenshot({
      path: join(out, `side-panel-narrow-${scheme}-1100.png`),
    });
    shots.push(`side-panel-narrow-${scheme}-1100.png`);
    const list = small.locator("[data-side-panel-launcher]");
    await dock.click();
    await list.waitFor();
    const items = await list
      .locator("[data-side-panel-launcher-item]")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-side-panel-launcher-item")),
      );
    if (items.join() !== panes.join())
      throw new Error(`the narrow panel's list has ${items.join()}`);
    await small.mouse.move(200, 700);
    await small.waitForTimeout(400);
    await small.screenshot({
      path: join(out, `side-panel-narrow-list-${scheme}-1100.png`),
    });
    shots.push(`side-panel-narrow-list-${scheme}-1100.png`);
    await small.keyboard.press("Escape");
    await list.waitFor({ state: "detached" });
    await dock.waitFor();
    // The keyboard: Enter on ◫ opens the list with the focus on its first item; Esc closes it and focuses ◫.
    await dock.focus();
    await small.keyboard.press("Enter");
    await list.waitFor();
    await small.waitForFunction(
      () =>
        document.activeElement?.getAttribute(
          "data-side-panel-launcher-item",
        ) === "doc",
    );
    await small.keyboard.press("Escape");
    await list.waitFor({ state: "detached" });
    await small.waitForFunction(() =>
      document.activeElement?.matches(
        "[data-room-bar] [data-room-panel-toggle]",
      ),
    );
    // A pick shows that pane inside the panel; ✕ shuts it and ◫ comes back, on the list again.
    await dock.click();
    await list.locator('[data-side-panel-launcher-item="doc"]').click();
    await small
      .locator(
        '[data-side-panel-tabs] [data-room-pane-button="doc"][aria-pressed="true"]',
      )
      .waitFor();
    if (await dock.isVisible())
      throw new Error("◫ shows in the bar with the panel open");
    await small.waitForTimeout(400);
    await small.screenshot({
      path: join(out, `side-panel-narrow-doc-${scheme}-1100.png`),
    });
    shots.push(`side-panel-narrow-doc-${scheme}-1100.png`);
    // Equipe from its chip: it opens, shows its people, and keeps the Doc's width (Gimenes msg 3035).
    const narrowDoc = await small
      .locator("[data-room-document]")
      .evaluate((node) => Math.round(node.getBoundingClientRect().width));
    await small
      .locator('[data-side-panel-tabs] [data-room-pane-button="people"]')
      .click();
    await small.locator("[data-pane-people] [data-person]").first().waitFor();
    await small.waitForTimeout(400);
    const narrowPeople = await small
      .locator("[data-room-document]")
      .evaluate((node) => Math.round(node.getBoundingClientRect().width));
    if (Math.abs(narrowPeople - narrowDoc) > 1)
      throw new Error(
        `narrow: the dock is ${narrowDoc} px for the Doc and ${narrowPeople} px for Equipe`,
      );
    // The last tab's × from the keyboard closes the panel (no list left), and the focus goes to ◫ (no card here).
    const smallClose = small.locator("[data-side-panel-tab-close]");
    for (let left = await smallClose.count(); left > 0; left--) {
      if (left === 1) {
        await smallClose.first().focus();
        await small.keyboard.press("Enter");
        break;
      }
      await small.locator("[data-side-panel-chip]").first().hover();
      await smallClose.first().click();
      await small.waitForFunction(
        (n) =>
          document.querySelectorAll("[data-side-panel-tab-close]").length === n,
        left - 1,
      );
    }
    await small.locator("[data-room-document]").waitFor({ state: "hidden" });
    await dock.waitFor();
    if (await small.locator("[data-side-panel-launcher]").count())
      throw new Error("the last tab's × left the list at 1100 px");
    await small.waitForFunction(() =>
      document.activeElement?.matches(
        "[data-room-bar] [data-room-panel-toggle]",
      ),
    );
    await dock.click();
    await list.waitFor();
    await closePanel(small);
    await small.locator("[data-room-document]").waitFor({ state: "hidden" });
    if (scheme === "light") await narrow.close();
  }
  // Open Doc on a phone, then return to desktop with the same room still mounted.
  await small.setViewportSize({ width: 390, height: 800 });
  await small.locator('[data-room-bar] [data-room-pane-button="doc"]').click();
  await small.locator('[data-room-layout][data-sheet="doc"]').waitFor();
  await small.setViewportSize({ width: 1100, height: 800 });
  await small.waitForFunction(() => {
    const column = document.querySelector<HTMLElement>("[data-room-document]");
    const content = document.querySelector<HTMLElement>(
      "[data-room-document-content]",
    );
    return (
      column &&
      content &&
      column.querySelector("[data-side-panel-header]") &&
      column.getBoundingClientRect().width > 250 &&
      getComputedStyle(content).opacity === "1"
    );
  });
  await narrow.close();
  // The phone does not change: Doc and Equipe in the bar, the rest in ⋮.
  const phoneContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "pt-BR",
    isMobile: true,
    hasTouch: true,
  });
  const phone = await phoneContext.newPage();
  await phone.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  await phone.locator('[data-room-pane-button="people"]:visible').waitFor();
  if (await phone.locator("[data-side-panel-card]:visible").count())
    throw new Error("the phone shows the side panel's card");
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: join(out, "side-panel-phone-390.png") });
  shots.push("side-panel-phone-390.png");
  await phoneContext.close();
}

/**
 * The top bar (--topbar, Gimenes #6099, #6122, Gui #6295) at 1440 x 700 px and on a 390 px phone: the room's name
 * stays on top while the sidebar scrolls, the panes are on the card beside the chat (no pane buttons in the bar), the
 * bar's panel button closes the panel, and in a thread ← goes back to the main thread.
 * The run fails if the name scrolls away, a pane does not open or close, or ← does not open the main thread.
 */
// The thread's status is the first of the top bar's buttons on the right (Gimenes msg 3102): left of every other
// visible button there, and right of the title.
// The top bar's buttons on the right, by their names (Gimenes msg 3140: the Inbox's thread has the same as the room's).
async function barButtons(page: Page) {
  return page
    .locator("[data-room-bar]:visible")
    .first()
    .evaluate((root) => {
      const title = root.querySelector("[data-header-title]");
      return (
        [...root.querySelectorAll("button, a")]
          .filter((node) => !title?.contains(node))
          // ◫ shows only while the panel is shut where its card does not show: a state of the panel, not of the bar.
          .filter((node) => !node.hasAttribute("data-room-panel-toggle"))
          .filter((node) => (node as HTMLElement).offsetParent !== null)
          .map(
            (node) =>
              node.getAttribute("aria-label") ||
              node.textContent?.trim() ||
              "?",
          )
      );
    });
}

// The bar's link button: its name and what it copies.
async function copiedFromBar(page: Page, name: string, file?: string) {
  const bar = page.locator("[data-room-bar]:visible").first();
  const button = bar.getByRole("button", { name, exact: true });
  await button.click();
  await page.locator("aside[role=status]", { hasText: "Copiado" }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  if (file) {
    // The bar alone, with the button's tooltip under it (its name), for the pull request.
    await button.hover();
    await page.getByRole("tooltip", { name }).waitFor();
    await page.waitForTimeout(300);
    const box = (await bar.boundingBox())!;
    await page.screenshot({
      path: join(out, file),
      clip: { x: box.x, y: box.y, width: box.width, height: box.height + 36 },
    });
  }
  return copied;
}

async function assertStatusLeadsRight(page: Page, where: string) {
  const bar = page.locator("[data-room-bar]:visible").first();
  const status = bar.locator("[data-header-status] [data-epic-status]");
  await status.waitFor();
  const look = await bar.evaluate((root) => {
    const pill = root.querySelector("[data-header-status] [data-epic-status]");
    const title = root.querySelector("[data-header-title]");
    const group = root.querySelector("[data-header-status]")?.parentElement;
    if (!pill || !title || !group) return null;
    const left = pill.getBoundingClientRect().left;
    const others = [...group.querySelectorAll("button, a")]
      .filter((node) => !node.closest("[data-header-status]"))
      .filter((node) => (node as HTMLElement).offsetParent !== null)
      .map((node) => node.getBoundingClientRect().left);
    return {
      first: others.every((x) => x > left),
      count: others.length,
      afterTitle: title.getBoundingClientRect().right <= left + 1,
      inTitle: !!title.querySelector("[data-epic-status]"),
    };
  });
  assert.ok(look, `${where}: no status in the bar's buttons on the right`);
  assert.ok(
    look.first,
    `${where}: the status is not the first button on the right`,
  );
  assert.ok(look.afterTitle, `${where}: the status is not right of the title`);
  assert.ok(!look.inTitle, `${where}: the status is still beside the title`);
}

async function topbarScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const colleague = `bia@${domain}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const setup = await browser.newContext({
    viewport: { width: 1440, height: 700 },
    locale: "pt-BR",
  });
  const seed = await setup.newPage();
  const titles = [
    "Revisar o fluxo de cadastro",
    "Atualizar a página de preços",
    "Preparar a demo de sexta",
    "Escrever o guia de onboarding",
    "Configurar o domínio de teste",
    "Trocar o ícone do app",
    "Medir o tempo de carregamento",
    "Corrigir o atalho de busca",
    "Revisar os textos do convite",
    "Testar o modo escuro",
    "Organizar os arquivos da sala",
    "Planejar a próxima versão",
    "Ajustar o e-mail de boas-vindas",
    "Limpar as tarefas antigas",
  ];
  const thread = "d0000014";
  const id = await threadRoom(
    "Sala da topbar",
    titles.map((title, i) => ({
      id: `d00000${String(i + 1).padStart(2, "0")}`,
      title,
      theirs: i % 3 === 1,
      status: i % 2 ? "doing" : undefined,
    })),
    seed,
    colleague,
  );
  await commands(seed, id, [
    { t: "task.add", epic: thread, title: "Montar o roteiro" },
    { t: "task.add", epic: thread, title: "Gravar o vídeo" },
  ]);
  await setup.close();
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 700 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const desk = await context.newPage();
    // Light keeps the old file names; dark adds "-dark".
    const shot = async (file: string) => {
      if (scheme === "dark") file = file.replace(/\.png$/, "-dark.png");
      await desk.waitForTimeout(400);
      await desk.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    // The room's name is in the top bar since #1385 (RoomBarTitle), no longer at the sidebar's top.
    const name = desk.locator("[data-room-bar] [data-room-bar-title]");
    await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    await name.waitFor();
    // A clean start: no pane open (the card beside the chat shows).
    await desk
      .locator(
        "[data-side-panel-close]:visible, [data-side-panel-card]:visible",
      )
      .first()
      .waitFor();
    await closePanel(desk);
    await desk.locator("[data-side-panel-card]").waitFor();
    await shot("topbar-main-1440.png");
    const top = (await name.boundingBox())?.y ?? -1;
    await desk
      .locator("[data-room-sidebar-panel]")
      .evaluate((node) => node.scrollTo(0, node.scrollHeight));
    await desk.waitForTimeout(200);
    const after = (await name.boundingBox())?.y ?? -2;
    if (Math.abs(after - top) > 1)
      throw new Error(`the room's name scrolled from ${top} to ${after}`);
    await shot("topbar-sidebar-scrolled-1440.png");
    // The panes are on the card beside the chat (rule 14: visible, with their names); the card opens the panel.
    if (await desk.locator("[data-room-bar] [data-room-pane-button]").count())
      throw new Error("the top bar still has pane buttons");
    await desk
      .locator('[data-side-panel-card] [data-room-pane-button="people"]')
      .click();
    await desk.locator("[data-pane-people]").waitFor();
    await shot("topbar-people-open-1440.png");
    // The panel's ✕ closes it: the card comes back.
    await closePanel(desk);
    await desk.locator("[data-pane-people]").waitFor({ state: "hidden" });
    await desk.locator("[data-side-panel-card]").waitFor();
    await shot("topbar-no-pane-1440.png");
    await desk
      .locator('[data-side-panel-card] [data-room-pane-button="doc"]')
      .click();
    await desk
      .locator(
        '[data-side-panel-tabs] [data-room-pane-button="doc"][aria-pressed="true"]',
      )
      .waitFor();
    // The sidebar is the room's inbox since #863: the thread's row under Todas.
    await desk.locator("[data-list-pill=all]").click();
    await desk
      .locator(`[data-room-sidebar-panel] [data-inbox-row="${thread}"]`)
      .click();
    await desk.waitForURL((url) => url.href.includes(thread));
    // On a computer the way back is the room's crumb in the top bar (#1385); ← is only on a phone.
    const crumb = desk.locator("[data-room-bar] [data-room-home]");
    await crumb.waitFor();
    await assertStatusLeadsRight(desk, `room thread, ${scheme}`);
    await shot("topbar-thread-1440.png");
    await crumb.click();
    await desk.waitForURL((url) => !url.href.includes(thread));
    await shot("topbar-back-main-1440.png");
    await context.close();
  }
  const phoneContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "pt-BR",
    isMobile: true,
    hasTouch: true,
  });
  const phone = await phoneContext.newPage();
  await phone.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  // The phone's top bar has no Equipe button: Equipe is under ⋮ (Gimenes, df22340d msgs 3325, 3328, 5160).
  const phoneMore = phone.locator("[data-room-bar] [data-phone-more]");
  await phoneMore.waitFor();
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: join(out, "topbar-phone-390.png") });
  shots.push("topbar-phone-390.png");
  await phoneMore.click();
  await phone
    .locator('[data-phone-more-menu] [data-phone-more-item="people"]')
    .click();
  await phone.locator("[data-pane-people]").waitFor();
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: join(out, "topbar-phone-people-390.png") });
  shots.push("topbar-phone-people-390.png");
  await phoneContext.close();
}

/**
 * --topbar-cls (Gimenes, deco.chat thread e29d6c87, msg 3287): the desktop top bar does not move from its loading
 * state (RoomSkeleton) to the loaded room (RoomHeader). For a room's main thread, a room's thread, a thread the Inbox
 * opened (`?inbox=1`) and a DM, at every width where the bar changes (390 px to 1440 px, around `md`, the bar's
 * `@max-xl` and the room's `@6xl`), with the panel open and shut (msg 3382), light (dark at 390 and 1440 px), it holds the room's
 * socket and slows `/api`, records each frame's controls on the right of the bar (x and width) and the page's
 * `layout-shift` entries whose sources are in the bar, then lets the room load. The run fails if the loading bar has
 * other slots than the loaded bar, a slot's x or width differs by more than 0.5 px, a control moves after the load, or
 * the bar's CLS is 0.001 or more (`--before` prints the same numbers without failing). It saves the bar loading and
 * loaded for the room's main with the panel shut at 1440 px. Calls must be on (`REALTIME_SFU_APP_ID` and `REALTIME_SFU_APP_SECRET` in
 * `.dev.vars`, any value): without them the loaded bar has no Call.
 */
async function topbarClsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  // A new colleague each run, so the DM is new: the setup writes in it, and the same DM grew run after run.
  const colleague = `bia-${Date.now().toString(36)}@${email.split("@")[1] ?? ""}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const secret = (await Bun.file(".dev.vars").text()).match(
    /^SESSION_SECRET=["']?([^"'\n]+)/m,
  )?.[1];
  if (!secret)
    throw new Error("topbar-cls: SESSION_SECRET is not in .dev.vars");
  const dm = await dmId({ SESSION_SECRET: secret } as never, email, colleague);
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const thread = "e0000f01";
  const id = await threadRoom(
    "Sala da topbar estável",
    [
      { id: thread, title: "Revisar o fluxo de cadastro", status: "doing" },
      { id: "e0000f02", title: "Atualizar a página de preços" },
    ],
    setup,
    colleague,
  );
  await setup.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
  await send(setup, "Oi! Mensagem de teste na DM.");
  await setup.close();
  const contexts = [
    ["room-main", `/b/${id}`, id],
    ["room-thread", `/b/${id}?t=${thread}`, id],
    ["inbox-thread", `/b/${id}?t=${thread}&inbox=1`, id],
    ["dm", `/b/${dm}`, dm],
  ] as const;
  type Frame = { kind: "skeleton" | "bar"; slots: [number, number][] };
  const results: {
    where: string;
    cls: number;
    skeleton: [number, number][];
    loaded: [number, number][];
    drift: number;
    moved: number;
  }[] = [];
  const problems: string[] = [];
  // Every width where the bar changes (Gimenes msg 3382: the loading bar must follow the same breakpoints): the phone,
  // `md` (901 px), the bar's own `@max-xl/room-topbar` (36rem) and the room's `@6xl/room-layout` (1152 px, where the
  // card beside the chat replaces ◫), with the panel open and shut. Light sweeps them; dark checks two.
  const widths = [
    390, 600, 900, 901, 960, 1024, 1100, 1150, 1180, 1200, 1220, 1240, 1280,
    1440,
  ];
  const runs = [
    ...widths.map((width) => ["light", width] as const),
    ["dark", 390] as const,
    ["dark", 1440] as const,
  ];
  for (const [scheme, width] of runs) {
    for (const panel of width > 900
      ? (["open", "shut"] as const)
      : (["open"] as const)) {
      for (const [where, path, room] of contexts) {
        const context = await browser.newContext({
          viewport: { width, height: 800 },
          colorScheme: scheme,
          locale: "pt-BR",
        });
        // Slow data: /api/me (what the home already knows) waits 400 ms; the room's data (the rest of /api and the
        // socket's frames) waits until the script lets it go. A first visit, not held, leaves the panel shut.
        let release = () => {};
        let hold: Promise<void> = Promise.resolve();
        let slowMe = false;
        await context.route("**/api/**", async (route) => {
          if (new URL(route.request().url()).pathname === "/api/me") {
            if (slowMe) await new Promise((done) => setTimeout(done, 400));
          } else await hold;
          await route.continue().catch(() => {});
        });
        await context.routeWebSocket(
          (url) =>
            url.pathname === "/realtime" || url.pathname === `/ws/${room}`,
          (socket) => {
            const server = socket.connectToServer();
            let order: Promise<void> = Promise.resolve();
            socket.onMessage((frame) => server.send(frame));
            server.onMessage((frame) => {
              const wait = hold;
              order = order.then(() => wait).then(() => socket.send(frame));
            });
          },
        );
        if (panel === "shut") {
          const first = await context.newPage();
          await first.goto(`${base}${path}`, { waitUntil: "networkidle" });
          await first.locator("[data-room-bar]:visible").first().waitFor();
          await first.waitForTimeout(500);
          await closePanel(first);
          await first.waitForTimeout(300);
          await first.close();
        }
        hold = new Promise<void>((done) => (release = done));
        slowMe = true;
        await context.addInitScript(() => {
          const probe = {
            cls: 0,
            frames: [] as { kind: string; slots: number[][] }[],
          };
          (window as unknown as { __topbar: typeof probe }).__topbar = probe;
          const inBar = (node: Node | null) => {
            const element =
              node instanceof Element ? node : (node?.parentElement ?? null);
            return !!element?.closest(
              "[data-room-bar], [data-room-skeleton-header], [data-room-skeleton-phone-header]",
            );
          };
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as (PerformanceEntry & {
              value: number;
              hadRecentInput: boolean;
              sources?: { node?: Node | null }[];
            })[]) {
              if (entry.hadRecentInput) continue;
              if (
                (entry.sources ?? []).some((source) =>
                  inBar(source.node ?? null),
                )
              )
                probe.cls += entry.value;
            }
          }).observe({ type: "layout-shift", buffered: true });
          const pick = "[data-bar-slot], button, a";
          const sample = () => {
            const header = [
              ...document.querySelectorAll<HTMLElement>(
                "[data-room-skeleton-header], [data-room-skeleton-phone-header], [data-room-bar]",
              ),
            ].find(
              (node) =>
                node.offsetParent !== null &&
                node.getBoundingClientRect().width > 0,
            );
            if (header) {
              const slots = [...header.querySelectorAll<HTMLElement>(pick)]
                .filter(
                  (node) =>
                    !node.closest("[data-header-title], [data-phone-title]"),
                )
                .filter((node) => !node.parentElement?.closest(pick))
                .filter(
                  (node) =>
                    node.offsetParent !== null &&
                    node.getBoundingClientRect().width > 0,
                )
                .map((node) => {
                  const box = node.getBoundingClientRect();
                  return [
                    Math.round(box.x * 10) / 10,
                    Math.round(box.width * 10) / 10,
                  ];
                });
              const kind = header.matches(
                "[data-room-skeleton-header], [data-room-skeleton-phone-header]",
              )
                ? "skeleton"
                : "bar";
              const last = probe.frames.at(-1);
              if (
                !last ||
                last.kind !== kind ||
                JSON.stringify(last.slots) !== JSON.stringify(slots)
              )
                probe.frames.push({ kind, slots });
            }
            requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        });
        const page = await context.newPage();
        await page.goto(`${base}${path}`, { waitUntil: "commit" });
        const skeleton = page
          .locator(
            "[data-room-skeleton-header]:visible, [data-room-skeleton-phone-header]:visible",
          )
          .first();
        await skeleton.waitFor();
        await page.waitForTimeout(800);
        const crop =
          width === 1440 && where === "room-main" && panel === "shut";
        const head = (await skeleton.boundingBox())!;
        const clip = {
          x: head.x,
          y: 0,
          width: width - head.x,
          height: head.y + head.height + 1,
        };
        if (crop) {
          const file = `topbar-cls-loading-shut-${scheme}.png`;
          await page.screenshot({ path: join(out, file), clip });
          shots.push(file);
        }
        release();
        await page.locator("[data-room-bar]:visible").first().waitFor();
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(1500);
        if (crop) {
          const file = `topbar-cls-loaded-shut-${scheme}.png`;
          await page.screenshot({ path: join(out, file), clip });
          shots.push(file);
        }
        const probe = (await page.evaluate(
          () => (window as unknown as { __topbar: unknown }).__topbar,
        )) as { cls: number; frames: Frame[] };
        await context.close();
        const label = `${where} ${width} ${scheme} panel ${panel}`;
        const skeletonSlots =
          probe.frames.filter((frame) => frame.kind === "skeleton").at(-1)
            ?.slots ?? [];
        const bars = probe.frames.filter((frame) => frame.kind === "bar");
        const loaded = bars.at(-1)?.slots ?? [];
        const gap = (a: [number, number][], b: [number, number][]) =>
          a.length !== b.length
            ? Infinity
            : Math.max(
                0,
                ...a.map((slot, i) =>
                  Math.max(
                    Math.abs(slot[0] - b[i]![0]),
                    Math.abs(slot[1] - b[i]![1]),
                  ),
                ),
              );
        const drift = gap(skeletonSlots, loaded);
        const moved = Math.max(0, ...bars.map((bar) => gap(bar.slots, loaded)));
        results.push({
          where: label,
          cls: probe.cls,
          skeleton: skeletonSlots,
          loaded,
          drift,
          moved,
        });
        if (probe.cls >= 0.001)
          problems.push(`${label}: the bar's CLS is ${probe.cls.toFixed(4)}`);
        if (drift > 0.5)
          problems.push(
            `${label}: loading slots ${JSON.stringify(skeletonSlots)} != loaded ${JSON.stringify(loaded)}`,
          );
        if (moved > 0.5)
          problems.push(
            `${label}: a control moved after the load: ${JSON.stringify(bars.map((bar) => bar.slots))}`,
          );
      }
    }
  }
  await Bun.write(
    join(out, "topbar-cls.json"),
    JSON.stringify(results, null, 2),
  );
  for (const result of results)
    console.log(
      `topbar-cls ${result.where}: CLS ${result.cls.toFixed(4)}, loading ${result.skeleton.length} slots, loaded ${result.loaded.length}, max drift ${result.drift === Infinity ? "slot count differs" : `${result.drift}px`}, moved after load ${result.moved === Infinity ? "slot count changed" : `${result.moved}px`}`,
    );
  if (!flag("before"))
    assert.equal(problems.length, 0, `topbar-cls:\n${problems.join("\n")}`);
}

/**
 * --phone-cls (Gimenes, deco.chat df22340d msg 3296): on a phone (390 px, touch) nothing moves from the loading state
 * to the loaded view: a room's main thread, a room's thread (the foot bar Doc · Threads · Chat · Apps · Arquivos, in its main too), a DM,
 * the Inbox (`/?inbox`) and the home (`/`: its search, floating + and foot bar, msg 3437), light and dark. It holds
 * the room's data (as --topbar-cls; the home's account too), records each frame's top bar controls, the composer's
 * box, the home's search and +, and the foot bar, and the page's `layout-shift` entries (the whole viewport, not only
 * the bar). The run fails if a control, the box or the foot bar differs by more than 0.5 px between the loading state
 * and the loaded view, if one moves after the load, or if the page's CLS is 0.001 or more (`--before` prints the
 * numbers without failing). Then it opens the Doc, Apps and search panes of a loaded thread while their data waits; each fails at a CLS of 0.05. It saves the loading and loaded room's thread and home, and each pane.
 */
async function phoneClsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  // A new colleague each run, so the DM is new: the setup writes in it, and the same DM grew run after run.
  const colleague = `bia-${Date.now().toString(36)}@${email.split("@")[1] ?? ""}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${colleague}', 'Bia de Teste')`}`.quiet();
  const secret = (await Bun.file(".dev.vars").text()).match(
    /^SESSION_SECRET=["']?([^"'\n]+)/m,
  )?.[1];
  if (!secret) throw new Error("phone-cls: SESSION_SECRET is not in .dev.vars");
  const dm = await dmId({ SESSION_SECRET: secret } as never, email, colleague);
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const thread = "e0000f11";
  const id = await threadRoom(
    "Sala do celular estável",
    [
      { id: thread, title: "Revisar o fluxo de cadastro", status: "doing" },
      { id: "e0000f12", title: "Atualizar a página de preços" },
    ],
    setup,
    colleague,
  );
  await setup.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
  await send(setup, "Oi! Mensagem de teste na DM.");
  await setup.close();
  const contexts = [
    ["room-main", `/b/${id}`],
    ["room-thread", `/b/${id}?t=${thread}`],
    ["dm", `/b/${dm}`],
    ["inbox", `/?inbox`],
    // The home (msg 3437): its search, its floating + and the foot bar, loading and loaded.
    ["home", `/`],
  ] as const;
  type Frame = {
    kind: string;
    top: number[][];
    box: number[] | null;
    bar: number[] | null;
    home: number[][];
  };
  const results: {
    where: string;
    cls: number;
    loading: Frame | null;
    loaded: Frame | null;
    drift: number;
    moved: number;
    shifts: unknown[];
  }[] = [];
  const problems: string[] = [];
  for (const scheme of ["light", "dark"] as const) {
    for (const [where, path] of contexts) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        colorScheme: scheme,
        locale: "pt-BR",
      });
      let release = () => {};
      const gate = new Promise<void>((done) => (release = done));
      await context.route("**/api/**", async (route) => {
        // The home's loading state lasts until your account answers: /api/me waits with the rest there.
        if (
          new URL(route.request().url()).pathname === "/api/me" &&
          where !== "home"
        )
          await new Promise((done) => setTimeout(done, 400));
        else await gate;
        await route.continue().catch(() => {});
      });
      await context.routeWebSocket(
        (url) =>
          url.pathname === "/realtime" || url.pathname.startsWith("/ws/"),
        (socket) => {
          const server = socket.connectToServer();
          socket.onMessage((frame) => server.send(frame));
          server.onMessage((frame) => {
            void gate.then(() => socket.send(frame));
          });
        },
      );
      await context.addInitScript(() => {
        const probe = {
          cls: 0,
          frames: [] as unknown[],
          shifts: [] as unknown[],
        };
        (window as unknown as { __phone: typeof probe }).__phone = probe;
        // What moved: the first sources of each shift, to name them in a failure.
        const name = (node: Node | null | undefined) => {
          const element =
            node instanceof Element ? node : (node?.parentElement ?? null);
          if (!element) return "?";
          const data = [...element.attributes]
            .filter((attribute) => attribute.name.startsWith("data-"))
            .map((attribute) => attribute.name)
            .join(",");
          return `${element.tagName.toLowerCase()}[${data}] ${element.className}`.slice(
            0,
            120,
          );
        };
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
            sources?: {
              node?: Node | null;
              previousRect: DOMRectReadOnly;
              currentRect: DOMRectReadOnly;
            }[];
          })[]) {
            if (entry.hadRecentInput) continue;
            probe.cls += entry.value;
            probe.shifts.push({
              value: entry.value,
              at: Math.round(entry.startTime),
              during: (probe.frames.at(-1) as { kind?: string } | undefined)
                ?.kind,
              sources: (entry.sources ?? [])
                .slice(0, 3)
                .map((source) => [
                  name(source.node),
                  source.previousRect.y,
                  source.currentRect.y,
                ]),
            });
          }
        }).observe({ type: "layout-shift", buffered: true });
        const round = (n: number) => Math.round(n * 10) / 10;
        const shown = (node: Element) => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && box.bottom > 0;
        };
        const pick = "[data-bar-slot], button, a";
        const sample = () => {
          const skeleton = document.querySelector(
            "[data-room-skeleton], [data-home-skeleton]",
          );
          const header = [
            ...document.querySelectorAll(
              "[data-room-skeleton-phone-header], [data-room-bar]",
            ),
          ].find(shown);
          const top = header
            ? [...header.querySelectorAll(pick)]
                .filter((node) => !node.closest("[data-phone-title]"))
                .filter((node) => !node.parentElement?.closest(pick))
                .filter(shown)
                .map((node) => {
                  const box = node.getBoundingClientRect();
                  return [round(box.x), round(box.y), round(box.width)];
                })
            : [];
          const chat = [
            ...document.querySelectorAll(
              "[data-chat-box-skeleton], [data-chat-box]",
            ),
          ].find(shown);
          const c = chat?.getBoundingClientRect();
          const foot = [...document.querySelectorAll("[data-phone-bar]")].find(
            shown,
          );
          const f = foot?.getBoundingClientRect();
          // The home's search and floating +, loading (HomeSkeleton) or loaded (HomePanel).
          const home = [
            "[data-home-search-skeleton], [data-home-search]",
            "[data-home-fab-skeleton], [data-home-fab]",
          ].flatMap((selector) => {
            const node = [...document.querySelectorAll(selector)].find(shown);
            const box = node?.getBoundingClientRect();
            return box
              ? [
                  [
                    round(box.x),
                    round(box.y),
                    round(box.width),
                    round(box.height),
                  ],
                ]
              : [];
          });
          const frame = {
            kind: skeleton && shown(skeleton) ? "loading" : "loaded",
            top,
            home,
            box: c
              ? [round(c.x), round(c.y), round(c.width), round(c.height)]
              : null,
            bar: f ? [round(f.y), round(f.height)] : null,
          };
          const last = probe.frames.at(-1);
          if (JSON.stringify(last) !== JSON.stringify(frame))
            probe.frames.push(frame);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      const page = await context.newPage();
      await page.goto(`${base}${path}`, { waitUntil: "commit" });
      await page
        .locator("[data-room-skeleton], [data-home-skeleton]")
        .first()
        .waitFor({ timeout: 10_000 })
        .catch(() => {});
      await page.waitForTimeout(800);
      const crop = where === "room-thread" || where === "home";
      const prefix = where === "home" ? "phone-cls-home" : "phone-cls";
      if (crop) {
        const file = `${prefix}-loading-${scheme}.png`;
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      }
      release();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(2000);
      if (crop) {
        const file = `${prefix}-loaded-${scheme}.png`;
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      }
      const probe = (await page.evaluate(
        () => (window as unknown as { __phone: unknown }).__phone,
      )) as { cls: number; frames: Frame[]; shifts: unknown[] };
      await context.close();
      const label = `${where} 390 ${scheme}`;
      const loading =
        probe.frames.filter((frame) => frame.kind === "loading").at(-1) ?? null;
      // A frame between the loading state and the view with neither is not a shift (nothing drawn moved).
      const loadedFrames = probe.frames.filter(
        (frame) =>
          frame.kind === "loaded" &&
          (frame.top.length > 0 || frame.box || frame.home.length > 0),
      );
      const loaded = loadedFrames.at(-1) ?? null;
      const flat = (frame: Frame | null) =>
        frame
          ? [
              ...frame.top.flat(),
              ...frame.home.flat(),
              ...(frame.box ?? [-1, -1, -1, -1]),
              ...(frame.bar ?? [-1, -1]),
            ]
          : [];
      const gap = (a: Frame | null, b: Frame | null) => {
        const x = flat(a),
          y = flat(b);
        if (!a || !b || x.length !== y.length) return Infinity;
        return Math.max(0, ...x.map((n, i) => Math.abs(n - y[i]!)));
      };
      const drift = loading ? gap(loading, loaded) : 0;
      const moved = Math.max(
        0,
        ...loadedFrames.map((frame) => gap(frame, loaded)),
      );
      results.push({
        where: label,
        cls: probe.cls,
        loading,
        loaded,
        drift,
        moved,
        shifts: probe.shifts,
      });
      if (probe.cls >= 0.001)
        problems.push(`${label}: the page's CLS is ${probe.cls.toFixed(4)}`);
      if (drift > 0.5)
        problems.push(
          `${label}: loading ${JSON.stringify(loading)} != loaded ${JSON.stringify(loaded)}`,
        );
      if (moved > 0.5)
        problems.push(
          `${label}: moved after the load: ${JSON.stringify(loadedFrames)}`,
        );
    }
  }
  // The panes of a loaded room's thread (Doc in the foot bar, Apps in ⋮, the search): the data holds again while the
  // pane opens, then lands. Shifts in the 500 ms after the tap count as the tap's (hadRecentInput); the pane's data
  // lands after that.
  const paneResults: { where: string; cls: number; shifts: unknown[] }[] = [];
  for (const scheme of ["light", "dark"] as const) {
    for (const pane of ["doc", "apps", "search"] as const) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        colorScheme: scheme,
        locale: "pt-BR",
      });
      let release = () => {};
      let hold: Promise<void> = Promise.resolve();
      await context.route("**/api/**", async (route) => {
        if (new URL(route.request().url()).pathname !== "/api/me") await hold;
        await route.continue().catch(() => {});
      });
      await context.routeWebSocket(
        (url) =>
          url.pathname === "/realtime" || url.pathname.startsWith("/ws/"),
        (socket) => {
          const server = socket.connectToServer();
          let order: Promise<void> = Promise.resolve();
          socket.onMessage((frame) => server.send(frame));
          server.onMessage((frame) => {
            const wait = hold;
            order = order.then(() => wait).then(() => socket.send(frame));
          });
        },
      );
      await context.addInitScript(() => {
        const probe = { cls: 0, shifts: [] as unknown[] };
        (window as unknown as { __pane: typeof probe }).__pane = probe;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
            sources?: { node?: Node | null }[];
          })[]) {
            if (entry.hadRecentInput) continue;
            probe.cls += entry.value;
            probe.shifts.push({
              value: entry.value,
              sources: (entry.sources ?? []).slice(0, 3).map((source) => {
                const node = source.node;
                const element =
                  node instanceof Element
                    ? node
                    : (node?.parentElement ?? null);
                return element
                  ? `${element.tagName.toLowerCase()} ${[...element.attributes]
                      .filter((attribute) => attribute.name.startsWith("data-"))
                      .map((attribute) => attribute.name)
                      .join(",")} ${element.className}`.slice(0, 120)
                  : "?";
              }),
            });
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      const page = await context.newPage();
      await page.goto(`${base}/b/${id}?t=${thread}`, {
        waitUntil: "networkidle",
      });
      await page.locator("[data-phone-thread-bar]").waitFor();
      await page.waitForTimeout(1500);
      await page.evaluate(() => {
        const probe = (
          window as unknown as { __pane: { cls: number; shifts: unknown[] } }
        ).__pane;
        probe.cls = 0;
        probe.shifts = [];
      });
      hold = new Promise<void>((done) => (release = done));
      if (pane === "doc")
        await page.locator('[data-phone-thread-item="doc"]').tap();
      else if (pane === "search")
        await page.locator("[data-phone-search]:visible").tap();
      else await page.locator('[data-phone-thread-item="apps"]').tap();
      await page.waitForTimeout(1200);
      release();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(2000);
      // The pane shows: the phone's bar names it, with the room under it (RoomHeader's sheetPane).
      await page
        .locator("[data-room-bar]:visible [data-phone-room]")
        .first()
        .waitFor();
      if (scheme === "light") {
        const file = `phone-cls-${pane}-pane.png`;
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      }
      const probe = (await page.evaluate(
        () => (window as unknown as { __pane: unknown }).__pane,
      )) as { cls: number; shifts: unknown[] };
      await context.close();
      paneResults.push({
        where: `${pane}-pane 390 ${scheme}`,
        cls: probe.cls,
        shifts: probe.shifts,
      });
      if (probe.cls >= 0.05)
        problems.push(
          `${pane}-pane 390 ${scheme}: the page's CLS is ${probe.cls.toFixed(4)}: ${JSON.stringify(probe.shifts)}`,
        );
    }
  }
  for (const result of paneResults)
    console.log(`phone-cls ${result.where}: CLS ${result.cls.toFixed(4)}`);
  await Bun.write(
    join(out, "phone-cls.json"),
    JSON.stringify({ views: results, panes: paneResults }, null, 2),
  );
  for (const result of results)
    console.log(
      `phone-cls ${result.where}: CLS ${result.cls.toFixed(4)}, drift ${result.drift === Infinity ? "shape differs" : `${result.drift}px`}, moved after load ${result.moved === Infinity ? "shape changed" : `${result.moved}px`}`,
    );
  if (!flag("before"))
    assert.equal(problems.length, 0, `phone-cls:\n${problems.join("\n")}`);
}

/** --back: the top bar's back (← on a phone, the room's crumb on a computer) pops the history when the page before is in the app (Gimenes, thread df22340d). At 1440 px
 *  and 390 px: Home → room → thread → ← (the room comes back with its sidebar's scroll, and no entry is added),
 *  Inbox → thread → ← (the Inbox, not the room), and a link straight to a thread → ← (the room's main chat). The run
 *  fails if a step lands on another page or if ← adds a history entry. */
async function backScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const colleague = `bia@${domain}`;
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 700 },
  });
  // The last row of the list: opening it keeps the list scrolled to its end.
  const thread = "b0000001";
  const id = await threadRoom(
    "Sala do voltar",
    Array.from({ length: 14 }, (_, i) => ({
      id: `b00000${String(i + 1).padStart(2, "0")}`,
      title: `Thread de teste ${i + 1}`,
      theirs: i % 4 === 1,
    })),
    setup,
    colleague,
  );
  await setup.close();
  // An in-app move, as a link of the app does it (a[data-nav], AppShell's listenNavigation).
  const go = (page: Page, href: string) =>
    page.evaluate((target) => {
      const link = document.createElement("a");
      link.href = target;
      link.dataset.nav = "";
      document.body.append(link);
      link.click();
      link.remove();
    }, href);
  const path = (page: Page) =>
    page.evaluate(() => location.pathname + location.search);
  // The back: ← on a phone, the browser's Back on a computer. The computer's room crumb is a link that opens the room
  // (a new entry, RoomCrumbLink; Gimenes, deco.chat msg 4096), not a back.
  const control = "[data-phone-back]:visible";
  const crumb = "[data-room-bar-title] [data-room-home]:visible";
  const back = async (page: Page) => {
    if (!(await page.locator(control).count())) {
      await page.goBack();
      await page.waitForTimeout(600);
      return;
    }
    const before = await page.evaluate(() => history.length);
    await page.locator(control).click();
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => history.length);
    if (after !== before)
      throw new Error(`← added a history entry (${before} → ${after})`);
  };
  for (const width of [1440, 390]) {
    const phone = width < 768;
    const context = await browser.newContext({
      viewport: { width, height: phone ? 844 : 700 },
      locale: "pt-BR",
      ...(phone ? { isMobile: true, hasTouch: true } : {}),
    });
    const page = await context.newPage();
    const shot = async (file: string) => {
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    // 1. Home → room → thread → ←: the room, as it was.
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    await go(page, `/b/${id}`);
    await page.waitForURL((url) => url.pathname === `/b/${id}`);
    await page.locator("[data-room-bar]:visible").first().waitFor();
    // The room's thread list on the left (desktop): scrolled to its end, the scroll ← must keep.
    let scrolled = -1;
    if (!phone) {
      await page.getByText("Thread de teste 8").first().waitFor();
      // Every row drawn first, so the scroll's end does not move.
      await page.waitForTimeout(1500);
      scrolled = await page.evaluate(() => {
        const list = [...document.querySelectorAll<HTMLElement>("*")].find(
          (node) =>
            node.getBoundingClientRect().left < 400 &&
            node.scrollHeight > node.clientHeight + 40 &&
            /auto|scroll/.test(getComputedStyle(node).overflowY) &&
            !!node.textContent?.includes("Thread de teste"),
        );
        if (!list) return -1;
        list.dataset.backList = "";
        list.scrollTo(0, list.scrollHeight);
        return list.scrollTop;
      });
      // The list draws more rows as it scrolls: go to its end until it stops growing.
      for (let i = 0; i < 6; i++) {
        await page.waitForTimeout(300);
        scrolled = await page.evaluate(() => {
          const list = document.querySelector<HTMLElement>("[data-back-list]");
          list?.scrollTo(0, list.scrollHeight);
          return list?.scrollTop ?? -1;
        });
      }
      if (scrolled <= 0) throw new Error("no scrolled thread list");
    }
    await shot(`back-room-${width}.png`);
    await go(page, `/b/${id}?t=${thread}`);
    await page.waitForURL((url) => url.search.includes(thread));
    await shot(`back-thread-${width}.png`);
    await back(page);
    if ((await path(page)) !== `/b/${id}`)
      throw new Error(
        `${width}: ← from the thread went to ${await path(page)}`,
      );
    if (!phone) {
      const now = await page.evaluate(
        () => document.querySelector("[data-back-list]")?.scrollTop ?? -1,
      );
      if (Math.abs(now - scrolled) > 2)
        throw new Error(
          `${width}: the sidebar's scroll was ${scrolled}, is ${now}`,
        );
    }
    await shot(`back-room-again-${width}.png`);
    // One more ←, on a phone (a computer has no back in the room's main chat): the Home, the page before the room.
    if (phone) {
      await back(page);
      if ((await path(page)) !== "/")
        throw new Error(
          `${width}: ← from the room went to ${await path(page)}`,
        );
    } else await page.goBack();
    // 2. Inbox → thread → ←: the Inbox.
    await go(page, "/?inbox");
    // A computer opens the smart Inbox's room from `/?inbox`: wait for the page it settles on.
    await page.waitForTimeout(1500);
    const inbox = await path(page);
    await go(page, `/b/${id}?t=${thread}`);
    await page.waitForURL((url) => url.search.includes(thread));
    await back(page);
    if ((await path(page)) !== inbox)
      throw new Error(
        `${width}: ← from a thread of the Inbox went to ${await path(page)}`,
      );
    await shot(`back-inbox-${width}.png`);
    // 3. A link straight to a thread: no page before in the app, so ← goes to the room's threads list (Gui #1512). A
    // computer's crumb opens the same list (Gimenes, msg 4096).
    const fresh = await context.newPage();
    await fresh.goto(`${base}/b/${id}?t=${thread}`, {
      waitUntil: "networkidle",
    });
    const up = fresh.locator(phone ? control : crumb);
    await up.waitFor();
    await up.click();
    await fresh.waitForURL((url) => !url.search.includes(thread));
    if ((await path(fresh)) !== `/b/${id}?threads=1`)
      throw new Error(
        `${width}: ← from a deep link went to ${await path(fresh)}`,
      );
    await fresh.waitForTimeout(400);
    await fresh.screenshot({ path: join(out, `back-deeplink-${width}.png`) });
    shots.push(`back-deeplink-${width}.png`);
    await context.close();
  }
}

/** --pwa-nav: a room opens on its threads list, on a phone and on a computer, with one rule (Gui #1512, b1e9be13fb69
 *  a7a426c0; Gimenes, deco.chat msg 4096). Back is the history's back. At 390 px, light and dark: the home's Salas → the
 *  room (its threads list, `?threads=1`) → Chat (the main chat, in the same entry) → Threads → a thread → ← (the
 *  threads list) → the browser's Back from a thread (the threads list) → ← (Salas). At 1440 px, light and dark: the
 *  rail → the room (`?threads=1`, its thread list in the sidebar) → a thread → Back (the threads list) → Back (the
 *  home). The run fails if a step lands on another address, if the list does not show, or if the history grows on Chat
 *  or Threads. */
async function pwaNavScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const setup = await browser.newPage({
    viewport: { width: 1440, height: 700 },
  });
  const thread = "c0000002";
  const id = await threadRoom(
    "Sala do celular",
    Array.from({ length: 5 }, (_, i) => ({
      id: `c00000${String(i + 1).padStart(2, "0")}`,
      title: `Thread de teste ${i + 1}`,
      theirs: i % 2 === 1,
    })),
    setup,
    `bia@${domain}`,
  );
  // The test email's last place in the room is a thread: a room used to reopen it, and Back then skipped the room.
  await setup.goto(`${base}/b/${id}?t=${thread}`, { waitUntil: "networkidle" });
  await setup.waitForTimeout(800);
  await setup.close();
  for (const width of [390, 1440] as const)
    for (const scheme of ["light", "dark"] as const) {
      const phone = width === 390;
      const tag = `${scheme}-${width}`;
      const context = await browser.newContext({
        viewport: phone
          ? { width: 390, height: 844 }
          : { width: 1440, height: 900 },
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
        locale: "pt-BR",
        colorScheme: scheme,
      });
      const page = await context.newPage();
      const where = () =>
        page.evaluate(() => location.pathname + location.search);
      const entries = () => page.evaluate(() => history.length);
      const expect = async (step: string, want: string) => {
        await page
          .waitForFunction(
            (want) => location.pathname + location.search === want,
            want,
            { timeout: 8000 },
          )
          .catch(async () => {
            throw new Error(
              `pwa-nav ${tag} ${step}: ${await where()}, not ${want}`,
            );
          });
        await page.waitForTimeout(500);
      };
      const shot = async (file: string) => {
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, file) });
        shots.push(file);
      };
      // The room's thread list: the phone's threads panel, the computer's sidebar.
      const list = page.locator(
        phone ? "[data-room-threads-panel]" : "[data-room-sidebar]:visible",
      );
      const row = list.locator(`[data-inbox-row="${thread}"]`);
      const tap = (locator: import("playwright").Locator) =>
        phone ? locator.tap() : locator.click();
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      const home = await where();
      if (phone) {
        const bar = page.locator("[data-phone-thread-bar]");
        await page.locator("[data-phone-tab=rooms]").tap();
        await page.locator(`[data-home-chat="${id}"]`).waitFor();
        await shot(`pwa-nav-1-rooms-${tag}.png`);
        await page.locator(`[data-home-chat="${id}"]`).tap();
        await expect("room", `/b/${id}?threads=1`);
        await row.waitFor();
        await shot(`pwa-nav-2-threads-${tag}.png`);
        const before = await entries();
        await bar.locator('[data-phone-thread-item="chat"]').tap();
        await expect("Chat", `/b/${id}`);
        await list.waitFor({ state: "detached" });
        await shot(`pwa-nav-3-chat-${tag}.png`);
        await bar.locator('[data-phone-thread-item="threads"]').tap();
        await expect("Threads", `/b/${id}?threads=1`);
        if ((await entries()) !== before)
          throw new Error(
            `pwa-nav ${tag}: Chat and Threads added history entries`,
          );
        await row.tap();
        await expect("thread", `/b/${id}?t=${thread}`);
        await shot(`pwa-nav-4-thread-${tag}.png`);
        await page.locator("[data-phone-back]:visible").tap();
        await expect("← from the thread", `/b/${id}?threads=1`);
        await row.waitFor();
        await shot(`pwa-nav-5-back-${tag}.png`);
      } else {
        const rail = page
          .locator(`[data-app-navigation] [data-room-id="${id}"] a`)
          .first();
        await rail.waitFor();
        await shot(`pwa-nav-1-rooms-${tag}.png`);
        await rail.click();
        await expect("room", `/b/${id}?threads=1`);
        await row.waitFor();
        await shot(`pwa-nav-2-threads-${tag}.png`);
      }
      // The browser's Back (the iPhone's swipe in Safari, a computer's Back) from a thread opened from the list.
      await tap(row);
      await expect("thread from the list", `/b/${id}?t=${thread}`);
      if (!phone) await shot(`pwa-nav-4-thread-${tag}.png`);
      await page.goBack();
      await expect("Back from the thread", `/b/${id}?threads=1`);
      await row.waitFor();
      if (!phone) await shot(`pwa-nav-5-back-${tag}.png`);
      // The list's own Back: where you came from.
      if (phone) await page.locator("[data-phone-back]:visible").tap();
      else await page.goBack();
      await expect("Back from the threads list", home);
      await context.close();
    }
}

/** --choices: an agent asks the room with choices (not with the opener of claude-plugin/hooks/question.sh: those
 * questions are in the composer, see --composer-ask), and the person
 * picks "Outro…". Nothing is sent yet, so the screen must say to type and send the answer (a person read the filled ✓
 * as answered, and their Claude waited forever). The test agent connects with OAuth as the dev email (like
 * scripts/agent-check.ts). The run fails if the line does not show, if the click alone answers, or if the typed answer
 * does not reach permission_wait. 1440 px (Portuguese) and 390 px (English). */
/** A test agent of `email` (OAuth as that person, then an MCP session): returns its tool call. `headers` go on each
 *  MCP call, as a client's own headers (x-deco-chat-cli: the deco-chat CLI). */
async function connectTestAgent(
  email: string,
  clientName: string,
  headers: Record<string, string> = {},
) {
  const redirect = "http://127.0.0.1:9/cb";
  const b64 = (b: ArrayBuffer | Uint8Array) =>
    Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString(
      "base64url",
    );
  const reg = (await (
    await fetch(`${base}/oauth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: clientName,
        redirect_uris: [redirect],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
      }),
    })
  ).json()) as { client_id: string };
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32)));
  const query = new URLSearchParams({
    response_type: "code",
    client_id: reg.client_id,
    redirect_uri: redirect,
    code_challenge: b64(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
    code_challenge_method: "S256",
    state: "s",
    scope: "rooms offline_access",
    resource: `${base}/mcp`,
  });
  const cookie = `dev_as=${encodeURIComponent(email)}`;
  const context = await fetch(`${base}/api/authorize/context?${query}`, {
    headers: { cookie },
  });
  const { handle } = (await context.json()) as { handle: string };
  const approved = await fetch(`${base}/authorize?${query}`, {
    method: "POST",
    headers: {
      cookie: [
        cookie,
        ...context.headers.getSetCookie().map((c) => c.split(";")[0]),
      ].join("; "),
      "content-type": "application/x-www-form-urlencoded",
      origin: base,
    },
    body: new URLSearchParams({ handle, decision: "approve" }),
    redirect: "manual",
  });
  const code = new URL(
    approved.headers.get("location") ?? redirect,
  ).searchParams.get("code");
  if (!code)
    throw new Error(`agent: consent gave no code (${approved.status})`);
  const token = (
    (await (
      await fetch(`${base}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirect,
          client_id: reg.client_id,
          code_verifier: verifier,
          resource: `${base}/mcp`,
        }),
      })
    ).json()) as { access_token: string }
  ).access_token;
  let session = "",
    seq = 0;
  const rpc = async (method: string, params: object = {}) => {
    const r = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        ...headers,
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
        ...(session ? { "mcp-session-id": session } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, params }),
    });
    session = r.headers.get("mcp-session-id") ?? session;
    return (await r.json()) as {
      result?: { structuredContent?: Record<string, unknown> };
    };
  };
  const tool = async (name: string, args: object) =>
    (await rpc("tools/call", { name, arguments: args })).result
      ?.structuredContent ?? {};
  await rpc("initialize", { protocolVersion: "2025-06-18" });
  const http = async (path: string, body?: unknown) => {
    const r = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        cookie,
        origin: base,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    assert(r.ok, `${path}: ${r.status}`);
    return r.json();
  };
  return Object.assign(tool, {
    // Agents start off in a room (#658): the person switches this agent on there, as in the room's agents list.
    switchOn: (room: string) =>
      switchOn(room, () => tool("open_doc", { room_id: room }), {
        get: (path) => http(path),
        post: async (path, body) => void (await http(path, body)),
      }),
  });
}

/** --spacing: what sits under a message and the message after it (Gimenes). Reaction chips under a text, an image and
 *  an agent's choices; seen faces under a message that a reply follows (its quote line); then the hover bar of that
 *  reply, next to the faces. At 1440 px, with close-ups. The run fails if the faces overlap the next message, if the
 *  chips touch the image or the choices, or if the faces are drawn over the hover bar. */
async function spacingScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const ana = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const bruno = `bruno-${Date.now().toString(36)}@example.test`;
  const post = async (path: string, body: unknown, email = ana) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  await post("/api/me", { name: "Ana Souza" });
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  const { id: room } = await post("/api/books", { title: "Espaçamento" });
  await post(`/api/books/${room}/members`, { email: bruno });
  await post(`/api/books/${room}/invite`, { yes: true }, bruno);
  // Carla only reads: her face stays under the last message she saw, the one the reply then follows.
  const carla = `carla-${Date.now().toString(36)}@example.test`;
  await post("/api/me", { name: "Carla Dias" }, carla);
  await post(`/api/books/${room}/members`, { email: carla });
  await post(`/api/books/${room}/invite`, { yes: true }, carla);
  const say = (text: string, email = ana) =>
    post(`/api/books/${room}/post`, { text, thread: "main" }, email);
  const context = async (email: string) => {
    const made = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      deviceScaleFactor: 2,
    });
    await made.addCookies([
      { name: "dev_as", value: encodeURIComponent(email), url: base },
    ]);
    return made;
  };
  const desk = await (await context(ana)).newPage();
  const other = await (await context(bruno)).newPage();
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await say("Bom dia! Hoje fecho a home nova.", bruno);
  // Ana's message with an image (drawn here: test data only).
  const image = await desk.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 270;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#e8f5d0";
    g.fillRect(0, 0, 480, 270);
    g.fillStyle = "#1f2a10";
    g.font = "bold 32px sans-serif";
    g.fillText("Home nova", 32, 70);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  await desk.locator('[data-composer] input[type="file"]').setInputFiles({
    name: "home-nova.png",
    mimeType: "image/png",
    buffer: Buffer.from(image, "base64"),
  });
  await desk.waitForTimeout(1500);
  await send(desk, "Segue o print da home.");
  const agent = await connectTestAgent(ana, "Claude Code");
  await agent.switchOn(room!);
  await agent("post", {
    room_id: room,
    text: "Qual vai ser o código do cupom?",
    choices: ["BLACK15", "LOJA15"],
  });
  await say("Vou revisar o PR hoje à tarde.", bruno);
  await say("Depois olho o banner.", bruno);
  // Two runs of one person: plain text, then one with chips under its first message.
  await say("Ah, e o banner da home também.");
  await say("Alguém viu se o deploy de hoje subiu?");
  const read = (await agent("read_room", { room_id: room })) as {
    messages?: { id: number; text: string }[];
  };
  const idOf = (text: string) => {
    const found = (read.messages ?? []).find((m) => m.text.includes(text));
    if (!found) throw new Error(`spacing: no message "${text}"`);
    return found.id;
  };
  // Bruno reacts and reads the room (his face under Ana's last message), then answers it with a quote.
  await other.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await commands(other, room!, [
    { t: "react", id: idOf("print da home"), emoji: "👍" },
    { t: "react", id: idOf("código do cupom"), emoji: "🎉" },
    { t: "react", id: idOf("revisar o PR"), emoji: "❤️" },
  ]);
  await other.waitForTimeout(1500);
  await other.context().close();
  const reader = await (await context(carla)).newPage();
  await reader.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await reader.waitForTimeout(1500);
  await reader.context().close();
  await commands(desk, room!, [
    { t: "react", id: idOf("revisar o PR"), emoji: "👍" },
  ]);
  const replier = await (await context(bruno)).newPage();
  await replier.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await commands(replier, room!, [
    {
      t: "msg",
      text: "Subiu sim, às 10h. Já conferi na home nova e está tudo certo por lá.",
      thread: "main",
      reply_to: idOf("deploy de hoje"),
    },
  ]);
  await replier.context().close();
  await desk.reload({ waitUntil: "networkidle" });
  const banner = desk
    .locator("[data-agent-banners]")
    .getByRole("button", { name: /Fechar|Close/ })
    .first();
  if (await banner.isVisible()) await banner.click();
  // The first match: the reply's quote line repeats the text it answers.
  const row = (text: string) =>
    desk.locator("[data-chat-message]", { hasText: text }).first();
  await row("Subiu sim").waitFor();
  const faces = row("deploy de hoje").locator("[data-faces-only]");
  for (let i = 0; i < 20 && !(await faces.count()); i++)
    await desk.waitForTimeout(300);
  if (!(await faces.count()))
    throw new Error("spacing: no seen faces under the message");
  await desk.mouse.move(0, 0);
  await desk.waitForTimeout(400);
  const close = async (file: string, boxes: Locator[]) => {
    let x = Infinity,
      y = Infinity,
      right = 0,
      bottom = 0;
    for (const box of boxes) {
      const b = await box.boundingBox();
      if (!b) continue;
      x = Math.min(x, b.x);
      y = Math.min(y, b.y);
      right = Math.max(right, b.x + b.width);
      bottom = Math.max(bottom, b.y + b.height);
    }
    await desk.screenshot({
      path: join(out, file),
      clip: {
        x: x - 16,
        y: y - 16,
        width: right - x + 32,
        height: bottom - y + 32,
      },
    });
    shots.push(file);
  };
  await desk.screenshot({ path: join(out, "spacing-1440.png") });
  shots.push("spacing-1440.png");
  await close("spacing-image-crop.png", [row("print da home")]);
  await close("spacing-choices-crop.png", [row("código do cupom")]);
  await close("spacing-text-crop.png", [row("revisar o PR")]);
  await close("spacing-faces-crop.png", [
    row("deploy de hoje"),
    row("Subiu sim"),
  ]);
  // The chips keep a gap from the image and the choices above them.
  for (const [text, above] of [
    ["print da home", "[data-message-attachments]"],
    ["código do cupom", "[data-choices]"],
  ] as const) {
    const top = (
      await row(text).locator("[data-message-reactions]").boundingBox()
    )?.y;
    const bottom = await row(text)
      .locator(above)
      .last()
      .evaluate((el) => el.getBoundingClientRect().bottom);
    if (top === undefined || top - bottom < 4)
      throw new Error(`spacing: the chips touch what is above them (${text})`);
  }
  // A run keeps the line rhythm of one message: the next message's first line comes one line height (24px) after
  // the last line before it, or right under the row of chips (Gimenes).
  const glyphs = (text: string, edge: "first" | "last") =>
    row(text).evaluate((el, edge) => {
      const tops: number[] = [];
      const body = el.querySelector("[data-message-body]")!;
      const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const parent = n.parentElement;
        if (
          !n.textContent?.trim() ||
          parent?.closest("[data-reaction-row], [data-message-head], time")
        )
          continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.height) tops.push(r.top);
      }
      return edge === "first" ? Math.min(...tops) : Math.max(...tops);
    }, edge);
  const step =
    (await glyphs("deploy de hoje", "first")) -
    (await glyphs("banner da home", "last"));
  if (Math.abs(step - 24) > 1)
    throw new Error(`spacing: a run's next line is ${step}px down, not 24px`);
  const chipsBottom = await row("revisar o PR")
    .locator("[data-reaction-row]")
    .evaluate((el) => el.getBoundingClientRect().bottom);
  const under = (await glyphs("Depois olho o banner", "first")) - chipsBottom;
  if (under < 1 || under > 6)
    throw new Error(
      `spacing: the run's next line is ${under}px under the chips`,
    );
  // Chips and faces in one row sit on one middle line.
  for (const centers of await desk
    .locator("[data-reaction-row]")
    .evaluateAll((rows) =>
      rows.map((r) => {
        const mid = (el: Element | null | undefined) => {
          if (!el) return undefined;
          const b = el.getBoundingClientRect();
          return b.top + b.height / 2;
        };
        return [
          mid(r.querySelector("[data-message-reactions] button")),
          mid(r.querySelector("[data-message-footer] button")),
        ];
      }),
    ))
    if (
      centers[0] !== undefined &&
      centers[1] !== undefined &&
      Math.abs(centers[0] - centers[1]) > 1
    )
      throw new Error("spacing: the chips and the faces are not on one line");
  // The faces end before the next message starts.
  const facesBox = await faces.boundingBox();
  const next = await row("Subiu sim").boundingBox();
  if (!facesBox || !next || facesBox.y + facesBox.height > next.y)
    throw new Error("spacing: the seen faces overlap the next message");
  // The reply's hover bar opens next to the faces, and it is drawn over them.
  await row("Subiu sim").hover();
  await desk.waitForTimeout(400);
  await close("spacing-hover-crop.png", [
    row("deploy de hoje"),
    row("Subiu sim"),
  ]);
  await desk.screenshot({ path: join(out, "spacing-hover-1440.png") });
  shots.push("spacing-hover-1440.png");
  const bar = await row("Subiu sim")
    .locator("[data-message-toolbar]")
    .boundingBox();
  if (bar && facesBox) {
    // The middle of where the two boxes overlap.
    const left = Math.max(bar.x, facesBox.x),
      right = Math.min(bar.x + bar.width, facesBox.x + facesBox.width),
      top = Math.max(bar.y, facesBox.y),
      bottom = Math.min(bar.y + bar.height, facesBox.y + facesBox.height);
    const x = (left + right) / 2,
      y = (top + bottom) / 2;
    if (right > left && bottom > top) {
      const onTop = await desk.evaluate(
        ([x, y]) =>
          !!document
            .elementFromPoint(x!, y!)
            ?.closest("[data-message-toolbar]"),
        [x, y],
      );
      if (!onTop)
        throw new Error("spacing: the seen faces cover the hover bar");
    }
  }
  await desk.context().close();
}

/** --footer: what an agent leaves under a message (Valls). One message the agent finished: no "✓ claude did it" line
 *  under it, its face beside the receipts, "ended" on hover. One a line long that it stopped on: hovering its face opens
 *  the seen popover alone, without the message's hover bar peeking out from under it. At 1440 px, with close-ups.
 *  The run fails if the "did it" line is there, or if the hover bar shows under the open popover. */
async function footerScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const ana = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const post = async (path: string, body: unknown) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(ana)}`,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string; msg_id?: number };
  };
  const { id: room } = await post("/api/books", { title: "Rodapé do agent" });
  const say = async (text: string) => {
    await post(`/api/books/${room}/post`, { text, thread: "main" });
  };
  await say("Bom dia! Hoje fecho a home nova.");
  await say("Combinado, depois olho o deploy.");
  await say("Ajusta o contraste dos botões da home?");
  const agent = await connectTestAgent(ana, "Claude Code");
  await agent.switchOn(room!);
  const ids = async () => {
    const read = (await agent("read_room", { room_id: room })) as {
      messages?: { id: number; text: string }[];
    };
    return read.messages ?? [];
  };
  const idOf = async (text: string) => {
    const message = (await ids()).find((m) => m.text.includes(text));
    if (!message) throw new Error(`footer: no message "${text}"`);
    return message.id;
  };
  await agent("ack", {
    room_id: room,
    message_id: await idOf("contraste"),
    status: "done",
  });
  // Its reply ends Ana's run, so the finished face stays on the message it is about.
  await agent("post", {
    room_id: room,
    text: "Feito: os botões da home têm contraste AA agora.",
  });
  await say("Os testes de 24h continuam quebrados.");
  await agent("ack", {
    room_id: room,
    message_id: await idOf("24h"),
    status: "idle",
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
    deviceScaleFactor: 2,
  });
  await context.addCookies([
    { name: "dev_as", value: encodeURIComponent(ana), url: base },
    { name: "vb_lang", value: "en", url: base },
  ]);
  const page = await context.newPage();
  await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  const banner = page
    .locator("[data-agent-banners]")
    .getByRole("button", { name: /Fechar|Close/ })
    .first();
  if (await banner.isVisible()) await banner.click();
  const message = (text: string) =>
    page.locator("[data-chat-message]", { hasText: text }).last();
  await message("24h").locator("[data-message-footer]").waitFor();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  const close = async (file: string, boxes: Locator[]) => {
    let x = Infinity,
      y = Infinity,
      right = 0,
      bottom = 0;
    for (const box of boxes) {
      const b = await box.boundingBox();
      if (!b) continue;
      x = Math.min(x, b.x);
      y = Math.min(y, b.y);
      right = Math.max(right, b.x + b.width);
      bottom = Math.max(bottom, b.y + b.height);
    }
    await page.screenshot({
      path: join(out, file),
      clip: {
        x: x - 16,
        y: y - 16,
        width: right - x + 32,
        height: bottom - y + 32,
      },
    });
    shots.push(file);
  };
  await page.screenshot({ path: join(out, "footer-1440.png") });
  shots.push("footer-1440.png");
  await close("footer-done-crop.png", [message("Ajusta o contraste")]);
  const done = await message("Ajusta o contraste")
    .locator("[data-message-footer]")
    .allTextContents();
  const didIt = /did it|fez isso/.test(done.join(" "));
  // Its face, and "ended" on hover.
  const faces = (text: string) =>
    message(text).locator("[data-message-footer] button[aria-expanded]");
  if (await faces("Ajusta o contraste").count()) {
    await faces("Ajusta o contraste").hover();
    await page.locator('[role="tooltip"]').waitFor();
    await page.waitForTimeout(400);
    await close("footer-done-popover-crop.png", [
      message("Ajusta o contraste"),
      page.locator('[role="tooltip"]'),
    ]);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
  }
  await faces("24h").hover();
  await page.locator('[role="tooltip"]').waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, "footer-popover-1440.png") });
  shots.push("footer-popover-1440.png");
  await close("footer-popover-crop.png", [
    message("24h"),
    page.locator('[role="tooltip"]'),
  ]);
  const bar = message("24h").locator("[data-message-toolbar]");
  const barShows =
    (await bar.count()) > 0 &&
    (await bar.evaluate((el) => getComputedStyle(el).opacity)) !== "0";
  await context.close();
  if (didIt) throw new Error('footer: the "did it" line is under the message');
  if (barShows)
    throw new Error("footer: the hover bar shows under the open popover");
}

/** Optimistic send and reactions (--optimistic): the room's socket holds the `msg` commands of the page, so a sent
 *  message stays "enviando…", then fails on the request's timeout ("Não enviada"), then goes on "Tentar de novo". A
 *  held `react` shows the chip that moved before the room answered. At 1440 px and 390 px. */
async function optimisticScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  for (const width of [1440, 390]) {
    const phone = width === 390;
    const context = await browser.newContext({
      viewport: { width, height: phone ? 844 : 900 },
      ...(phone ? { isMobile: true, hasTouch: true } : {}),
    });
    let hold = false;
    const held: string[] = [];
    await context.routeWebSocket(
      (url) => url.pathname === `/ws/${room}`,
      (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((frame) => {
          const text = String(frame);
          let method = "";
          try {
            method = (JSON.parse(text) as { method?: string }).method ?? "";
          } catch {}
          if (hold && (method === "msg" || method === "react")) held.push(text);
          else server.send(frame);
        });
        server.onMessage((frame) => socket.send(frame));
      },
    );
    const page = await context.newPage();
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    const shot = async (file: string) => {
      await page.screenshot({
        path: join(out, `optimistic-${file}-${width}.png`),
      });
      shots.push(`optimistic-${file}-${width}.png`);
    };
    const box = page.locator("[data-composer] textarea:visible").first();
    const sendText = async (text: string) => {
      if (phone) await box.tap();
      else await box.click();
      await box.fill(text);
      if (phone)
        await page
          .locator('[data-composer] button[type="submit"]:visible')
          .tap();
      else await page.keyboard.press("Enter");
    };
    hold = true;
    const text = `Mensagem otimista em ${width} px`;
    await sendText(text);
    const row = page.locator("[data-outgoing]", { hasText: text });
    await row.waitFor();
    if ((await box.inputValue()) !== "")
      throw new Error("optimistic: the box did not empty at once");
    if ((await row.getAttribute("data-outgoing")) !== "sending")
      throw new Error("optimistic: the sent message is not dimmed as sending");
    await page.locator("[data-outgoing-status='sending']").waitFor();
    await page.waitForTimeout(500);
    await shot("1-sending");
    // No answer: the request's timeout (10 s) makes it "Não enviada".
    await page
      .locator("[data-outgoing='failed']", { hasText: text })
      .waitFor({ timeout: 20_000 });
    await shot("2-failed");
    hold = false;
    const retry = page.locator("[data-outgoing-retry]").first();
    if (phone) await retry.tap();
    else await retry.click();
    await page
      .locator("[data-chat-message]:not([data-outgoing])", { hasText: text })
      .waitFor();
    if (await page.locator("[data-outgoing]").count())
      throw new Error(
        "optimistic: the retried message did not replace the unsent row",
      );
    if (
      (await page.locator("[data-chat-message]", { hasText: text }).count()) !==
      1
    )
      throw new Error("optimistic: the retried message is in the chat twice");
    await page.waitForTimeout(600);
    await shot("3-retried");
    if (!phone) {
      // A reaction moves before the room answers (the socket holds it).
      const message = page.locator("[data-chat-message]", { hasText: text });
      // The pointer is still on the row from "Tentar de novo": it leaves and comes back, so the hover bar mounts.
      await page.mouse.move(5, 5);
      await message.hover();
      hold = true;
      await message.locator("[data-quick-react]").first().click();
      await page
        .locator("[data-message-reactions] button[aria-pressed='true']")
        .waitFor();
      await page.mouse.move(5, 5);
      await page.waitForTimeout(400);
      await shot("4-reaction-pending");
      hold = false;
    }
    await context.close();
  }
}

/** --enter: on a phone, Enter in the composer is a new line and the send button sends (Gimenes #7079). At 390 px
 *  (touch only) it types two lines with Enter between them: the run fails if Enter sent the text or did not make a
 *  new line. At 1440 px Enter still sends. */
async function enterScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await phone.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  const field = phone.locator("[data-composer] textarea:visible").first();
  await field.tap();
  await phone.keyboard.type("Primeira linha");
  await phone.keyboard.press("Enter");
  await phone.keyboard.type("Segunda linha");
  await phone.waitForTimeout(400);
  const value = await field.inputValue();
  if (value !== "Primeira linha\nSegunda linha")
    throw new Error(
      `enter: Enter on a phone sent the text or made no new line (${JSON.stringify(value)})`,
    );
  await phone.screenshot({ path: join(out, "enter-newline-390.png") });
  shots.push("enter-newline-390.png");
  await phone.locator('[data-composer] button[type="submit"]:visible').tap();
  await phone.waitForTimeout(1200);
  if ((await field.inputValue()) !== "")
    throw new Error("enter: the send button did not send");
  await phone.screenshot({ path: join(out, "enter-sent-390.png") });
  shots.push("enter-sent-390.png");
  await phone.close();
  const desk = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  const box = desk.locator("[data-composer] textarea:visible").first();
  await box.click();
  await desk.keyboard.type("Enter envia no computador");
  await desk.keyboard.press("Enter");
  await desk.waitForTimeout(1200);
  if ((await box.inputValue()) !== "")
    throw new Error("enter: Enter on a computer did not send");
  await desk.screenshot({ path: join(out, "enter-sent-1440.png") });
  shots.push("enter-sent-1440.png");
  await desk.close();
}

/**
 * "Novo comunicado" (--broadcast, shared/broadcast.ts). Three test colleagues on the test email's domain (Bia, Caio,
 * Dani), Bia and Caio in a room "Produto". At 1440 px and 390 px, light and dark: the + opens the create screen, the
 * room's chip and Dani (by the search) make the list, Caio is taken out ("Excluídos" with "Desfazer"), then the
 * message step with Feito and a due day. At 1440 px light it sends: the 5 s "Desfazer", then the broadcast's thread in
 * the smart Inbox. Then, as Bia, at each size and theme: the Inbox row ("Comunicado de …"), the DM's line with the
 * thread's card and its "Marcar como feito", and the thread with its card and "Marcar como feito"; after the click,
 * the thread with "Feito". As Dani, "Marcar como feito" on the DM's card (at 1440 px light), then the DM's card with
 * "feito" at each size and theme. As the sender, the DM with Bia: the card has no button. The run fails if the list
 * does not have the two people, Caio is not left out, the send does not reach Bia and Dani, the Inbox row is not a
 * broadcast's, the DM's line is not in Portuguese with the due day as the app writes it ("seg., 21/12"), the DM's card
 * has no button for its recipient or has one for the sender, or a card does not turn to Feito.
 */
async function broadcastScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const headers = (email?: string) => ({
    "content-type": "application/json",
    origin: base,
    ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
  });
  const call = async <T>(path: string, body?: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: headers(email),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as T;
  };
  const { email: owner } = (await me.clone().json()) as { email: string };
  const domain = owner.split("@")[1] ?? "example.test";
  const [bia, caio, dani] = ["bia", "caio", "dani"].map(
    (who) => `${who}@${domain}`,
  ) as [string, string, string];
  await call("/api/me", { name: "Ana Souza" });
  for (const [email, name] of [
    [bia, "Bia Lima"],
    [caio, "Caio Reis"],
    [dani, "Dani Melo"],
  ] as const)
    await call("/api/me", { name }, email);
  const { id: product } = await call<{ id: string }>("/api/books", {
    title: "Produto",
  });
  for (const email of [bia, caio]) {
    await call(`/api/books/${product}/members`, { email });
    await call(`/api/books/${product}/invite`, { yes: true }, email);
  }
  const combos = [
    [1440, "light"],
    [1440, "dark"],
    [390, "light"],
    [390, "dark"],
  ] as const;
  const open = async (width: number, scheme: "light" | "dark", as?: string) => {
    const phone = width === 390;
    const context = await browser.newContext({
      viewport: phone ? { width, height: 844 } : { width, height: 900 },
      isMobile: phone,
      hasTouch: phone,
      colorScheme: scheme,
      locale: "pt-BR",
    });
    if (as)
      await context.addCookies([
        { name: "dev_as", value: encodeURIComponent(as), url: base },
      ]);
    return { context, page: await context.newPage(), phone };
  };
  // A new account's first visit opens the welcome tour ("Bem-vindo ao deco.chat"), which covers the DM's thread card.
  const skipTour = async (page: Page) => {
    const skip = page.getByRole("button", { name: /^(Pular|Skip)$/ }).first();
    try {
      await skip.waitFor({ timeout: 3000 });
      await skip.click();
      await skip.waitFor({ state: "hidden" });
    } catch {}
  };

  // A preview row shows plain text: no Markdown marks (a broadcast's first line is bold).
  const plainPreviews = async (page: Page) => {
    const texts = await page
      .locator("[data-inbox-preview-text]")
      .allInnerTexts();
    assert.ok(
      texts.every((text) => !/\*\*|__/.test(text)),
      `broadcast: a preview shows Markdown: ${texts.join(" | ")}`,
    );
  };
  const shot = async (page: Page, file: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };

  // The sender: the create screen at each size and theme; the send once, at 1440 px light.
  for (const [width, scheme] of combos) {
    const { context, page, phone } = await open(width, scheme);
    const suffix = `${scheme}-${width}`;
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    await skipTour(page);
    const plus = page
      .locator(phone ? "[data-home-new]" : "[data-new-message]")
      .first();
    await plus.click();
    await page.locator("[data-new-broadcast]").click();
    const dialog = page.locator("[data-broadcast-composer]");
    await dialog.waitFor();
    await page.locator(`[data-broadcast-add-room="${product}"]`).click();
    await page.locator("#broadcast-to").fill("dani");
    await page.locator(`[data-broadcast-add-person="${dani}"]`).click();
    await page.locator(`[data-broadcast-recipient="${bia}"]`).waitFor();
    await page.locator(`[data-broadcast-recipient="${dani}"]`).waitFor();
    await page.locator(`[data-broadcast-exclude="${caio}"]`).click();
    await page.locator(`[data-broadcast-restore="${caio}"]`).waitFor();
    const listed = await page
      .locator("[data-broadcast-recipient]")
      .evaluateAll((rows) =>
        rows.map((row) => row.getAttribute("data-broadcast-recipient")),
      );
    assert.deepEqual(
      listed.sort(),
      [bia, dani].sort(),
      `broadcast: the list is ${listed.join(", ")}`,
    );
    assert.match(
      (await page.locator("[data-broadcast-count]").innerText()).trim(),
      /^2 pessoas$/,
    );
    await shot(page, `broadcast-audience-${suffix}.png`);
    await page.locator("[data-broadcast-next]").click();
    await page.locator("#broadcast-title").fill("Ligar o 2FA até sexta");
    await page
      .locator("#broadcast-body")
      .fill(
        "Todo mundo precisa ligar o 2FA no Google até sexta. O passo a passo está no doc da sala.",
      );
    await page.locator("[data-broadcast-due]").click();
    // The last day of the month on screen that the calendar allows.
    await page
      .locator("[data-bits-day]:not([data-disabled]):not([data-outside-month])")
      .last()
      .click();
    await shot(page, `broadcast-write-${suffix}.png`);
    if (width === 1440 && scheme === "light") {
      await page.locator("[data-broadcast-send]").click();
      await page.locator("[data-broadcast-undo]").waitFor();
      await shot(page, `broadcast-undo-${suffix}.png`);
      await page.locator("[data-broadcast-composer]").waitFor({
        state: "detached",
        timeout: 15_000,
      });
      await page
        .locator("[data-chat-message]", { hasText: "Ligar o 2FA até sexta" })
        .first()
        .waitFor({ timeout: 15_000 });
      await shot(page, `broadcast-sent-${suffix}.png`);
    }
    await context.close();
  }

  // The delivery runs on the sender's smart Inbox alarm: wait for Bia's thread.
  const { broadcasts } = await call<{ broadcasts: { id: string }[] }>(
    "/api/broadcasts",
  );
  const id = broadcasts[0]?.id;
  if (!id) throw new Error("broadcast: nothing was sent");
  type Target = { book_id: string; thread: string };
  let target: Target | null = null,
    daniTarget: Target | null = null;
  for (let i = 0; i < 40 && !(target && daniTarget); i++) {
    const detail = await call<{
      recipients: {
        email: string;
        book_id: string | null;
        thread: string | null;
      }[];
    }>(`/api/broadcasts/${id}`);
    const at = (email: string) => {
      const row = detail.recipients.find((r) => r.email === email);
      return row?.book_id && row.thread
        ? { book_id: row.book_id, thread: row.thread }
        : null;
    };
    target = at(bia);
    daniTarget = at(dani);
    if (!(target && daniTarget)) await Bun.sleep(500);
  }
  if (!target) throw new Error("broadcast: it never reached Bia");
  if (!daniTarget) throw new Error("broadcast: it never reached Dani");
  const { book_id: dm, thread } = target;
  // The DM's line: in Portuguese (nobody picked a language, so the team's default), with the due day as the app
  // writes it, not the ISO date.
  const dmLine = async (page: Page) => {
    const text = await page
      .locator("[data-chat-message]", { hasText: "Ligar o 2FA até sexta" })
      .first()
      .innerText();
    assert.match(text, /Comunicado: Ligar o 2FA até sexta/);
    assert.match(text, /Prazo: [a-zá]{3}\., \d{2}\/\d{2}/);
    assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}|Announcement|Due:/);
  };

  // The recipient (Bia): the Inbox row, the DM's line and the thread's card, then Feito.
  for (const [width, scheme] of combos) {
    const { context, page, phone } = await open(width, scheme, bia);
    const suffix = `${scheme}-${width}`;
    if (!phone) {
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      await skipTour(page);
      const row = page.locator(
        `[data-thread-inbox-row$="/${thread}"][data-inbox-waiting="broadcast"]`,
      );
      await row.first().waitFor({ timeout: 10_000 });
      await plainPreviews(page);
      await shot(page, `broadcast-inbox-${suffix}.png`);
    }
    await page.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
    await skipTour(page);
    await page.locator(`[data-thread-card="${thread}"]`).waitFor();
    await page.locator("[data-thread-card-broadcast]").first().waitFor();
    await page.locator(`[data-thread-card-done="${thread}"]`).waitFor();
    await dmLine(page);
    if (!phone) await plainPreviews(page);
    await shot(page, `broadcast-dm-${suffix}.png`);
    await page.locator(`[data-thread-card="${thread}"]`).click();
    await page.locator('[data-broadcast-card="open"]').waitFor();
    await page.locator("[data-broadcast-done-button]").waitFor();
    await shot(page, `broadcast-thread-${suffix}.png`);
    await context.close();
  }
  // The sender sees the DM's card while Bia's task is pending: no button.
  {
    const { context, page } = await open(1440, "light");
    await page.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
    await skipTour(page);
    await page.locator(`[data-thread-card="${thread}"]`).waitFor();
    assert.equal(
      await page.locator("[data-thread-card-done]").count(),
      0,
      "broadcast: the sender's DM card has the recipient's button",
    );
    await shot(page, "broadcast-dm-sender-light-1440.png");
    await context.close();
  }
  {
    const { context, page } = await open(1440, "light", bia);
    await page.goto(`${base}/b/${dm}?t=${thread}`, {
      waitUntil: "networkidle",
    });
    await skipTour(page);
    await page.locator("[data-broadcast-done-button]").click();
    await page
      .locator('[data-broadcast-card="done"]')
      .waitFor({ timeout: 10_000 });
    await context.close();
  }
  for (const [width, scheme] of combos) {
    const { context, page } = await open(width, scheme, bia);
    await page.goto(`${base}/b/${dm}?t=${thread}`, {
      waitUntil: "networkidle",
    });
    await skipTour(page);
    await page.locator('[data-broadcast-card="done"]').waitFor();
    // The thread's end names Bia, a person, not "Agent fez".
    assert.match(
      await page.locator("[data-chat-end]").innerText(),
      /Bia.* fez isso/,
    );
    await shot(page, `broadcast-done-${scheme}-${width}.png`);
    await context.close();
  }
  // Dani: "Marcar como feito" on the DM's card, without opening the thread. The card says "feito" at once.
  {
    const { context, page } = await open(1440, "light", dani);
    await page.goto(`${base}/b/${daniTarget.book_id}`, {
      waitUntil: "networkidle",
    });
    await skipTour(page);
    await page
      .locator(`[data-thread-card-done="${daniTarget.thread}"]`)
      .click();
    await page
      .locator(
        `[data-thread-card="${daniTarget.thread}"][data-thread-card-state="done"]`,
      )
      .waitFor({ timeout: 10_000 });
    await context.close();
  }
  for (const [width, scheme] of combos) {
    const { context, page } = await open(width, scheme, dani);
    await page.goto(`${base}/b/${daniTarget.book_id}`, {
      waitUntil: "networkidle",
    });
    await skipTour(page);
    const card = page.locator(`[data-thread-card="${daniTarget.thread}"]`);
    await card.and(page.locator('[data-thread-card-state="done"]')).waitFor();
    assert.match(await card.innerText(), /feito/);
    assert.equal(
      await page.locator("[data-thread-card-done]").count(),
      0,
      "broadcast: a done card still has its button",
    );
    await shot(page, `broadcast-dm-done-${scheme}-${width}.png`);
    await context.close();
  }
  const after = await call<{ recipients: { email: string; status: string }[] }>(
    `/api/broadcasts/${id}`,
  );
  for (const [email, name] of [
    [bia, "Bia"],
    [dani, "Dani"],
  ] as const)
    assert.equal(
      after.recipients.find((r) => r.email === email)?.status,
      "done",
      `broadcast: ${name}'s Feito did not reach the sender's list`,
    );
}

/**
 * The sender's tracking of a broadcast (--broadcast-tracking, shared/broadcast.ts). Three test colleagues on the test
 * email's domain (Bia, Caio, Dani; Bia and Caio in a room "Produto"). The broadcast goes by the API; then Bia replies in
 * her thread, Caio marks his done, Dani does nothing. At 1440 px and 390 px, light and dark: the tracking card in the
 * sender's smart Inbox (1 feito, 2 pendentes), and "Ver todos" on Pendentes, Feitos and Com resposta. At 1440 px light:
 * "Dispensar" Dani (with "Desfazer"), "Lembrar pendentes" after the click, the "Encerrar" confirm, and "Comunicado
 * para a sala" from the room's menu with the room's chip in the create screen. The run fails if the card's counts or
 * a filter's people are wrong, the reminder does not say when it works again, or the room's chip is not in the draft.
 */
async function broadcastTrackingScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const headers = (email?: string) => ({
    "content-type": "application/json",
    origin: base,
    ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
  });
  const call = async <T>(path: string, body?: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: headers(email),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as T;
  };
  const { email: owner } = (await me.clone().json()) as { email: string };
  const domain = owner.split("@")[1] ?? "example.test";
  const [bia, caio, dani] = ["bia", "caio", "dani"].map(
    (who) => `${who}@${domain}`,
  ) as [string, string, string];
  await call("/api/me", { name: "Ana Souza" });
  for (const [email, name] of [
    [bia, "Bia Lima"],
    [caio, "Caio Reis"],
    [dani, "Dani Melo"],
  ] as const)
    await call("/api/me", { name }, email);
  const { id: product } = await call<{ id: string }>("/api/books", {
    title: "Produto",
  });
  for (const email of [bia, caio]) {
    await call(`/api/books/${product}/members`, { email });
    await call(`/api/books/${product}/invite`, { yes: true }, email);
  }
  const due = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const { id } = await call<{ id: string }>("/api/broadcasts", {
    client_id: crypto.randomUUID(),
    title: "Ligar o 2FA até sexta",
    body: "Todo mundo precisa ligar o 2FA no Google até sexta. O passo a passo está no doc da sala.",
    mode: "done",
    due,
    audience: { people: [bia, caio, dani] },
  });
  type Detail = {
    broadcast: { tracker: { book_id: string; thread: string } | null };
    recipients: {
      email: string;
      status: string;
      book_id: string | null;
      thread: string | null;
    }[];
  };
  let detail: Detail | null = null;
  for (let i = 0; i < 40; i++) {
    detail = await call<Detail>(`/api/broadcasts/${id}`);
    if (
      detail.broadcast.tracker &&
      detail.recipients.every((r) => r.book_id && r.thread)
    )
      break;
    await Bun.sleep(500);
  }
  const tracker = detail?.broadcast.tracker;
  if (!tracker || !detail?.recipients.every((r) => r.thread))
    throw new Error("broadcast-tracking: the delivery did not finish");
  const of = (email: string) =>
    detail!.recipients.find((r) => r.email === email)!;
  const open = async (width: number, scheme: "light" | "dark", as?: string) => {
    const phone = width === 390;
    const context = await browser.newContext({
      viewport: phone ? { width, height: 844 } : { width, height: 900 },
      isMobile: phone,
      hasTouch: phone,
      colorScheme: scheme,
      locale: "pt-BR",
    });
    if (as)
      await context.addCookies([
        { name: "dev_as", value: encodeURIComponent(as), url: base },
      ]);
    return { context, page: await context.newPage() };
  };
  // Bia replies, Caio marks it done (each in their own thread, as themselves).
  for (const [email, command] of [
    [
      bia,
      {
        t: "msg",
        thread: of(bia).thread,
        text: "Liguei, mas o app pede outro código. Pode ajudar?",
        client_id: crypto.randomUUID(),
      },
    ],
    [caio, { t: "epic.status", id: of(caio).thread, status: "done" }],
  ] as const) {
    const { context, page } = await open(1440, "light", email);
    const dm = of(email).book_id!;
    await page.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
    await commands(page, dm, [command]);
    await context.close();
  }
  const shot = async (page: Page, file: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  // "Encerrar" keeps its line (the card's: with "Ver todos"; the panel's: with "Lembrar"), and "Lembrete enviado. De
  // novo …" goes under the buttons.
  const closeInLine = async (scope: Locator, anchor: string, where: string) => {
    const [mate, close, next] = await Promise.all([
      scope.locator(anchor).first().boundingBox(),
      scope.locator("[data-broadcast-close]").first().boundingBox(),
      scope.locator("[data-broadcast-nudge-next]").first().boundingBox(),
    ]);
    const mid = (box: { y: number; height: number }) => box.y + box.height / 2;
    assert.ok(
      mate && close && Math.abs(mid(mate) - mid(close)) < 4,
      `broadcast-tracking: "Encerrar" left its line in the ${where}`,
    );
    assert.ok(
      next && next.y >= close.y + close.height - 1,
      `broadcast-tracking: the reminder's line is not under the buttons in the ${where}`,
    );
  };
  const people = (page: Page) =>
    page
      .locator("[data-broadcast-person]")
      .evaluateAll((rows) =>
        rows.map((row) => row.getAttribute("data-broadcast-person")).sort(),
      );
  const combos = [
    [1440, "light"],
    [1440, "dark"],
    [390, "light"],
    [390, "dark"],
  ] as const;
  const trackUrl = `${base}/b/${tracker.book_id}?t=${encodeURIComponent(tracker.thread)}`;
  for (const [width, scheme] of combos) {
    const { context, page } = await open(width, scheme);
    const suffix = `${scheme}-${width}`;
    await page.goto(trackUrl, { waitUntil: "networkidle" });
    // The card changes on the smart Inbox's alarm, 2 s after the last change.
    await page
      .locator("[data-broadcast-counts]", { hasText: "1 feito · 2 pendentes" })
      .first()
      .waitFor({ timeout: 20_000 });
    await shot(page, `broadcast-track-card-${suffix}.png`);
    await page.locator("[data-broadcast-all]").first().click();
    await page.locator("[data-broadcast-panel]").waitFor();
    await page.locator("[data-broadcast-person]").first().waitFor();
    assert.deepEqual(await people(page), [bia, dani].sort());
    await shot(page, `broadcast-track-pending-${suffix}.png`);
    await page.locator('[data-broadcast-filter="done"]').click();
    assert.deepEqual(await people(page), [caio]);
    await shot(page, `broadcast-track-done-${suffix}.png`);
    await page.locator('[data-broadcast-filter="replied"]').click();
    assert.deepEqual(await people(page), [bia]);
    await page.locator("[data-broadcast-reply]").first().waitFor();
    await shot(page, `broadcast-track-replied-${suffix}.png`);
    await context.close();
  }
  {
    const { context, page } = await open(1440, "light");
    const suffix = "light-1440";
    await page.goto(trackUrl, { waitUntil: "networkidle" });
    await page.locator("[data-broadcast-all]").first().click();
    await page.locator(`[data-broadcast-dismiss="${dani}"]`).click();
    await page.locator("[data-broadcast-dismiss-undo]").waitFor();
    // The reminder counts only who is still pending: Bia (Caio is done, Dani is out).
    assert.match(
      await page
        .locator("[data-broadcast-panel] [data-broadcast-nudge]")
        .innerText(),
      /Lembrar 1 pendente$/,
    );
    await shot(page, `broadcast-track-dismissed-${suffix}.png`);
    await page.locator("[data-broadcast-dismiss-undo]").click();
    await page
      .locator(
        `[data-broadcast-person="${dani}"][data-broadcast-status="pending"]`,
      )
      .waitFor();
    await page.locator("[data-broadcast-panel] [data-broadcast-nudge]").click();
    await page
      .locator("[data-broadcast-panel] [data-broadcast-nudge-next]")
      .waitFor({ timeout: 10_000 });
    await closeInLine(
      page.locator("[data-broadcast-panel]"),
      "[data-broadcast-nudge]",
      "panel",
    );
    await shot(page, `broadcast-track-nudged-${suffix}.png`);
    await page.keyboard.press("Escape");
    await page.locator("[data-broadcast-panel]").waitFor({ state: "detached" });
    const card = page.locator("[data-broadcast-track]").first();
    await card.locator("[data-broadcast-nudge-next]").waitFor();
    await closeInLine(card, "[data-broadcast-all]", "card");
    await card.scrollIntoViewIfNeeded();
    await shot(page, `broadcast-track-nudged-card-${suffix}.png`);
    await page.locator("[data-broadcast-close]").first().click();
    await page.getByRole("alertdialog").waitFor();
    await shot(page, `broadcast-track-close-${suffix}.png`);
    await page.keyboard.press("Escape");
    // "Comunicado para a sala": the room's menu opens the create screen with its chip.
    await page.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
    await page
      .locator(`[data-room-id="${product}"]`)
      .first()
      .click({ button: "right" });
    await page.locator(`[data-room-menu="${product}"]`).waitFor();
    await shot(page, `broadcast-track-room-menu-${suffix}.png`);
    await page.locator("[data-room-menu-broadcast]").click();
    await page.locator("[data-broadcast-composer]").waitFor();
    await page.locator(`[data-broadcast-recipient="${bia}"]`).waitFor();
    assert.match(
      await page.locator("[data-broadcast-chips]").innerText(),
      /Produto/,
    );
    await shot(page, `broadcast-track-room-compose-${suffix}.png`);
    await context.close();
  }
  // At 390 px, after the reminder: the card and "Ver todos" keep "Encerrar" on the buttons' line.
  {
    const { context, page } = await open(390, "light");
    const suffix = "light-390";
    await page.goto(trackUrl, { waitUntil: "networkidle" });
    const card = page.locator("[data-broadcast-track]").first();
    await card.locator("[data-broadcast-nudge-next]").waitFor();
    await closeInLine(card, "[data-broadcast-all]", "card at 390 px");
    await card.scrollIntoViewIfNeeded();
    await shot(page, `broadcast-track-nudged-card-${suffix}.png`);
    await card.locator("[data-broadcast-all]").click();
    await page.locator("[data-broadcast-person]").first().waitFor();
    await closeInLine(
      page.locator("[data-broadcast-panel]"),
      "[data-broadcast-nudge]",
      "panel at 390 px",
    );
    await shot(page, `broadcast-track-nudged-${suffix}.png`);
    await context.close();
  }
}

/** --mention-search: the @ list finds a piece of a handle, name or email, accents and case ignored, best match first.
 *  A test room with four test members (one whose name is only "Lucas" and whose handle is `lucasferreira`), and a
 *  test colleague of the same domain outside the room (`lucianaprado`, "Convidar"). At 1440 px it types `@ferr` (a
 *  piece of the handle only), `@luc` (a handle start, a name word, a piece of a handle) and `@joao` (the name is
 *  "João Teste") and saves the list each time, then `@luc` again in dark. The run fails if a list does not have the
 *  expected row first, or if for `@luc` the colleague outside the room (a handle start) is not above "Ana Lúcia" (a
 *  name word) in the room. */
async function mentionSearchScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const domain =
    (
      (await (await fetch(`${base}/api/me`)).json()) as { email: string }
    ).email.split("@")[1] ?? "";
  const people = [
    ["m.silva", "Marlúcio", "marlucio"],
    ["ana.lucia", "Ana Lúcia", "analucia"],
    ["joao", "João Teste", "joaoteste"],
    ["lucas", "Lucas", "lucasferreira"],
  ] as const;
  const made = await fetch(`${base}/api/books`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({ title: "Sala de menções" }),
  });
  if (!made.ok) throw new Error(`create room: ${made.status}`);
  const { id } = (await made.json()) as { id: string };
  for (const [local, person, handle] of people) {
    const email = `${local}@${domain}`;
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT INTO users (email, name, handle) VALUES ('${email}', '${person}', '${handle}') ON CONFLICT(email) DO UPDATE SET name = excluded.name, handle = excluded.handle`}`.quiet();
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO members (book_id, email) VALUES ('${id}', '${email}')`}`.quiet();
  }
  // A colleague of the same domain who is not in the room: ranked with the room's people (a handle start, 1).
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT INTO users (email, name, handle) VALUES ('luciana.prado@${domain}', 'Luciana Prado', 'lucianaprado') ON CONFLICT(email) DO UPDATE SET name = excluded.name, handle = excluded.handle`}`.quiet();
  const desk = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await desk.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
  const editor = desk.locator("[contenteditable], textarea").last();
  for (const [typed, first, file] of [
    ["@ferr", "@lucasferreira", "mention-search-handle-piece-1440.png"],
    ["@luc", "@lucasferreira", "mention-search-ranked-1440.png"],
    ["@joao", "João Teste", "mention-search-accent-1440.png"],
  ] as const) {
    await editor.fill("");
    await editor.click();
    await desk.keyboard.type(typed);
    const rows = desk.locator('[role="listbox"]:visible [role="option"]');
    await rows.first().waitFor();
    const top = await rows.first().innerText();
    if (!top.includes(first))
      throw new Error(
        `mention-search: ${typed} lists ${JSON.stringify(await rows.allInnerTexts())}, not ${first} first`,
      );
    if (typed === "@luc") {
      const texts = await rows.allInnerTexts();
      const outside = texts.findIndex((text) => text.includes("Luciana Prado"));
      const word = texts.findIndex((text) => text.includes("Ana Lúcia"));
      if (outside < 0 || word < 0 || outside > word)
        throw new Error(
          `mention-search: @luc lists ${JSON.stringify(texts)}, not Luciana Prado (outside the room) above Ana Lúcia`,
        );
    }
    await desk.waitForTimeout(300);
    await desk.screenshot({ path: join(out, file) });
    shots.push(file);
  }
  await editor.fill("");
  await desk.emulateMedia({ colorScheme: "dark" });
  await editor.click();
  await desk.keyboard.type("@luc");
  await desk
    .locator('[role="listbox"]:visible [role="option"]')
    .first()
    .waitFor();
  await desk.waitForTimeout(300);
  await desk.screenshot({
    path: join(out, "mention-search-ranked-dark-1440.png"),
  });
  shots.push("mention-search-ranked-dark-1440.png");
  await editor.fill("");
  await desk.close();
}

/** --longmd: a text over 4000 characters goes as a .md file (Cecilia). At 1440 px and 390 px it fills the composer
 *  with a long text and saves the line "Vai como arquivo .md" under the box, then sends it and saves the message with
 *  `mensagem.md` and no text. Then the same in English (`message.md`). The run fails if the line does not show, if
 *  it shows for a text of 4000, or if the message has no file or has text. */
async function longMdScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const paragraph =
    "Este é um texto longo de teste para a sala. Ele tem várias linhas e passa do limite de uma mensagem.";
  const text = `# Notas da reunião\n\n${Array.from(
    { length: 45 },
    (_, i) => `- ${i + 1}. ${paragraph}`,
  ).join("\n")}`;
  if (text.length <= 4000) throw new Error("longmd: the test text is short");
  for (const [lang, width, file] of [
    ["pt", 1440, "mensagem.md"],
    ["pt", 390, "mensagem.md"],
    ["en", 1440, "message.md"],
  ] as const) {
    const page = await browser.newPage({
      viewport: { width, height: width > 400 ? 900 : 844 },
      ...(width < 400 ? { isMobile: true, hasTouch: true } : {}),
      locale: lang === "en" ? "en-US" : "pt-BR",
    });
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    const box = page.locator("[data-composer] textarea:visible").first();
    const hint = page.locator("[data-composer-as-file]");
    await box.fill("x".repeat(4000));
    await page.waitForTimeout(200);
    if (await hint.count())
      throw new Error("longmd: the line shows for a text of 4000");
    await box.fill(text);
    await hint.waitFor();
    await page.waitForTimeout(300);
    const tag = `${lang}-${width}`;
    const sent = page.locator("[data-chat-message]", { hasText: file });
    const before = await sent.count();
    await page.screenshot({ path: join(out, `longmd-hint-${tag}.png`) });
    shots.push(`longmd-hint-${tag}.png`);
    if (width < 400)
      await page.locator('[data-composer] button[type="submit"]:visible').tap();
    else {
      await box.click();
      await page.keyboard.press("Enter");
    }
    await sent.nth(before).waitFor({ timeout: 15_000 });
    if ((await box.inputValue()) !== "")
      throw new Error("longmd: the box did not empty");
    if ((await sent.nth(before).innerText()).includes("Notas da reunião"))
      throw new Error("longmd: the message has the text");
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(out, `longmd-sent-${tag}.png`) });
    shots.push(`longmd-sent-${tag}.png`);
    await page.close();
  }
}

async function tweetScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  // A public post on X with a video: the card under the message must show it and play it here (Viktor #7119).
  const post = "https://x.com/SpaceX/status/2081103113054802105";
  // The browser of Playwright has no H.264, so the video plays only in Google Chrome. Without it, the run checks the
  // card and the video's frame, not the play.
  const chrome = await chromium.launch({ channel: "chrome" }).catch(() => null);
  if (!chrome)
    console.log("tweet: no Google Chrome, so the play is not checked");
  const desk = await (chrome ?? browser).newPage({
    viewport: { width: 1440, height: 900 },
  });
  // X refuses its videos to a Referer on http or with a path. In production the browser sends only the origin,
  // https://chat.decocms.com/, which X accepts. This page is on http://127.0.0.1, and Playwright cannot change the
  // headers of a video's requests, so here the page sends no Referer (X accepts that too).
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await desk.evaluate(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.prepend(meta);
  });
  const box = desk.locator("[data-composer] textarea:visible").first();
  await box.click();
  await desk.keyboard.type(`Olha esse vídeo ${post}`);
  await desk.keyboard.press("Enter");
  const card = desk.locator("[data-tweet-card]").last();
  await card.waitFor({ timeout: 15000 });
  const video = card.locator("[data-tweet-video=video]");
  if (!(await video.count())) throw new Error("tweet: the card has no video");
  await card.scrollIntoViewIfNeeded();
  await desk.waitForTimeout(1500);
  await desk.screenshot({ path: join(out, "tweet-card-1440.png") });
  shots.push("tweet-card-1440.png");
  if (chrome) {
    // The play button of the browser's controls, at the bottom left of the video.
    const frame = await video.boundingBox();
    if (!frame) throw new Error("tweet: the video has no box");
    await desk.mouse.click(frame.x + 24, frame.y + frame.height - 48);
    const played = await video
      .evaluate(
        (v: HTMLVideoElement) =>
          new Promise<boolean>((done) => {
            const check = () => !v.paused && v.currentTime > 1;
            const timer = setInterval(() => {
              if (check()) {
                clearInterval(timer);
                done(true);
              }
            }, 250);
            setTimeout(() => {
              clearInterval(timer);
              done(check());
            }, 15000);
          }),
      )
      .catch(() => false);
    if (!played)
      throw new Error(
        `tweet: the video did not play in the card (${await video.evaluate(
          (v: HTMLVideoElement) =>
            JSON.stringify({
              paused: v.paused,
              time: v.currentTime,
              ready: v.readyState,
              network: v.networkState,
              error: v.error?.message ?? null,
              code: v.error?.code ?? null,
              src: v.currentSrc || v.getAttribute("src"),
            }),
        )})`,
      );
    await desk.screenshot({ path: join(out, "tweet-playing-1440.png") });
    shots.push("tweet-playing-1440.png");
  }
  await desk.close();
  const phone = await (chrome ?? browser).newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await phone.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  const small = phone.locator("[data-tweet-card]").last();
  await small.waitFor({ timeout: 15000 });
  await small.scrollIntoViewIfNeeded();
  await phone.waitForTimeout(1500);
  const wide = await phone.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  if (wide) throw new Error("tweet: the card makes the phone scroll sideways");
  await phone.screenshot({ path: join(out, "tweet-card-390.png") });
  shots.push("tweet-card-390.png");
  await phone.close();
  await chrome?.close();
}

async function holdMusicScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  // Alone in a call, deco.records plays (Viktor #7314). The real call needs the SFU, so this opens the call's
  // gallery fixture alone (n=1) with each state of the hold music: waiting, playing, blocked by the browser, off.
  await $`bun run build:gallery`.quiet();
  const gallery = await serveBuiltGallery("dist-gallery");
  try {
    const shot = async (
      mode: string,
      width: number,
      height: number,
      phone: boolean,
    ) => {
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
      });
      const page = await context.newPage();
      // decocms.com serves its music with Cross-Origin-Resource-Policy: same-site, which chat.decocms.com is and
      // this local server is not: the screenshot takes the cover without that header.
      await page.route("https://www.decocms.com/music/**", async (route) => {
        const res = await fetch(route.request().url());
        await route.fulfill({
          status: res.status,
          contentType: res.headers.get("content-type") ?? undefined,
          body: Buffer.from(await res.arrayBuffer()),
        });
      });
      await page.goto(
        `${gallery.base}${galleryPath}?probe=call&n=1&music=${mode}${phone ? "&phone=1" : ""}`,
        { waitUntil: "networkidle" },
      );
      const card = page.locator(`[data-hold-music="${mode}"]`);
      await card.waitFor();
      if (mode === "playing") {
        await page.locator("[data-hold-music-bars]").waitFor();
        await page.locator("[data-hold-music-title]").waitFor();
        await page.locator("[data-hold-music-skip]").waitFor();
        if (!phone)
          await page
            .locator("[data-fixture-panel] [data-hold-music-panel]")
            .waitFor();
        // The cover loads from decocms.com.
        await page.waitForFunction(() =>
          [...document.querySelectorAll("[data-hold-music] img")].every(
            (img) => (img as HTMLImageElement).naturalWidth > 0,
          ),
        );
      }
      await page.waitForTimeout(600);
      const name = `hold-music-${mode}-${width}.png`;
      await page.screenshot({ path: join(out, name) });
      shots.push(name);
      // Off from the card: the card says so and offers to turn it on.
      if (mode === "playing" && !phone) {
        await page.locator("[data-hold-music-off]").click();
        await page.locator('[data-hold-music="off"]').waitFor();
      }
      await context.close();
    };
    for (const mode of ["playing", "waiting", "blocked", "off"])
      await shot(mode, 1440, 900, false);
    await shot("playing", 390, 844, true);
  } finally {
    gallery.server.stop(true);
  }
}

/** --callnotes: the call's own lines (shared/call.ts isCallNote) as the recorder posts them, through its routes with
 *  RECORDER_SECRET (from .dev.vars): a transcript line whose speaker is not one person of the call, the recording's
 *  time notice, the recording's summary with its link, and a failed recording. 1440 px and 390 px. The run fails if a
 *  line shows @vibe's name or cube, or does not show as the call's ("Call" and a phone). */
async function callNotesScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const secret =
    process.env.RECORDER_SECRET ??
    /^RECORDER_SECRET=(.*)$/m
      .exec(
        await Bun.file(".dev.vars")
          .text()
          .catch(() => ""),
      )?.[1]
      ?.trim();
  if (!secret) throw new Error("callnotes: set RECORDER_SECRET in .dev.vars");
  const made = await fetch(`${base}/api/books`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({ title: "Sala de teste" }),
  });
  const { id } = (await made.json()) as { id: string };
  const recorder = (path: string, body: unknown) =>
    fetch(`${base}/api/calls/${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${secret}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }).then((res) => {
      if (!res.ok) throw new Error(`callnotes: ${path} answered ${res.status}`);
    });
  await recorder("live", {
    room: id,
    lines: [{ name: "Visitante", text: "Dá pra compartilhar a tela de novo?" }],
  });
  await recorder("live", { room: id, notice: 40 });
  await recorder("recorded", {
    room: id,
    url: "https://grain.com/share/recording/test-0001",
    minutes: 42,
    people: ["Pessoa 1", "Pessoa 2"],
  });
  await recorder("recorded", { room: id, error: "start" });
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    const page = await browser.newPage({
      viewport: { width, height },
      locale: "pt-BR",
    });
    await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
    const notes = page.locator(
      "[data-chat-message]:has([data-call-note-avatar])",
    );
    await notes.first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(400);
    const file = `callnotes-${width}.png`;
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
    const chat = (await page.locator("[data-chat-row]").allTextContents()).join(
      "\n",
    );
    if (
      chat.includes("@chat") ||
      (await page.locator('[data-chat-row] [data-avatar="chat"]').count())
    )
      throw new Error("callnotes: a call line shows as chat");
    const authors = await page
      .locator("[data-chat-row] [data-message-author]")
      .allTextContents();
    if (!authors.length || authors.some((a) => a !== "Call"))
      throw new Error(`callnotes: authors ${JSON.stringify(authors)}`);
    if (!chat.includes("grain.com/share/recording/test-0001"))
      throw new Error("callnotes: the summary has no recording link");
    await page.close();
  }
}

/** --tilde: an agent writes one `~` as "about" and `~~` to strike text. Only `~~text~~` is struck (marked's GFM
 *  rule also took one `~`, and struck the text between two "about" signs). 1440 px. The run fails if the "about"
 *  message has a struck word, or if `~~text~~` is not struck. */
async function tildeScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await tool("create_room", {
    title: "Sala de teste",
  })) as { room_id: string };
  await tool.switchOn(room_id);
  const about =
    "Dez até agora: US$1,3k. Sem ele, o ritmo de dez é ~US$9,7k. A long tail cabe na RI, mas economiza ~US$0–200/mês. Eu venderia a RI (~US$6,7k restantes).";
  await tool("post", { room_id, text: about });
  await tool("post", {
    room_id,
    text: "O plano ~~A~~ saiu; ~~o cluster novo~~ também. Fica o B, ~2 dias.",
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
  const rows = page.locator("[data-chat-row]");
  await rows.last().waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, "tilde-1440.png") });
  shots.push("tilde-1440.png");
  const struck = await page.locator("[data-chat-row] del").allTextContents();
  if (struck.join("|") !== "A|o cluster novo")
    throw new Error(`tilde: struck ${JSON.stringify(struck)}`);
  await page.close();
}

/** --msgref: an agent names an earlier message as a bare `#m<id>`, next to a pull request number. 1440 px and 390 px.
 *  The run fails if `#m<id>` is not one message link with the author and the start of the text as its tooltip, if the
 *  bare `#<number>` is a link, or if a click does not go to the message. */
async function messageReferenceScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await tool("create_room", {
    title: "Sala de teste",
  })) as { room_id: string };
  await tool.switchOn(room_id);
  const first = "Os botões novos ficam acima do formulário.";
  await tool("post", { room_id, text: first });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
  const target = page.locator("[data-chat-message]", { hasText: first });
  await target.first().waitFor({ timeout: 10000 });
  const id = await target.first().getAttribute("data-chat-message");
  await tool("post", {
    room_id,
    text: `Como em #m${id}: o PR #1324 muda só o texto dos botões.`,
  });
  const check = async (view: Page, label: string) => {
    const row = view.locator("[data-chat-message]", { hasText: "#1324" });
    await row.first().waitFor({ timeout: 10000 });
    const links = row.first().locator("a");
    const found = await links.evaluateAll((all) =>
      all.map((a) => [
        a.getAttribute("data-rich-link"),
        a.textContent?.trim(),
        a.getAttribute("title"),
      ]),
    );
    if (
      found.length !== 1 ||
      found[0]![0] !== "message" ||
      found[0]![1] !== `#m${id}` ||
      !found[0]![2]?.endsWith(`: ${first}`)
    )
      throw new Error(`msgref ${label}: links ${JSON.stringify(found)}`);
    return links.first();
  };
  const link = await check(page, "1440");
  await link.hover();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, "msgref-1440.png") });
  shots.push("msgref-1440.png");
  await link.click();
  await page.waitForURL((url) => url.hash === `#m${id}`, { timeout: 5000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(out, "msgref-clicked-1440.png") });
  shots.push("msgref-clicked-1440.png");
  await page.close();
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "en-US",
  });
  await phone.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
  await check(phone, "390");
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: join(out, "msgref-390.png") });
  shots.push("msgref-390.png");
  await phone.close();
}

/** --threadlink: a test agent opens a thread and names it in main as `[title](#e<id>)`, the form start_thread hands
 *  it, at 1440 px in Portuguese and 390 px in English, light and dark at 1440 px. The run fails if the link is not the
 *  thread's chip (its title, not a plain link) or if a click does not open the thread. `--before` takes the same
 *  screens without the checks. */
async function threadLinkScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await tool("create_room", {
    title: "Sala de teste",
  })) as { room_id: string };
  await tool.switchOn(room_id);
  const { epic_id } = (await tool("start_thread", {
    room_id,
    title: "Vitrine de verão",
    why: "O banner e a vitrine da coleção de verão.",
  })) as { epic_id: string };
  const said = "para o banner da home.";
  await tool("post", {
    room_id,
    text: `Abri [Vitrine de verão](#e${epic_id}) ${said}`,
  });
  const before = flag("before");
  const shoot = async (
    width: number,
    height: number,
    locale: string,
    scheme: "light" | "dark",
  ) => {
    const page = await browser.newPage({
      viewport: { width, height },
      locale,
      colorScheme: scheme,
      ...(width < 768 ? { isMobile: true, hasTouch: true } : {}),
    });
    await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    const row = page.locator("[data-chat-message]", { hasText: said });
    await row.first().waitFor({ timeout: 10000 });
    const chip = row.first().locator('a[data-app-link="thread"]');
    if (!before) {
      await chip.waitFor({ timeout: 5000 });
      const text = (await chip.textContent()) ?? "";
      if (!text.includes("Vitrine de verão"))
        throw new Error(`threadlink ${width}: chip ${JSON.stringify(text)}`);
    }
    await page.waitForTimeout(400);
    const file = `threadlink${before ? "-before" : ""}-${width}-${scheme}.png`;
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
    return { page, chip };
  };
  const { page, chip } = await shoot(1440, 900, "pt-BR", "light");
  if (!before) {
    await chip.click();
    await page.waitForURL((url) => url.searchParams.get("t") === epic_id, {
      timeout: 5000,
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(out, "threadlink-clicked-1440.png") });
    shots.push("threadlink-clicked-1440.png");
  }
  await page.close();
  await (await shoot(1440, 900, "pt-BR", "dark")).page.close();
  await (await shoot(390, 844, "en-US", "light")).page.close();
}

/** --moved: a test agent moves a message from main into a thread (move_message). Main keeps a quiet line that names
 *  the agent and the thread, with "ver mensagem". 1440 px. The run fails if the line or its link is missing, or if the
 *  link does not open the thread with the message. */
async function movedScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await tool("create_room", {
    title: "Sala de teste",
  })) as { room_id: string };
  await tool.switchOn(room_id);
  const { epic_id } = (await tool("start_thread", {
    room_id,
    title: "Cupom de Black Friday",
    why: "O cupom e o banner da Black Friday.",
  })) as { epic_id: string };
  const text = "Também precisa de um banner no topo da home.";
  const { id } = (await tool("post", { room_id, text })) as { id: number };
  await tool("move_message", { room_id, message_id: id, thread: epic_id });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
  const link = page.locator(`[data-moved-message="${id}"]`);
  await link.waitFor({ timeout: 10000 });
  const line =
    (await page.locator("[data-presence-line]").last().textContent()) ?? "";
  if (!line.includes("moveu uma mensagem para “Cupom de Black Friday”"))
    throw new Error(`moved: line ${JSON.stringify(line)}`);
  await page.screenshot({ path: join(out, "moved-1440.png") });
  shots.push("moved-1440.png");
  await link.click();
  await page
    .locator("[data-chat-message]", { hasText: text })
    .first()
    .waitFor({ timeout: 5000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(out, "moved-clicked-1440.png") });
  shots.push("moved-clicked-1440.png");
  await page.close();
}

/** --agentgroups: two agents of one person post in a row, each twice (like @lek and @averdrian). They share the
 *  author, so the chat drew one group under the first agent's name. Each agent must start its own group with its own
 *  name. 1440 px and 390 px. The run fails if the rows do not group as A, A, B, B, or if the two heads have one name. */
async function agentGroupsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const first = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await first("create_room", {
    title: "Dois agents",
  })) as { room_id: string };
  await first.switchOn(room_id);
  const second = await connectTestAgent(email, "Claude Code (test 2)");
  await second.switchOn(room_id);
  await first("post", { room_id, text: "Li o PR. O teste novo passa." });
  await first("post", { room_id, text: "Falta só a screen." });
  await second("post", { room_id, text: "Eu tiro a screen agora." });
  await second("post", { room_id, text: "Pronto: está no PR." });
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    const page = await browser.newPage({
      viewport: { width, height },
      locale: "pt-BR",
      ...(width < 768 ? { isMobile: true, hasTouch: true } : {}),
    });
    await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    const rows = page.locator("[data-chat-row]");
    await rows.nth(3).waitFor({ timeout: 10000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, `agentgroups-${width}.png`) });
    shots.push(`agentgroups-${width}.png`);
    const continuous = await page
      .locator(
        "[data-chat-row] [data-continuous], [data-chat-row][data-continuous]",
      )
      .count();
    const heads = await page
      .locator("[data-chat-row] [data-message-head] > span:first-child")
      .allTextContents();
    if (continuous !== 2 || heads.length !== 2 || heads[0] === heads[1])
      throw new Error(
        `agentgroups ${width}: ${continuous} continued rows, heads ${JSON.stringify(heads)}`,
      );
    await page.close();
  }
}

/** --agent-usage: the plan usage of your agent's account (shared/subscriptionUsage.ts) on its card, the popover a
 *  click on its avatar opens, and not under its row in "Seus agents". A test agent of the test email posts in a new
 *  room; the room's agents answer is faked with a usage on its row (`mine[].usage`: a fake account dev@example.com on
 *  Max 5x, 42% of the 5 hours, 17% of the week, and 31% of the context window). At 1440 px (Portuguese) it saves
 *  "Seus agents" open; at 1440 px and 390 px (English) the card, with a close-up of the card. The run fails if the
 *  card has no account line under the kind (or has it in the "Usage" section), no "Usage" section with both meters,
 *  no "Context" section after it with 31%, or a row of "Seus agents" shows usage (`--before` takes the same screens
 *  without the checks). Then, at each size, in light and dark, a close-up of the card for each state of the pace:
 *  what will be left, on pace, what will run out, and no projection. The run fails if a card has another state. */
async function agentUsageScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const before = flag("before");
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const agent = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await agent("create_room", {
    title: "Uso do plano",
  })) as { room_id: string };
  await agent.switchOn(room_id);
  await agent("post", { room_id, text: "Terminei o PR. Os testes passam." });
  for (const [width, height, locale, tag] of [
    [1440, 900, "pt-BR", "1440"],
    [390, 844, "en-US", "390"],
  ] as const) {
    const phone = width < 900;
    const context = await browser.newContext({
      viewport: { width, height },
      locale,
      ...(phone ? { isMobile: true, hasTouch: true } : {}),
    });
    const page = await context.newPage();
    const now = Date.now();
    let usage = {
      five_hour: { pct: 42, resets_at: Math.round(now / 1000) + 2 * 3600 },
      seven_day: { pct: 17, resets_at: Math.round(now / 1000) + 3 * 86400 },
      at: now - 4 * 60_000,
      account: { email: "dev@example.com", plan: "Max 5x", org: "Acme" },
    };
    const window = { tokens: 62_000, window: 200_000, at: now, limits: null };
    let rows = 0;
    await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
      const response = await route.fetch();
      const data = (await response.json()) as {
        mine?: Record<string, unknown>[];
        callable?: Record<string, unknown>[];
        agents?: Record<string, unknown>[];
      };
      rows = data.mine?.length ?? 0;
      // 31% of the context window, on the room's rows the card reads it from.
      const withContext = (r: Record<string, unknown>) => ({
        ...r,
        context: window,
      });
      await route.fulfill({
        response,
        json: {
          ...data,
          mine: data.mine?.map((r) => ({ ...r, usage })),
          callable: data.callable?.map(withContext),
          agents: data.agents?.map(withContext),
        },
      });
    });
    await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    if (!before && rows === 0)
      throw new Error("agent-usage: the test agent has no row in mine");
    // "Seus agents", open: no usage under the rows. Desktop only: the phone has no "Seus agents" sheet since the
    // agents moved into Equipe (#1089).
    const foot = page.locator("[data-agent-footer]");
    if (!phone) {
      await foot.locator("[data-agent-summary]").waitFor({ timeout: 15_000 });
      await foot.locator("[data-agent-summary]").click();
      await foot.locator("[data-agent-row-wrap]").first().waitFor();
      await page.waitForTimeout(450);
      await page.screenshot({ path: join(out, `agent-usage-rows-${tag}.png`) });
      shots.push(`agent-usage-rows-${tag}.png`);
      if (!before && (await foot.locator("[data-agent-usage]").count()) !== 0)
        throw new Error("agent-usage: a row of Seus agents shows usage");
      await foot.locator("[data-agent-summary]").click();
    }
    // The agent's card: a click on its avatar.
    await page
      .locator("[data-message-avatar] [data-card-trigger]")
      .first()
      .click();
    const card = page.locator("[data-card-content] [data-agent-card]");
    await card.waitFor({ timeout: 10_000 });
    await page.waitForTimeout(500);
    if (!before) {
      const meters = await card
        .locator("[data-agent-usage-meter]")
        .evaluateAll((els) =>
          els.map((el) => el.getAttribute("data-agent-usage-meter")),
        );
      if (meters.join() !== "five_hour,seven_day")
        throw new Error(`agent-usage: the card's meters are ${meters}`);
      const account = await card
        .locator("[data-agent-usage-account]")
        .textContent();
      if (
        (await card
          .locator("[data-agent-usage-section] [data-agent-usage-account]")
          .count()) !== 0
      )
        throw new Error(
          "agent-usage: the account line is in the Usage section",
        );
      if (!account?.includes("dev@example.com") || !account.includes("Max 5x"))
        throw new Error(`agent-usage: the card's account line is ${account}`);
      // The context window in its own titled section, after Usage.
      const order = await card
        .locator("[data-agent-usage-section], [data-agent-context-section]")
        .evaluateAll((els) =>
          els.map((el) =>
            el.hasAttribute("data-agent-usage-section") ? "usage" : "context",
          ),
        );
      if (order.join() !== "usage,context")
        throw new Error(`agent-usage: the card's sections are ${order}`);
      const percent = await card
        .locator("[data-agent-context-section] [data-agent-context-percent]")
        .textContent();
      if (percent?.trim() !== "31%")
        throw new Error(`agent-usage: the card's context is ${percent}`);
    }
    await page.screenshot({ path: join(out, `agent-usage-card-${tag}.png`) });
    shots.push(`agent-usage-card-${tag}.png`);
    await card.screenshot({
      path: join(out, `agent-usage-card-close-${tag}.png`),
    });
    shots.push(`agent-usage-card-close-${tag}.png`);
    // The pace and the projection (web/features/agents/planPace.ts): [5 hours, week] as [% used, hours to the reset].
    for (const [state, five, week, age] of before
      ? []
      : ([
          ["left", [42, 2], [21, 8], 4],
          ["on", [60, 2], [57, 72], 4],
          ["out", [84, 2], [78, 72], 4],
          ["none", [8, 4.5], [2, 160], 4],
          ["stale", [42, 2], [21, 8], 90],
        ] as const)) {
      const at = (hours: number) =>
        Math.round(Date.now() / 1000 + hours * 3600);
      usage = {
        ...usage,
        five_hour: { pct: five[0], resets_at: at(five[1]) },
        seven_day: { pct: week[0], resets_at: at(week[1]) },
        at: Date.now() - age * 60_000,
      };
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await page.reload({ waitUntil: "networkidle" });
        await page
          .locator("[data-message-avatar] [data-card-trigger]")
          .first()
          .click();
        await card.locator("[data-agent-usage-meter]").first().waitFor();
        await page.waitForTimeout(500);
        const states = await card
          .locator("[data-agent-usage-projection]")
          .evaluateAll((els) =>
            els.map((el) => el.getAttribute("data-agent-usage-projection")),
          );
        const expected =
          state === "none" || state === "stale" ? "" : `${state},${state}`;
        if (states.join() !== expected)
          throw new Error(`agent-usage: ${state} shows "${states}"`);
        // The card has a fixed shape: nothing in it may be cut.
        const cut = await card.evaluate(
          (el) => el.scrollHeight - el.clientHeight,
        );
        if (cut > 1) throw new Error(`agent-usage: ${state} cuts ${cut}px`);
        const file = `agent-usage-pace-${state}-${colorScheme}-${tag}.png`;
        await card.screenshot({ path: join(out, file) });
        shots.push(file);
      }
    }
    await context.close();
  }
}

async function codeCopyScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  // A code block in a message has a copy button (Viktor #7126).
  const code = "bun install\nbun run dev -- --port 8797";
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const desk = await context.newPage();
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  const box = desk.locator("[data-composer] textarea:visible").first();
  await box.click();
  await box.fill(`Roda isso:\n\n\`\`\`sh\n${code}\n\`\`\``);
  await box.press("Enter");
  const block = desk.locator("[data-code-block]").last();
  await block.waitFor({ timeout: 10000 });
  await block.scrollIntoViewIfNeeded();
  const button = block.locator("[data-code-copy]");
  if (Number(await button.evaluate((b) => getComputedStyle(b).opacity)) !== 0)
    throw new Error("codecopy: the button shows before a hover");
  await block.hover();
  await desk.waitForTimeout(300);
  await desk.screenshot({ path: join(out, "codecopy-hover-1440.png") });
  shots.push("codecopy-hover-1440.png");
  await desk.evaluate(() => navigator.clipboard.writeText(""));
  await button.click();
  await desk.waitForTimeout(300);
  const copied = await desk.evaluate(() => navigator.clipboard.readText());
  if (copied !== code)
    throw new Error(
      `codecopy: the clipboard has ${JSON.stringify(copied)}, not the code`,
    );
  if ((await button.getAttribute("data-code-copy")) !== "copied")
    throw new Error("codecopy: the button does not show that it copied");
  await desk.screenshot({ path: join(out, "codecopy-copied-1440.png") });
  shots.push("codecopy-copied-1440.png");
  await context.close();
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await phone.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  const small = phone.locator("[data-code-block]").last();
  await small.waitFor({ timeout: 10000 });
  await small.scrollIntoViewIfNeeded();
  await phone.waitForTimeout(500);
  const shown = await small
    .locator("[data-code-copy]")
    .evaluate((b) => getComputedStyle(b).opacity);
  if (Number(shown) !== 1)
    throw new Error("codecopy: the button is hidden on a touch screen");
  await phone.screenshot({ path: join(out, "codecopy-390.png") });
  shots.push("codecopy-390.png");
  await phone.close();
}

// Choices in the thread (ChoicesView) are an agent's choices for the room. A question of your own Claude's hooks
// ("❓ Seu Claude pergunta") is in the composer instead (--composer-ask), so these posts do not use that opener.
async function choicesScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const ask = async (page: Page, file: string, locale: "pt" | "en") => {
    const { room_id } = (await tool("create_room", {
      title: "Sala de teste",
    })) as { room_id: string };
    await tool.switchOn(room_id);
    const { id } = (await tool("post", {
      room_id,
      text: "**Código**\nQual vai ser o código do cupom?\n\n- **BLACK15**: Curto e fácil de digitar.\n- **LOJA15**: Com o nome da loja.",
      choices: ["BLACK15", "LOJA15"],
    })) as { id: number };
    await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    await page
      .locator('[data-choices] [role="radio"]:visible', {
        hasText: locale === "pt" ? "Outro" : "Other",
      })
      .click();
    const line = page.locator("[data-choices-other]:visible");
    await line.waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, `${file}.png`) });
    shots.push(`${file}.png`);
    const early = await tool("permission_wait", {
      room_id,
      message_id: id,
      timeout_seconds: 1,
    });
    if (early.text)
      throw new Error("choices: Outro… alone answered the question");
    await page.keyboard.type("CIRCULEI15");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(out, `${file}-sent.png`) });
    shots.push(`${file}-sent.png`);
    const answer = await tool("permission_wait", {
      room_id,
      message_id: id,
      timeout_seconds: 5,
    });
    if (answer.text !== "CIRCULEI15")
      throw new Error(
        `choices: the typed answer did not reach permission_wait (${JSON.stringify(answer)})`,
      );
  };
  // A click on an option never erases what the person was typing (Viktor #7074): the option goes on the first line,
  // the typed text stays under it, and a second option replaces only the first one.
  const draft = async (page: Page, file: string) => {
    const { room_id } = (await tool("create_room", {
      title: "Sala de teste",
    })) as { room_id: string };
    await tool.switchOn(room_id);
    await tool("post", {
      room_id,
      text: "**Código**\nQual vai ser o código do cupom?",
      choices: ["BLACK15", "LOJA15"],
    });
    await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    const field = page.locator("[data-composer] textarea:visible").first();
    const typed =
      "Uma mensagem longa que eu estava escrevendo antes de clicar numa opção.";
    await field.click();
    await page.keyboard.type(typed);
    for (const pick of ["BLACK15", "LOJA15"]) {
      await page
        .locator('[data-choices] [role="radio"]:visible', { hasText: pick })
        .click();
      await page.waitForTimeout(300);
      const value = await field.inputValue();
      if (value !== `${pick}\n\n${typed}`)
        throw new Error(
          `choices: an option click changed the typed text (${JSON.stringify(value)})`,
        );
    }
    await page.screenshot({ path: join(out, `${file}.png`) });
    shots.push(`${file}.png`);
  };
  // A very long option stays on one line with "…" and the thread gets no horizontal scroll; its tooltip (hover, or a
  // tap on a phone) and its accessible name hold the whole text.
  const longOption =
    "Reescrever o fluxo inteiro de checkout com o novo provedor de pagamentos antes da Black Friday, mesmo atrasando";
  const unbroken = "BLACK15-LOJA15-CUPOM-" + "X".repeat(80);
  const long = async (page: Page, file: string, touch: boolean) => {
    const { room_id } = (await tool("create_room", {
      title: "Sala de teste",
    })) as { room_id: string };
    await tool.switchOn(room_id);
    await tool("post", {
      room_id,
      text: "**Plano**\nQual caminho seguimos?",
      choices: [longOption, unbroken, "Esperar"],
    });
    await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    const option = page.locator('[data-choices] [role="radio"]:visible', {
      hasText: longOption.slice(0, 20),
    });
    await option.waitFor();
    const widths = await page.evaluate(() => {
      const pane = document.querySelector<HTMLElement>("[data-room-chat]")!;
      const root = document.scrollingElement!;
      return [
        pane.scrollWidth,
        pane.clientWidth,
        root.scrollWidth,
        root.clientWidth,
      ];
    });
    if (widths[0]! > widths[1]! || widths[2]! > widths[3]!)
      throw new Error(
        `choices: a long option widened the thread (${widths.join(" ")})`,
      );
    if ((await option.textContent())?.trim() !== longOption)
      throw new Error(
        "choices: the option lost its full text (screen readers read it)",
      );
    if (touch) await option.tap();
    else await option.hover();
    const tip = page.locator('[data-slot="tooltip-content"]', {
      hasText: longOption,
    });
    await tip.waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, `${file}.png`) });
    shots.push(`${file}.png`);
  };
  const desk = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await desk.addCookies([{ name: "dev_as", value: email, url: base }]);
  await ask(await desk.newPage(), "choices-outro-1440", "pt");
  await draft(await desk.newPage(), "choices-draft-1440");
  await long(await desk.newPage(), "choices-long-1440", false);
  await desk.close();
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-US",
    isMobile: true,
    hasTouch: true,
  });
  await phone.addCookies([{ name: "dev_as", value: email, url: base }]);
  await ask(await phone.newPage(), "choices-other-390", "en");
  await long(await phone.newPage(), "choices-long-390", true);
  await phone.close();
}

/**
 * "The composer becomes the request" (--composer-ask, PO variant E): a test agent posts permission and question asks as
 * the plugin's hooks do. At 1440 px (Portuguese) and 390 px (English) it saves the request in the composer, "Outra
 * coisa…" with typed text, Esc / Conversar (the composer with the pill), a typed answer sent as a deny, the slider of
 * three asks, Revisar, and the thread after the answers (compact lines). A permission with an empty input shows no
 * box, and one with an object shows its fields (a long one opened). Then a delivered thread (all tasks done) with a
 * public question that waits shows the normal composer; once the question is answered and the agent delivers, it
 * asks to mark the thread done: 1440 px marks it with Enter, 390 px taps "Ainda não" and reloads. A second test person opens a room
 * where asks still wait and the answered room, and sees none of it. The run fails if the request is in the thread
 * body, if an answer does not reach `permission_wait`, if a compact line is missing, if "Marcar feito" does not mark
 * the thread, if "Ainda não" comes back, if the request shows while the question waits, or if the other person sees an
 * ask or a line.
 */
/** The x (or Esc) on your Claude's question (Valls, Dec 2026): at 1440 px in light and dark, the question with its x,
 *  the composer back after Esc with the thread's "Fechado sem resposta", the same after a reload (the room keeps the
 *  dismiss), and a question older than ASK_LIFE_MS (the page's clock moved 16 minutes on) that left by itself. At
 *  390 px in light, the question and the composer after a tap on the x. The run fails if a step does not happen. */
async function askDismissScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  // Like the runner's question from a terminal menu: no header, five options.
  const QUESTION =
    "❓ Seu Claude pergunta no terminal: Qual é o próximo passo da campanha?";
  const OPTIONS = [
    "Abrir a thread da landing e ver quem é o dono",
    "A landing roda no site atual ou no novo?",
    "Escopo da vitrine: confirmar com a Ana",
    "Pedir os dois acessos pro Bruno",
    "Prioridade de janeiro entre as três frentes",
  ];
  const room = async () => {
    const { room_id } = (await tool("create_room", {
      title: "Campanha de verão",
    })) as { room_id: string };
    await tool.switchOn(room_id);
    return room_id;
  };
  const post = async (room_id: string) =>
    (
      (await tool("post", { room_id, text: QUESTION, choices: OPTIONS })) as {
        id: number;
      }
    ).id;
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(out, `${file}.png`) });
    shots.push(`${file}.png`);
  };
  const composerBack = async (page: Page, what: string) => {
    await page.locator("[data-composer] textarea:visible").first().waitFor();
    if (await page.locator("[data-composer-ask]").count())
      throw new Error(`ask-dismiss: the question stayed ${what}`);
  };
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    await context.addCookies([{ name: "dev_as", value: email, url: base }]);
    const page = await context.newPage();
    const one = await room();
    const id = await post(one);
    await page.goto(`${base}/b/${one}`, { waitUntil: "networkidle" });
    await page.locator(`[data-composer-ask] [data-ask="${id}"]`).waitFor();
    await page.locator("[data-ask-close]").waitFor();
    await shot(page, `ask-dismiss-open-1440-${scheme}`);
    await page.locator("[data-ask-close]").hover();
    await shot(page, `ask-dismiss-x-hover-1440-${scheme}`);
    await page.mouse.move(0, 0);
    await page.locator('[data-ask-option="0"]').focus();
    await page.keyboard.press("Escape");
    await composerBack(page, "after Esc");
    // Its line folds with the system lines (askLines "group"): the row says it.
    const line = (p: Page, text: string) =>
      p.locator("[data-system-row]", { hasText: text }).first().waitFor();
    await line(page, "Fechado sem resposta");
    await shot(page, `ask-dismiss-after-esc-1440-${scheme}`);
    await page.reload({ waitUntil: "networkidle" });
    await composerBack(page, "after a reload");
    await line(page, "Fechado sem resposta");
    await shot(page, `ask-dismiss-after-reload-1440-${scheme}`);
    await context.close();
    // Stale: a question whose close never came (the session or the runner ended). The page's clock is 16 minutes on.
    const later = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "pt-BR",
      colorScheme: scheme,
    });
    await later.addCookies([{ name: "dev_as", value: email, url: base }]);
    const old = await later.newPage();
    const two = await room();
    await post(two);
    await old.clock.install({ time: Date.now() + 16 * 60_000 });
    await old.goto(`${base}/b/${two}`, { waitUntil: "networkidle" });
    await composerBack(old, "after ASK_LIFE_MS");
    await line(old, "foi pro terminal");
    await shot(old, `ask-dismiss-stale-left-1440-${scheme}`);
    await later.close();
  }
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
  });
  await phone.addCookies([{ name: "dev_as", value: email, url: base }]);
  const page = await phone.newPage();
  const three = await room();
  const id = await post(three);
  await page.goto(`${base}/b/${three}`, { waitUntil: "networkidle" });
  await page.locator(`[data-composer-ask] [data-ask="${id}"]`).waitFor();
  await shot(page, "ask-dismiss-open-390-light");
  await page.locator("[data-ask-close]").tap();
  await composerBack(page, "after a tap on the x");
  await shot(page, "ask-dismiss-after-x-390-light");
  await phone.close();
}

async function composerAskScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const bruno = "bruno@example.test";
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const PERMISSION =
    "⏸ Seu Claude pede permissão: **Bash** · Publica o tema no Shopify\n`shopify theme push --live`\n\nSó vale a resposta da sua conta logada aqui.";
  const QUESTION =
    "❓ Seu Claude pergunta · **Código**\nQual vai ser o código do cupom?\n\n- **BLACK15**: Curto e fácil de digitar.\n- **LOJA15**: Com o nome da loja.";
  const PLAN =
    "⏸ Seu Claude quer seguir com este plano:\n\n## Cupom de Black Friday\n\n1. Criar o cupom no Shopify.\n2. Mostrar o banner na home.\n3. Avisar a lista de e-mails.";
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(out, `${file}.png`) });
    shots.push(`${file}.png`);
  };
  const room = async () => {
    const { room_id } = (await tool("create_room", {
      title: "Loja Circulei",
    })) as { room_id: string };
    await tool.switchOn(room_id);
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO members (book_id, email) VALUES ('${room_id}', '${bruno}')`}`.quiet();
    return room_id;
  };
  const post = async (room_id: string, text: string, choices: string[]) =>
    (
      (await tool("post", { room_id, text, choices })) as {
        id: number;
      }
    ).id;
  const answered = async (room_id: string, id: number, want: string) => {
    const answer = await tool("permission_wait", {
      room_id,
      message_id: id,
      timeout_seconds: 8,
    });
    if (answer.text !== want)
      throw new Error(
        `composer-ask: ${id} got ${JSON.stringify(answer)}, not ${want}`,
      );
  };
  const notInBody = async (page: Page, id: number) => {
    if (await page.locator(`[data-chat-message="${id}"]`).count())
      throw new Error(`composer-ask: the ask ${id} is in the thread body`);
  };
  const flow = async (
    page: Page,
    width: number,
    en: boolean,
    touch: boolean,
  ) => {
    // One permission: the request, "Outra coisa…" hands over to the composer (its text answers), Esc (or the pill) goes
    // back to the request, then 1 (or a tap) approves.
    const field = () =>
      page.locator("[data-composer]:visible textarea").first();
    const one = await room();
    const permission = await post(one, PERMISSION, ["Aprovar", "Negar"]);
    await page.goto(`${base}/b/${one}`, { waitUntil: "networkidle" });
    await page
      .locator(`[data-composer-ask] [data-ask="${permission}"]`)
      .waitFor();
    await notInBody(page, permission);
    await shot(page, `composer-ask-permission-${width}`);
    if (await page.locator("[data-ask-chat]").count())
      throw new Error("composer-ask: the request still has a Conversar button");
    await page.locator('[data-ask-option="2"]').click();
    await page.locator("[data-composer-reply]:visible").waitFor();
    await field().fill(
      en
        ? "Push to a preview theme first, not live."
        : "Publica primeiro num tema de preview, não no ar.",
    );
    await shot(page, `composer-ask-other-${width}`);
    if (touch) await page.locator("[data-ask-pill]").click();
    else await field().press("Escape");
    await page.locator('[data-ask-option="0"]:visible').waitFor();
    if (touch) await page.locator('[data-ask-option="0"]').click();
    else await page.keyboard.press("1");
    await answered(one, permission, "Aprovar");
    await page.locator('[data-ask-line="approved"]').waitFor();
    if (await page.locator("[data-composer-ask]").count())
      throw new Error("composer-ask: the request stayed after its answer");
    await shot(page, `composer-ask-approved-${width}`);
    // "Outra coisa…" sent: a typed answer to a permission is a deny ("Negar: <text>"), never an approval.
    const deny = await room();
    const denied = await post(deny, PERMISSION, ["Aprovar", "Negar"]);
    await page.goto(`${base}/b/${deny}`, { waitUntil: "networkidle" });
    await page.locator(`[data-composer-ask] [data-ask="${denied}"]`).waitFor();
    await page.locator('[data-ask-option="2"]').click();
    await field().fill("ok, mas num tema de preview");
    await page.locator("[data-composer-send]:visible").click();
    const verdict = await tool("permission_wait", {
      room_id: deny,
      message_id: denied,
      timeout_seconds: 8,
    });
    if (
      verdict.decision !== "deny" ||
      verdict.text !== "Negar: ok, mas num tema de preview"
    )
      throw new Error(
        `composer-ask: the typed answer gave ${JSON.stringify(verdict)}, not a deny`,
      );
    await page.locator('[data-ask-line="denied"]').waitFor();
    await shot(page, `composer-ask-denied-${width}`);
    // A tool with no arguments (its input is `{}`) shows no input box; an object shows as key: value rows, and a long
    // value does not scroll the request sideways. In English, Aprovar and Negar read Approve and Deny.
    const inputs = await room();
    const empty = await post(
      inputs,
      "⏸ Seu Claude pede permissão: **mcp__claude-in-chrome__tabs_create_mcp**\n`{}`\n\nSó vale a resposta da sua conta logada aqui.",
      ["Aprovar", "Negar"],
    );
    await page.goto(`${base}/b/${inputs}`, { waitUntil: "networkidle" });
    await page.locator(`[data-composer-ask] [data-ask="${empty}"]`).waitFor();
    if (await page.locator("[data-composer-ask] [data-ask-body]").count())
      throw new Error("composer-ask: an empty input still shows a box");
    const approve = (
      await page.locator('[data-ask-option="0"]').innerText()
    ).trim();
    if (!approve.endsWith(en ? "Approve" : "Aprovar"))
      throw new Error(`composer-ask: the approve option reads ${approve}`);
    await shot(page, `composer-ask-empty-input-${width}`);
    await page.locator('[data-ask-option="1"]').click();
    await answered(inputs, empty, "Negar");
    const fields = await post(
      inputs,
      `⏸ Seu Claude pede permissão: **mcp__claude-in-chrome__form_input**\n\`${JSON.stringify(
        {
          tabId: 1834,
          ref: "ref_12",
          value: `${"https://loja.example.test/collections/black-friday?".padEnd(150, "x")}`,
        },
      )}\`\n\nSó vale a resposta da sua conta logada aqui.`,
      ["Aprovar", "Negar"],
    );
    await page.locator(`[data-composer-ask] [data-ask="${fields}"]`).waitFor();
    await page.locator("[data-ask-input='fields']").waitFor();
    if (
      await page
        .locator("[data-composer-ask] [data-ask-body]")
        .evaluate((el) => el.scrollWidth > el.clientWidth + 1)
    )
      throw new Error("composer-ask: the input scrolls sideways");
    await shot(page, `composer-ask-fields-${width}`);
    await page.locator("[data-ask-field-toggle]").click();
    await shot(page, `composer-ask-fields-open-${width}`);
    await page.locator('[data-ask-option="1"]').click();
    await answered(inputs, fields, "Negar");
    // Three asks: the slider, an answer moves on, Revisar, Enviar tudo, the compact lines.
    const two = await room();
    const ids = [
      await post(two, QUESTION, ["BLACK15", "LOJA15"]),
      await post(two, PERMISSION, ["Aprovar", "Negar"]),
      await post(two, PLAN, ["Aprovar", "Negar"]),
    ];
    await page.goto(`${base}/b/${two}`, { waitUntil: "networkidle" });
    await page.locator("[data-ask-tabs]").waitFor();
    for (const id of ids) await notInBody(page, id);
    await shot(page, `composer-ask-slider-${width}`);
    for (const option of ["1", "0", "0"]) {
      await page.locator(`[data-ask-option="${option}"]`).click();
      await page.waitForTimeout(200);
    }
    await page.locator("[data-ask-review]").waitFor();
    await shot(page, `composer-ask-review-${width}`);
    await page.locator("[data-ask-send-all]").click();
    await answered(two, ids[0]!, "LOJA15");
    await answered(two, ids[1]!, "Aprovar");
    await answered(two, ids[2]!, "Aprovar");
    await page.locator("[data-ask-line]").nth(2).waitFor();
    await shot(page, `composer-ask-sent-${width}`);
    // A delivered thread (every task done), still open: the composer asks to mark it done. 1440 px marks it with
    // Enter; 390 px taps "Ainda não", and the request stays away after a reload.
    const three = await room();
    const { epic_id } = (await tool("start_thread", {
      room_id: three,
      title: en ? "Black Friday coupon" : "Cupom de Black Friday",
      why: en
        ? "The coupon and its banner for Black Friday."
        : "O cupom e o banner da Black Friday.",
      tasks: en
        ? ["Create the coupon", "Show the banner"]
        : ["Criar o cupom", "Mostrar o banner"],
    })) as { epic_id: string };
    const read = async () =>
      (
        (await tool("read_room", { room_id: three, all: true })) as {
          epics: { id: string; done?: boolean; tasks: { id: string }[] }[];
        }
      ).epics.find((epic) => epic.id === epic_id);
    for (const task of (await read())?.tasks ?? [])
      await tool("set_task_status", {
        room_id: three,
        task_id: task.id,
        status: "done",
      });
    // A public question with choices in the thread waits for its answer: the normal composer shows.
    const pending = (
      (await tool("post", {
        room_id: three,
        thread: epic_id,
        text: en
          ? "Do I edit the banner in Studio and publish it?"
          : "Edito o banner no Studio e publico?",
        choices: en
          ? ["Yes, edit in Studio and publish", "No, I do it in Studio"]
          : ["Sim, edita no Studio e publica", "Não, eu faço no Studio"],
      })) as { id: number }
    ).id;
    await page.goto(`${base}/b/${three}?t=${epic_id}`, {
      waitUntil: "networkidle",
    });
    const pick = page
      .locator(
        `[data-chat-message="${pending}"] [data-choices] [role="radio"]:visible`,
      )
      .first();
    await pick.waitFor();
    await page.waitForTimeout(500);
    if (await page.locator("[data-ask-mark-done], [data-ask-pill]").count())
      throw new Error(
        "composer-ask: the mark-done request showed while a question waits",
      );
    await shot(page, `composer-ask-mark-done-question-${width}`);
    await pick.click();
    await page.locator('[data-composer] button[type="submit"]:visible').click();
    const picked = await tool("permission_wait", {
      room_id: three,
      message_id: pending,
      timeout_seconds: 8,
    });
    if (!picked.text)
      throw new Error("composer-ask: the question in the thread got no answer");
    // The agent launches after the answer (shipped: true). The composer no longer asks to mark the thread done: an
    // open thread of yours is in the Inbox's "Pra fazer" (D2).
    await tool("post", {
      room_id: three,
      thread: epic_id,
      text: en ? "Banner published." : "Banner publicado.",
      done: true,
      shipped: true,
    });
    await page.locator("[data-composer]").first().waitFor();
    await page.waitForTimeout(500);
    if (await page.locator("[data-ask-mark-done], [data-ask-pill]").count())
      throw new Error(
        "composer-ask: the composer asked to mark the thread done",
      );
    await shot(page, `composer-ask-delivered-${width}`);
    return two;
  };
  const desk = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await desk.addCookies([{ name: "dev_as", value: email, url: base }]);
  const shared = await flow(await desk.newPage(), 1440, false, false);
  await desk.close();
  // A room where the asks still wait, for the other person's check before any answer.
  const waiting = await room();
  await post(waiting, QUESTION, ["BLACK15", "LOJA15"]);
  await post(waiting, PERMISSION, ["Aprovar", "Negar"]);
  // Bruno, in the same rooms: none of the asks, none of the lines (they are private to the test email).
  const other = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await other.addCookies([{ name: "dev_as", value: bruno, url: base }]);
  const seen = await other.newPage();
  for (const [room_id, file] of [
    [waiting, "composer-ask-other-person-waiting-1440"],
    [shared, "composer-ask-other-person-1440"],
  ] as const) {
    await seen.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    await seen.locator("[data-composer]").first().waitFor();
    if (
      (await seen
        .locator("[data-ask-line], [data-composer-ask], [data-ask-pill]")
        .count()) ||
      (await seen
        .locator("[data-chat-timeline]")
        .getByText(/Seu Claude (pede|pergunta|quer)|shopify theme push/)
        .count())
    ) {
      await seen.screenshot({ path: join(out, `${file}-leak.png`) });
      throw new Error(`composer-ask: another person sees an ask (${file})`);
    }
    await shot(seen, file);
  }
  await other.close();
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-US",
    isMobile: true,
    hasTouch: true,
  });
  await phone.addCookies([
    { name: "dev_as", value: email, url: base },
    { name: "vb_lang", value: "en", url: base },
  ]);
  await flow(await phone.newPage(), 390, true, true);
  await phone.close();
}

/**
 * A run of approvals (--approval-run, owner's pick "B", Dec 2026): a test agent asks eight permissions of MCP tools in
 * a row and the test email approves each one in the composer. At 1440 px (Portuguese) and 390 px (English) it saves
 * the run as one line. The run fails if the run is not one static line (no button, no approval's own line).
 */
async function approvalRunScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const tools = [
    "tabs_context_mcp",
    "navigate",
    "computer",
    "javascript_tool",
    "computer",
    "computer",
    "javascript_tool",
    "get_page_text",
  ];
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(out, `${file}.png`) });
    shots.push(`${file}.png`);
  };
  const flow = async (page: Page, width: number) => {
    const { room_id } = (await tool("create_room", {
      title: "Medição PSI",
    })) as { room_id: string };
    await tool.switchOn(room_id);
    await tool("post", {
      room_id,
      text: "Vou medir a home, a PLP e a PDP em prod com o PageSpeed no Chrome.",
    });
    await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    for (const name of tools) {
      const { id } = (await tool("post", {
        room_id,
        text: `⏸ Seu Claude pede permissão: **mcp__claude-in-chrome__${name}** · mede a página\n\nSó vale a resposta da sua conta logada aqui.`,
        choices: ["Aprovar", "Negar"],
      })) as { id: number };
      await page.locator(`[data-composer-ask] [data-ask="${id}"]`).waitFor();
      await page.locator('[data-ask-option="0"]:visible').click();
      const answer = await tool("permission_wait", {
        room_id,
        message_id: id,
        timeout_seconds: 8,
      });
      if (answer.text !== "Aprovar")
        throw new Error(`approval-run: ${id} got ${JSON.stringify(answer)}`);
    }
    await tool("post", {
      room_id,
      text: "Medi as 3 páginas: Home 37 → 58, PLP 41 → 63, PDP 35 → 52.",
    });
    const run = page.locator("[data-ask-run]");
    await page
      .locator('[data-ask-run="8"]')
      .waitFor({ timeout: 8_000 })
      .catch(() => {});
    if (
      (await run.count()) !== 1 ||
      (await run.getAttribute("data-ask-run")) !== "8"
    ) {
      await page.screenshot({
        path: join(out, `approval-run-fail-${width}.png`),
      });
      throw new Error(
        `approval-run: the approvals are not one line of 8 (${await run.count()} runs, ${await page.locator("[data-ask-line]").count()} lines)`,
      );
    }
    if (
      (await run.locator("button").count()) !== 0 ||
      (await page.locator("[data-ask-line]").count()) !== 1
    )
      throw new Error("approval-run: the run is not one static line");
    await shot(page, `approval-run-${width}`);
  };
  for (const [width, height, locale] of [
    [1440, 900, "pt-BR"],
    [390, 844, "en-US"],
  ] as const) {
    const context = await browser.newContext({
      viewport: { width, height },
      locale,
      ...(width < 600 ? { isMobile: true, hasTouch: true } : {}),
    });
    await context.addCookies([
      { name: "dev_as", value: email, url: base },
      { name: "vb_lang", value: locale === "en-US" ? "en" : "pt", url: base },
    ]);
    await flow(await context.newPage(), width);
    await context.close();
  }
}

/**
 * "Aprovar sempre" (--auto-approve, shared/approveRules.ts): a test agent asks, as permission.sh does, for
 * claude-in-chrome's navigate to a URL on studio.decocms.com. At 1440 px (Portuguese) and 390 px (English) it saves the
 * request in the composer, whose options are Aprovar, "Aprovar sempre para studio.decocms.com" ("Always approve for
 * studio.decocms.com"), Negar and "Outra coisa…". It picks that second option (permission_wait must read "Aprovar"),
 * then asks again with the same tool and host: the room approves it at once (`auto_approved`, no request in the
 * composer). Then it opens Equipe › your agents and saves the rule list with the rule and its count ("aprovou 1"). The
 * run fails if a step does not show, if the option is not the second one or does not name the host, if the second ask
 * is not approved by the rule, or if the rule list does not count it.
 */
async function autoApproveScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const NAVIGATE = "mcp__claude-in-chrome__navigate";
  const HOST = "studio.decocms.com";
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(out, `${file}.png`) });
    shots.push(`${file}.png`);
  };
  // What permission.sh posts for navigate (with `permission`: the tool and the hosts of its URLs).
  const ask = async (room_id: string, path: string) => {
    const posted = (await tool("post", {
      room_id,
      text: `⏸ Seu Claude pede permissão: **${NAVIGATE}**\n\`url: https://${HOST}${path} · tabId: 1\`\n\nSó vale a resposta da sua conta logada aqui.`,
      choices: ["Aprovar", "Negar"],
      permission: { tool: NAVIGATE, hosts: [HOST] },
    })) as {
      ok?: boolean;
      id?: number;
      error?: string;
      auto_approved?: boolean;
      by_rule?: boolean;
    };
    // A refused post (an unknown argument, a secret) has no id: stop here, not on a locator for "undefined".
    if (typeof posted.id !== "number")
      throw new Error(
        `auto-approve: the post was refused (${JSON.stringify(posted)})`,
      );
    return posted as typeof posted & { id: number };
  };
  const flow = async (page: Page, width: number, en: boolean) => {
    const { room_id } = (await tool("create_room", {
      title: "Medição PSI",
    })) as { room_id: string };
    await tool.switchOn(room_id);
    await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
    const first = await ask(room_id, "/org/projects");
    await page
      .locator(`[data-composer-ask] [data-ask="${first.id}"]`)
      .waitFor();
    // One more option in the list, right after Aprovar, named by the host.
    const always = page.locator(
      '[data-composer-ask] [data-ask-option="1"][data-ask-always]',
    );
    await always.waitFor();
    const label = await always.innerText();
    if (
      !label.includes(
        en ? `Always approve for ${HOST}` : `Aprovar sempre para ${HOST}`,
      )
    )
      throw new Error(
        `auto-approve: the option reads ${JSON.stringify(label)}`,
      );
    await shot(page, `auto-approve-option-${width}`);
    await always.click();
    const answer = await tool("permission_wait", {
      room_id,
      message_id: first.id,
      timeout_seconds: 8,
    });
    if (answer.text !== "Aprovar")
      throw new Error(
        `auto-approve: ${first.id} got ${JSON.stringify(answer)}`,
      );
    const second = await ask(room_id, "/org/settings");
    if (!second.auto_approved || !second.by_rule)
      throw new Error(
        `auto-approve: the second ask was not approved by the rule (${JSON.stringify(second)})`,
      );
    await page.waitForTimeout(800);
    if (await page.locator("[data-composer-ask] [data-ask]").count())
      throw new Error("auto-approve: a request is still in the composer");
    await page.locator('[data-room-pane-button="people"]:visible').click();
    // The rules are in "Fila e status" at the foot of "Conectar agent" (mock v3).
    await page.locator("[data-team-mine] [data-agent-new]").click();
    await page.locator("[data-agent-wizard] [data-agent-queue-toggle]").click();
    const rule = page.locator(
      `[data-approve-rules] [data-approve-rule="${NAVIGATE} ${HOST}"]`,
    );
    await rule.waitFor();
    if (!(await rule.innerText()).includes(en ? "approved 1" : "aprovou 1"))
      throw new Error("auto-approve: the rule list does not count the ask");
    // The list is low in the dialog's own scroll box: let it settle, then scroll the box so the section is in view,
    // check that the rule is on screen, and save at once.
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(600);
    const viewport = page.viewportSize()!;
    let visible = false;
    for (let attempt = 0; attempt < 5 && !visible; attempt++) {
      await page
        .locator("[data-approve-rules]")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(300);
      const box = await rule.boundingBox();
      visible =
        !!box &&
        box.y >= 0 &&
        box.x >= 0 &&
        box.y + box.height <= viewport.height &&
        box.x + box.width <= viewport.width;
    }
    if (!visible)
      throw new Error(
        `auto-approve: the rule is not on screen at ${width} px (${JSON.stringify(await rule.boundingBox())})`,
      );
    const file = `auto-approve-rules-${width}`;
    await page.screenshot({ path: join(out, `${file}.png`) });
    shots.push(`${file}.png`);
  };
  for (const [width, height, locale] of [
    [1440, 900, "pt-BR"],
    [390, 844, "en-US"],
  ] as const) {
    const context = await browser.newContext({
      viewport: { width, height },
      locale,
      ...(width < 600 ? { isMobile: true, hasTouch: true } : {}),
    });
    await context.addCookies([
      { name: "dev_as", value: email, url: base },
      { name: "vb_lang", value: locale === "en-US" ? "en" : "pt", url: base },
    ]);
    await flow(await context.newPage(), width, locale === "en-US");
    await context.close();
  }
}

/**
 * Your agent waiting on you, in the user center (--ask, Gimenes #6617, #6719): a question with its own options shows
 * only "Responder", which opens it in its room. A permission question shows Aprovar and Negar (see --permission-card); Aprovar
 * answers it there: permission_wait gets "Aprovar" and the row goes. The phone's Chats list shows the same row in its box.
 */
async function askScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const question = async () => {
    const { room_id } = (await tool("create_room", {
      title: "Loja Circulei",
    })) as { room_id: string };
    await tool.switchOn(room_id);
    const { id } = (await tool("post", {
      room_id,
      text: "⏸ Seu Claude pede permissão: **Bash** · Publica o tema no Shopify\n`shopify theme push --live`\n\nSó vale a resposta da sua conta logada aqui.",
      choices: ["Aprovar", "Negar"],
    })) as { id: number };
    return { room_id, id };
  };
  const desk = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await desk.addCookies([{ name: "dev_as", value: email, url: base }]);
  const page = await desk.newPage();
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  // "Responder" opens the question in its room; there the composer is the request (ComposerAsk) and a pick sends it.
  const answerInRoom = async (row: Locator, option: string) => {
    const home = page.url();
    await row.getByRole("button", { name: "Responder" }).click();
    await page.waitForURL((url) => url.href !== home, {
      timeout: 15_000,
      waitUntil: "commit",
    });
    await page
      .locator("[data-composer-ask] [data-ask-option]:visible", {
        hasText: option,
      })
      .first()
      .click();
    await page.waitForTimeout(800);
  };
  // Questions left by an earlier run come first (the oldest shows): answer them, so the row shows this run's.
  const left = page.locator("[data-agent-ask]:visible");
  for (let i = 0; i < 20 && (await left.count()); i++) {
    const ref = await left.getAttribute("data-agent-ask");
    const approve = left.getByRole("button", { name: "Aprovar" });
    if (await approve.count()) {
      await approve.click();
      await page
        .locator(`[data-agent-ask="${ref}"]`)
        .waitFor({ state: "detached", timeout: 15_000 });
    } else {
      await answerInRoom(left.first(), "");
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
    }
  }
  // A question with its own options (not Aprovar / Negar): only "Responder", which opens it in its room.
  {
    const { room_id } = (await tool("create_room", {
      title: "Loja Circulei",
    })) as { room_id: string };
    await tool.switchOn(room_id);
    const { id } = (await tool("post", {
      room_id,
      text: "❓ Seu Claude pergunta · **Código**\nQual vai ser o código do cupom?",
      choices: ["BLACK15", "LOJA15"],
    })) as { id: number };
    await page.reload({ waitUntil: "networkidle" });
    const row = page.locator(`[data-agent-ask="a${id}"]:visible`);
    await row.waitFor();
    if (await row.getByRole("button", { name: "Aprovar" }).count())
      throw new Error("ask: a question with its own options shows Aprovar");
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, "ask-question-1440.png") });
    shots.push("ask-question-1440.png");
    await answerInRoom(row, "BLACK15");
    if (!page.url().includes(room_id))
      throw new Error(`ask: Responder opened ${page.url()}, not its room`);
    // The agent's message is signed with its @name in the room, not its model (Gimenes #6546).
    await page.screenshot({ path: join(out, "ask-room-1440.png") });
    shots.push("ask-room-1440.png");
    const head = await page
      .locator("[data-message-head]:visible")
      .first()
      .innerText();
    if (/^agent de /i.test(head))
      throw new Error(`ask: the agent's message has no @name (${head})`);
    const picked = await tool("permission_wait", {
      room_id,
      message_id: id,
      timeout_seconds: 8,
    });
    if (picked.text !== "BLACK15")
      throw new Error(
        `ask: Responder did not open the question in its room (${JSON.stringify(picked)})`,
      );
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
  }
  const asked = await question();
  await page.reload({ waitUntil: "networkidle" });
  const row = page.locator(`[data-agent-ask="a${asked.id}"]:visible`);
  await row.waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, "ask-center-1440.png") });
  shots.push("ask-center-1440.png");
  await row.getByRole("button", { name: "Aprovar" }).click();
  const answer = await tool("permission_wait", {
    room_id: asked.room_id,
    message_id: asked.id,
    timeout_seconds: 8,
  });
  if (answer.decision !== "allow" && answer.text !== "Aprovar")
    throw new Error(
      `ask: Aprovar in the user center did not reach permission_wait (${JSON.stringify(answer)})`,
    );
  await row.waitFor({ state: "detached", timeout: 15_000 });
  await page.screenshot({ path: join(out, "ask-center-answered-1440.png") });
  shots.push("ask-center-answered-1440.png");
  await desk.close();
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "pt-BR",
    isMobile: true,
    hasTouch: true,
  });
  await phone.addCookies([{ name: "dev_as", value: email, url: base }]);
  const again = await question();
  const mobile = await phone.newPage();
  await mobile.goto(`${base}/`, { waitUntil: "networkidle" });
  await mobile.locator(`[data-agent-ask="a${again.id}"]:visible`).waitFor();
  await mobile.waitForTimeout(300);
  await mobile.screenshot({ path: join(out, "ask-center-390.png") });
  shots.push("ask-center-390.png");
  await tool("post", {
    room_id: again.room_id,
    text: "ok",
    reply_to: again.id,
  });
  await phone.close();
}

/**
 * The permission card of the user center (--permission-card): a test agent in a room named "Example Agent" asks for
 * a long Bash command and for an MCP tool, as claude-plugin/hooks/permission.sh does. It saves the home at 1440 px and
 * a close-up of the card, the card with its command open, the card in a narrow window (1024 px), and the phone's
 * Chats list at 390 px, each in light and dark. Then it checks the actions at 1440 px: "Ver na sala" opens the room
 * at the message, "Aprovar os 2 pedidos" lists both requests before it approves, Negar reaches permission_wait as a
 * deny (and the bulk button goes with one request left), and the bulk approval reaches permission_wait as allow for
 * each request. `--before` takes the same screens without the new controls and checks.
 */
async function permissionCardScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const before = flag("before");
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const tool = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await tool("create_room", {
    title: "Example Agent",
  })) as { room_id: string };
  await tool.switchOn(room_id);
  const ask = async (head: string, input: string) =>
    (
      (await tool("post", {
        room_id,
        text: `⏸ Seu Claude pede permissão: ${head}\n\`${input}\`\n\nSó vale a resposta da sua conta logada aqui.`,
        choices: ["Aprovar", "Negar"],
      })) as { id: number }
    ).id;
  const command =
    "bun run db:migrate --env staging && bun scripts/report.ts --out reports/weekly-summary.md --format markdown --include-charts --since 2026-12-01";
  const shot = async (target: Page | Locator, file: string) => {
    await target.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const open = async (
    width: number,
    height: number,
    scheme: "light" | "dark",
    locale: "pt" | "en" = "pt",
  ) => {
    const context = await browser.newContext({
      viewport: { width, height },
      colorScheme: scheme,
      locale: locale === "en" ? "en-US" : "pt-BR",
      ...(width < 600 ? { isMobile: true, hasTouch: true } : {}),
    });
    await context.addCookies([
      { name: "dev_as", value: email, url: base },
      { name: "vb_lang", value: locale, url: base },
    ]);
    const page = await context.newPage();
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    return { context, page };
  };
  // Asks left by an earlier run come first (the oldest shows): approve them, so the card shows this run's.
  {
    const { context, page } = await open(1440, 900, "light");
    const left = page.locator("[data-agent-ask]:visible");
    for (let i = 0; i < 20 && (await left.count()); i++) {
      const ref = await left.getAttribute("data-agent-ask");
      const approve = left.getByRole("button", {
        name: "Aprovar",
        exact: true,
      });
      if (!(await approve.count())) break;
      await approve.click();
      await page
        .locator(`[data-agent-ask="${ref}"]`)
        .waitFor({ state: "detached", timeout: 15_000 });
    }
    await context.close();
  }
  const bash = await ask(
    "**Bash** · Roda as migrações no banco de teste e gera o relatório da semana com os gráficos de vendas por canal e por região",
    command,
  );
  const mcp = await ask(
    "**mcp__example__create_issue**",
    "title: Revisar o fluxo de checkout · labels: bug, checkout · body: O botão de pagar fica desabilitado depois de trocar o endereço de entrega no celular.",
  );
  for (const scheme of ["light", "dark"] as const) {
    for (const [width, height] of [
      [1440, 900],
      [1024, 768],
    ] as const) {
      const { context, page } = await open(width, height, scheme);
      const card = page.locator(`[data-agent-ask="a${bash}"]:visible`);
      await card.waitFor();
      await page.waitForTimeout(400);
      const center = page.locator("[data-user-center]:visible").first();
      if (width === 1440)
        await shot(page, `permission-card-${scheme}-1440.png`);
      await shot(center, `permission-card-closeup-${scheme}-${width}.png`);
      if (!before) {
        const toggle = card.locator("[data-agent-ask-input-toggle]");
        await toggle.click();
        if ((await toggle.getAttribute("aria-expanded")) !== "true")
          throw new Error("permission-card: the command did not open");
        const full = card.locator("[data-agent-ask-input]");
        if (!(await full.innerText()).includes("--since 2026-12-01"))
          throw new Error("permission-card: the open command is not complete");
        const box = await full.evaluate((node) => ({
          scroll: node.scrollWidth > node.clientWidth + 1,
        }));
        if (box.scroll)
          throw new Error("permission-card: the command scrolls sideways");
        await page.waitForTimeout(200);
        await shot(center, `permission-card-open-${scheme}-${width}.png`);
      }
      await context.close();
    }
    const { context, page } = await open(390, 844, scheme);
    await page.locator(`[data-agent-ask="a${bash}"]:visible`).waitFor();
    await page.waitForTimeout(400);
    await shot(page, `permission-card-${scheme}-390.png`);
    await context.close();
  }
  if (before) return;
  const { context, page } = await open(1440, 900, "light");
  const card = () => page.locator("[data-agent-ask]:visible");
  await card().waitFor();
  // "Ver na sala": the room opens at the request.
  await card().locator("[data-agent-ask-open]").click();
  await page.waitForURL((url) => url.href.includes(room_id), {
    timeout: 15_000,
    waitUntil: "commit",
  });
  await page.waitForTimeout(800);
  await shot(page, "permission-card-room-1440.png");
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  // "Aprovar os 2 pedidos" first lists what it approves; Cancelar keeps both.
  const all = card().getByRole("button", { name: "Aprovar os 2 pedidos" });
  await all.click();
  const confirm = card().locator("[data-agent-ask-confirm]");
  await confirm.waitFor();
  if ((await confirm.locator("li").count()) !== 2)
    throw new Error(
      "permission-card: the confirmation does not list 2 requests",
    );
  await shot(
    page.locator("[data-user-center]:visible").first(),
    "permission-card-confirm-light-1440.png",
  );
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  // Negar: permission_wait reads a deny; one request is left, so the bulk button goes.
  await card().getByRole("button", { name: "Negar", exact: true }).click();
  const denied = await tool("permission_wait", {
    room_id,
    message_id: bash,
    timeout_seconds: 8,
  });
  if (denied.decision !== "deny")
    throw new Error(
      `permission-card: Negar did not reach permission_wait (${JSON.stringify(denied)})`,
    );
  await page
    .locator(`[data-agent-ask="a${mcp}"]:visible`)
    .waitFor({ timeout: 15_000 });
  await page.waitForTimeout(400);
  if (
    await card()
      .getByRole("button", { name: /Aprovar os/ })
      .count()
  )
    throw new Error("permission-card: the bulk button shows for one request");
  await shot(
    page.locator("[data-user-center]:visible").first(),
    "permission-card-mcp-light-1440.png",
  );
  // A third request: the bulk approval approves the two left, each as Aprovar.
  const third = await ask("**Read**", "docs/agents_deliberate_decisions.md");
  await page.reload({ waitUntil: "networkidle" });
  await card().getByRole("button", { name: "Aprovar os 2 pedidos" }).click();
  await card()
    .locator("[data-agent-ask-confirm]")
    .getByRole("button", { name: "Aprovar os 2", exact: true })
    .click();
  for (const id of [mcp, third]) {
    const answer = await tool("permission_wait", {
      room_id,
      message_id: id,
      timeout_seconds: 8,
    });
    if (answer.decision !== "allow")
      throw new Error(
        `permission-card: the bulk approval did not approve a${id} (${JSON.stringify(answer)})`,
      );
  }
  await card().waitFor({ state: "detached", timeout: 15_000 });
  await context.close();
}

/**
 * Read receipts (--receipts): a person's face appears beside the agent's in a room and follows the last read
 * message. In a DM, Bruno opens the conversation and his face appears live under Ana's message.
 */
/** `@claude` in a person's message is a chip of their agent: "@claude" in the composer and to them, "claude de Ana Souza"
 *  (pt) and "Ana Souza's claude" (en) to another person. The stored text stays `@claude`. */
async function agentChipScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const ana = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const bruno = `bruno-${Date.now().toString(36)}@example.test`;
  const post = async (path: string, body: unknown, email = ana) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  await post("/api/me", { name: "Ana Souza" });
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  const { id: room } = await post("/api/books", { title: "Projeto Aurora" });
  await post(`/api/books/${room}/members`, { email: bruno });
  await post(`/api/books/${room}/invite`, { yes: true }, bruno);
  await post(
    `/api/books/${room}/post`,
    { text: "Subi o layout novo da home.", thread: "main" },
    bruno,
  );
  const text = "@claude revisa o layout novo da home, por favor";
  const open = async (email: string, locale: string) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale,
    });
    await context.addCookies([
      { name: "dev_as", value: encodeURIComponent(email), url: base },
    ]);
    const page = await context.newPage();
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    const banners = page
      .locator("[data-agent-banners]")
      .getByRole("button", { name: /Fechar|Close/ });
    if (await banners.count()) await banners.first().click();
    // The welcome dialog of an invited person covers the chat.
    const skip = page.getByRole("button", { name: /^(Pular|Skip)$/ });
    if (await skip.count()) await skip.first().click();
    return page;
  };
  const shot = async (page: Page, file: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const chip = async (page: Page, label: string) => {
    const found = page
      .locator("[data-chat-message]", { hasText: "revisa o layout" })
      .last()
      .locator("[data-rich-agent-mention]");
    await found.waitFor();
    assert.equal((await found.textContent())?.trim(), label);
  };
  // The author: the composer's chip, then the sent message's.
  const desk = await open(ana, "pt-BR");
  const field = desk.locator("textarea").first();
  await field.click();
  await field.fill(text);
  await desk.locator("[data-field-mention]", { hasText: "@claude" }).waitFor();
  await shot(desk, "agent-chip-composer-1440.png");
  await desk.keyboard.press("Enter");
  await chip(desk, "@claude");
  await shot(desk, "agent-chip-author-1440.png");
  await desk.context().close();
  // Another person: the chip names whose agent it is, in each language.
  for (const [locale, label, file] of [
    ["pt-BR", "claude de Ana Souza", "agent-chip-other-pt-1440.png"],
    ["en-US", "Ana Souza's claude", "agent-chip-other-en-1440.png"],
  ] as const) {
    const page = await open(bruno, locale);
    await chip(page, label);
    await shot(page, file);
    await page.context().close();
  }
}

/** The typing indicator: a colleague types in the composer of another browser; the line over your composer names
 *  them, goes when the box is empty again, and goes after 5 s when their tab closes without a typing.end. */
async function typingScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const ana = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const bruno = `bruno-${Date.now().toString(36)}@example.test`;
  const post = async (path: string, body: unknown, email = ana) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`typing ${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  const { id: room } = await post("/api/books", { title: "Digitando · teste" });
  await post(`/api/books/${room}/members`, { email: bruno });
  await post(`/api/books/${room}/invite`, { yes: true }, bruno);
  await post(`/api/books/${room}/post`, {
    text: "Bom dia! Alguém revisou o plano?",
    thread: "main",
  });
  const brunoContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await brunoContext.addCookies([
    { name: "dev_as", value: encodeURIComponent(bruno), url: base },
  ]);
  const brunoPage = await brunoContext.newPage();
  await brunoPage.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  // The line in both languages: Portuguese on the computer, English on the phone.
  const desk = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const phone = await browser.newPage({
    locale: "en-US",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  for (const page of [desk, phone])
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  const field = brunoPage.locator('[contenteditable="true"], textarea').first();
  // A new account's first room opens the welcome tour.
  const skip = brunoPage.getByRole("button", { name: /^(Skip|Pular)$/ });
  if (await skip.isVisible()) await skip.click();
  await field.click();
  await brunoPage.keyboard.type("Revisei sim, só um detalhe", { delay: 30 });
  for (const [page, file] of [
    [desk, "typing-1440.png"],
    [phone, "typing-390.png"],
  ] as const) {
    const line = page.locator("[data-typing-indicator]");
    await line.waitFor({ timeout: 5000 });
    assert.match((await line.textContent()) ?? "", /Bruno/);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  }
  // Never your own line.
  assert.equal(await brunoPage.locator("[data-typing-indicator]").count(), 0);
  // An empty box is a typing.end: the line goes at once.
  await brunoPage.keyboard.press(
    process.platform === "darwin" ? "Meta+A" : "Control+A",
  );
  await brunoPage.keyboard.press("Backspace");
  await desk
    .locator("[data-typing-indicator]")
    .waitFor({ state: "detached", timeout: 2000 });
  // Their tab closes while they type (no typing.end): the line goes within 5 s.
  await brunoPage.keyboard.type("De novo");
  await desk.locator("[data-typing-indicator]").waitFor({ timeout: 5000 });
  await brunoContext.close();
  await desk
    .locator("[data-typing-indicator]")
    .waitFor({ state: "detached", timeout: 7000 });
  await desk.screenshot({ path: join(out, "typing-gone-1440.png") });
  shots.push("typing-gone-1440.png");
  await desk.close();
  await phone.close();
}
async function receiptsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const ana = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  // A new second person each run: their DM with the test email starts empty.
  const bruno = `bruno-${Date.now().toString(36)}@example.test`;
  const post = async (path: string, body: unknown, email = ana) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  await post("/api/me", { name: "Ana Souza" });
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  const { id: room } = await post("/api/books", { title: "Projeto Aurora" });
  await post(`/api/books/${room}/members`, { email: bruno });
  await post(`/api/books/${room}/invite`, { yes: true }, bruno);
  // Earlier lines: the popover opens upward and needs the room above the message.
  const say = (text: string, email = ana) =>
    post(`/api/books/${room}/post`, { text, thread: "main" }, email);
  await say("Bom dia! Hoje fecho a home nova.");
  await say("Boa! Me avisa quando subir.", bruno);
  await say("Combinado.");
  await say("Subi o layout novo da home, dá uma olhada?");
  const agent = await connectTestAgent(ana, "Claude Code");
  await agent.switchOn(room);
  /** An agent is off in a room until its person switches it on (src/delivery.ts, the room's agents list): it looks at
   *  its rooms (the room then knows it), its person turns their agents on here, then it reads the room. */
  const reads = async (
    tool: Awaited<ReturnType<typeof connectTestAgent>>,
    room_id: string,
    email = ana,
  ) => {
    await tool("wait_for_messages", { room_id, timeout_seconds: 1 });
    const list = (await (
      await fetch(`${base}/api/books/${room_id}/agents`, {
        headers: { cookie: `dev_as=${encodeURIComponent(email)}` },
      })
    ).json()) as { agents?: { id?: string; delivery?: boolean }[] };
    for (const a of list.agents ?? [])
      if (a.id && !a.delivery)
        await post(
          `/api/books/${room_id}/delivery`,
          { on: true, agent: a.id },
          email,
        );
    const out = await tool("read_room", { room_id });
    if (out.ok === false)
      throw new Error(`receipts: read_room refused (${JSON.stringify(out)})`);
  };
  await reads(agent, room);
  const as = async (email: string, width: number, lang: "pt" | "en" = "pt") => {
    const context = await browser.newContext({
      viewport: { width, height: width < 500 ? 844 : 900 },
      locale: lang === "en" ? "en-US" : "pt-BR",
      deviceScaleFactor: 2, // the close-ups are read at 2×
      ...(width < 500 ? { isMobile: true, hasTouch: true } : {}),
    });
    await context.addCookies([
      { name: "dev_as", value: encodeURIComponent(email), url: base },
      ...(lang === "en" ? [{ name: "vb_lang", value: "en", url: base }] : []),
    ]);
    return context;
  };
  /** Opening a room reads it (the person's read point), then the tab goes away. */
  const visit = async (path: string, email = bruno) => {
    const page = await (await as(email, 1440)).newPage();
    await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    await page.context().close();
  };
  await visit(`/b/${room}`);
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  /** The open popover and the faces it came from, close up (2× for the review). */
  const crop = async (page: Page, file: string) => {
    const tip = await page.locator('[role="tooltip"]').boundingBox();
    const stack = await page
      .locator("[data-message-footer] button[aria-expanded=true]")
      .boundingBox();
    if (!tip || !stack) throw new Error(`receipts: no popover for ${file}`);
    const x = Math.min(tip.x, stack.x) - 16,
      y = Math.min(tip.y, stack.y) - 16;
    await page.screenshot({
      path: join(out, file),
      clip: {
        x,
        y,
        width: Math.max(tip.x + tip.width, stack.x + stack.width) + 16 - x,
        height: Math.max(tip.y + tip.height, stack.y + stack.height) + 16 - y,
      },
    });
    shots.push(file);
  };
  const faces = (page: Page, message: string) =>
    page
      .locator("[data-chat-message]", { hasText: message })
      .last() // the DM stays between runs: its newest line
      .locator("[data-reader-read]:visible")
      .count();
  const expectFaces = async (page: Page, message: string, n: number) => {
    // The room pushes receipts at most every ~2s.
    for (let i = 0; i < 20 && (await faces(page, message)) !== n; i++)
      await page.waitForTimeout(300);
    if ((await faces(page, message)) !== n)
      throw new Error(
        `receipts: "${message}" has ${await faces(page, message)} faces, not ${n}`,
      );
  };
  const desk = await (await as(ana, 1440)).newPage();
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await expectFaces(desk, "layout novo", 2);
  // The room's "Começando a sala" card sits over the first message's popover: closed, as a used room has it.
  await desk
    .locator("[data-agent-banners]")
    .getByRole("button", { name: "Fechar" })
    .first()
    .click();
  await desk.mouse.move(0, 0);
  await shot(desk, "receipts-person-agent-1440.png");
  await desk
    .locator("[data-message-footer] button[aria-expanded]")
    .first()
    .hover();
  await desk.locator("[data-readers-seen-by]").waitFor();
  await shot(desk, "receipts-popover-1440.png");
  await crop(desk, "receipts-popover-crop.png");
  // In English, and the way a hand goes: from the faces up to the popover, slowly. It must stay open on the way.
  const english = await (await as(ana, 1440, "en")).newPage();
  await english.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await expectFaces(english, "layout novo", 2);
  const trigger = english
    .locator("[data-chat-message]", { hasText: "layout novo" })
    .locator("[data-message-footer] button[aria-expanded]");
  const from = (await trigger.boundingBox())!;
  await english.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  const tipBox = (await english.locator('[role="tooltip"]').boundingBox())!;
  await english.mouse.move(
    tipBox.x + tipBox.width / 2,
    tipBox.y + tipBox.height / 2,
    { steps: 12 },
  );
  await english.waitForTimeout(400);
  if (!(await english.locator('[role="tooltip"]').isVisible()))
    throw new Error("receipts: the popover closed on the way to it");
  if (
    (await english.locator("[data-readers-seen-by]").textContent())?.trim() !==
    "Seen by"
  )
    throw new Error("receipts: the English title is not Seen by");
  await english.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await crop(english, "receipts-popover-en-crop.png");
  await english.context().close();
  await desk.mouse.move(0, 0);
  await agent("post", {
    room_id: room,
    text: "Revisei: no tema escuro os botões da home estão sem contraste. Ajusto?",
  });
  await expectFaces(desk, "sem contraste", 0);
  await shot(desk, "receipts-live-before-1440.png");
  await visit(`/b/${room}`);
  await expectFaces(desk, "sem contraste", 1);
  await expectFaces(desk, "layout novo", 1);
  await shot(desk, "receipts-live-after-1440.png");
  const phone = await (await as(ana, 390)).newPage();
  await phone.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await expectFaces(phone, "sem contraste", 1);
  await shot(phone, "receipts-390.png");
  await phone.context().close();

  // A message many saw: six people and six agents of different clients. The stack keeps three faces and +9; the
  // popover keeps about six rows and scrolls inside.
  const crowd = [
    "Carla Dias",
    "Davi Rocha",
    "Elisa Prado",
    "Fábio Nunes",
    "Gabi Melo",
  ].map((n) => ({
    name: n,
    email: `${n
      .split(" ")[0]
      .normalize("NFD")
      .replace(/[^a-z]/gi, "")
      .toLowerCase()}-${Date.now().toString(36)}@example.test`,
  }));
  const { id: busy } = await post("/api/books", { title: "Lançamento" });
  for (const p of crowd) {
    await post("/api/me", { name: p.name }, p.email);
    await post(`/api/books/${busy}/members`, { email: p.email });
    await post(`/api/books/${busy}/invite`, { yes: true }, p.email);
  }
  await post(`/api/books/${busy}/members`, { email: bruno });
  await post(`/api/books/${busy}/invite`, { yes: true }, bruno);
  const busySay = (text: string, email = ana) =>
    post(`/api/books/${busy}/post`, { text, thread: "main" }, email);
  await busySay("Bom dia, time!");
  await busySay("Bom dia!", crowd[0].email);
  await busySay("Bom dia.", crowd[1].email);
  await busySay(
    "O lançamento é sexta às 10h. Cada um confirma sua parte aqui?",
  );
  const clients = [
    "Codex",
    "Gemini CLI",
    "Claude Code",
    "Cursor",
    "Claude Code",
  ];
  await reads(agent, busy);
  for (const [i, p] of crowd.entries())
    await reads(await connectTestAgent(p.email, clients[i]), busy, p.email);
  await Promise.all(
    [bruno, ...crowd.map((p) => p.email)].map((e) => visit(`/b/${busy}`, e)),
  );
  await desk.goto(`${base}/b/${busy}`, { waitUntil: "networkidle" });
  await expectFaces(desk, "confirma sua parte", 3);
  const more = desk
    .locator("[data-chat-message]", { hasText: "confirma sua parte" })
    .locator("[data-avatar-stack-more]:visible");
  await more.waitFor();
  if ((await more.textContent())?.trim() !== "+9")
    throw new Error(
      `receipts: the busy stack shows ${await more.textContent()}, not +9`,
    );
  await desk
    .locator("[data-agent-banners]")
    .getByRole("button", { name: "Fechar" })
    .first()
    .click()
    .catch(() => {});
  await desk.mouse.move(0, 0);
  await desk
    .locator("[data-chat-message]", { hasText: "confirma sua parte" })
    .locator("[data-message-footer] button[aria-expanded]")
    .hover();
  await desk.locator("[data-readers-list]").waitFor();
  const list = desk.locator("[data-readers-list]");
  const rows = await list.locator("[data-reader-row]").count();
  const { scroll, client } = await list.evaluate((el) => ({
    scroll: el.scrollHeight,
    client: el.clientHeight,
  }));
  if ((await list.locator("[data-readers-label]").count()) !== 2)
    throw new Error(
      "receipts: the busy popover has no People and Agents labels",
    );
  if (rows !== 12 || scroll <= client || client > 200)
    throw new Error(
      `receipts: the busy popover has ${rows} rows, ${client}px of ${scroll}px`,
    );
  await shot(desk, "receipts-many-1440.png");
  await crop(desk, "receipts-many-crop.png");
  await list.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await crop(desk, "receipts-many-scrolled-crop.png");
  await desk.mouse.move(0, 0);

  // The same popover from every stack (Valls: one agent's face opened a popover with no title, 288px wide over the
  // text): one agent that only received a message, and agents that finished or stopped (#674), no people. Then the
  // phone: a tap on the faces.
  const { id: solo } = await post("/api/books", { title: "Checkout" });
  await post(`/api/books/${solo}/members`, { email: bruno });
  await post(`/api/books/${solo}/invite`, { yes: true }, bruno);
  await reads(agent, solo);
  const brunos = await connectTestAgent(bruno, "Codex");
  await reads(brunos, solo, bruno);
  await post(`/api/books/${solo}/post`, {
    text: "Alguém consegue revisar o checkout antes das 18h?",
    thread: "main",
  });
  // Delivered, not read: the agent's listen reports the room, it does not read it.
  await agent("wait_for_messages", { room_id: solo, timeout_seconds: 1 });
  // Its own room: a second line of Ana's would be the same run, and the run's faces go to its last line.
  const { id: duo } = await post("/api/books", { title: "Carrinho" });
  await post(`/api/books/${duo}/members`, { email: bruno });
  await post(`/api/books/${duo}/invite`, { yes: true }, bruno);
  await reads(agent, duo);
  await reads(brunos, duo, bruno);
  const later = (await post(`/api/books/${duo}/post`, {
    text: "E o carrinho, alguém pegou?",
    thread: "main",
  })) as unknown as { id: number };
  await agent("ack", { room_id: duo, message_id: later.id, status: "done" });
  await brunos("ack", { room_id: duo, message_id: later.id, status: "idle" });
  await desk.goto(`${base}/b/${solo}`, { waitUntil: "networkidle" });
  await desk
    .locator("[data-agent-banners]")
    .getByRole("button", { name: "Fechar" })
    .first()
    .click()
    .catch(() => {});
  const open = async (page: Page, message: string, tap = false) => {
    const button = page
      .locator("[data-chat-message]", { hasText: message })
      .last()
      .locator("[data-message-footer] button[aria-expanded]");
    await button.waitFor();
    if (tap) await button.tap();
    else await button.hover();
    await page.locator('[role="tooltip"] [data-readers-seen-by]').waitFor();
    if (
      (await page.locator("[data-readers-seen-by]").textContent())?.trim() !==
      "Visto por"
    )
      throw new Error(`receipts: the popover on "${message}" has no title`);
  };
  await open(desk, "revisar o checkout");
  if (
    !(await desk.locator('[role="tooltip"]').textContent())?.includes("recebeu")
  )
    throw new Error("receipts: the one-agent popover does not say recebeu");
  await shot(desk, "receipts-one-agent-1440.png");
  await crop(desk, "receipts-one-agent-crop.png");
  await desk.mouse.move(0, 0);
  await desk.goto(`${base}/b/${duo}`, { waitUntil: "networkidle" });
  await open(desk, "carrinho");
  const ended = (await desk.locator('[role="tooltip"]').textContent()) ?? "";
  if (!ended.includes("terminou") || !ended.includes("parou"))
    throw new Error(`receipts: the done/stopped popover reads "${ended}"`);
  await crop(desk, "receipts-done-stopped-crop.png");
  await desk.mouse.move(0, 0);
  const phoneSeen = await (await as(ana, 390)).newPage();
  await phoneSeen.goto(`${base}/b/${busy}`, { waitUntil: "networkidle" });
  await open(phoneSeen, "confirma sua parte", true);
  await shot(phoneSeen, "receipts-many-390.png");
  await phoneSeen.goto(`${base}/b/${solo}`, { waitUntil: "networkidle" });
  await open(phoneSeen, "revisar o checkout", true);
  await shot(phoneSeen, "receipts-one-agent-390.png");
  await phoneSeen.context().close();

  // The DM shows Bruno's read point after he opens the conversation.
  const secret = (await Bun.file(".dev.vars").text()).match(
    /^SESSION_SECRET=["']?([^"'\n]+)/m,
  )?.[1];
  if (!secret) throw new Error("receipts: SESSION_SECRET is not in .dev.vars");
  const dm = await dmId({ SESSION_SECRET: secret } as never, ana, bruno);
  await desk.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
  await send(desk, "Bruno, te mandei o link do layout no grupo.");
  await visit(`/b/${dm}`);
  await expectFaces(desk, "link do layout", 1);
  await shot(desk, "receipts-dm-1440.png");
  // Only people saw it: one group, no labels.
  await desk
    .locator("[data-chat-message]", { hasText: "link do layout" })
    .last()
    .locator("[data-message-footer] button[aria-expanded]")
    .hover();
  await desk.locator("[data-readers-list]").waitFor();
  if (await desk.locator("[data-readers-label]").count())
    throw new Error("receipts: a popover of only people shows group labels");
  await crop(desk, "receipts-only-people-crop.png");
  await desk.mouse.move(0, 0);
  await desk.context().close();
}

/**
 * A DM with a new message (--dmunread, Gimenes): a colleague (dev_as) who shares the test room writes to the test
 * email, which then opens its own DM ("Você") at 1440 px: the whole page and the corner with the rail and the DM list.
 * The rail's DM avatar keeps its red number; Bia's row in the list has no dot on its left. The run fails if the
 * number does not show, or (without --before) if the dot does.
 */
async function dmUnreadScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const { email, dm: self } = (await me.clone().json()) as {
    email: string;
    dm: string;
  };
  const bia = `bia@${email.split("@")[1]}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${bia}', 'Bia de Teste'); INSERT OR IGNORE INTO members (book_id, email) VALUES ('${room}', '${bia}')`}`.quiet();
  const secret = (await Bun.file(".dev.vars").text()).match(
    /^SESSION_SECRET=["']?([^"'\n]+)/m,
  )?.[1];
  if (!secret) throw new Error("dmunread: SESSION_SECRET is not in .dev.vars");
  const dm = await dmId({ SESSION_SECRET: secret } as never, email, bia);
  const other = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await other.addCookies([{ name: "dev_as", value: bia, url: base }]);
  const writer = await other.newPage();
  await writer.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
  await send(writer, "Oi! Mensagem de teste na DM.");
  await other.close();
  const desk = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await desk.addCookies([{ name: "dev_as", value: email, url: base }]);
  const page = await desk.newPage();
  // The DM list is the sidebar of a DM: your own ("Você"), so Bia's row is not the selected one.
  await page.goto(`${base}/b/${self}`, { waitUntil: "networkidle" });
  const row = page.locator(`[data-dm="${dm}"]`).first();
  await row.waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, "dm-unread-1440.png") });
  await page.screenshot({
    path: join(out, "dm-unread-corner.png"),
    clip: { x: 0, y: 0, width: 345, height: 250 },
  });
  shots.push("dm-unread-1440.png", "dm-unread-corner.png");
  const count = await page
    .locator(`[data-rail-dm="${dm}"] [data-rail-dm-count]`)
    .count();
  const dot = await row.locator('[data-room-badge^="unread"]').count();
  await desk.close();
  if (!count) throw new Error("dmunread: the rail's DM has no red number");
  if (dot && !flag("before"))
    throw new Error("dmunread: the DM row still has the left dot");
}

/**
 * "Sent via" (--sent-via): captures message sources from web, iOS and the CLI agent, and the account
 * without the retired switches. A message with no known source has no label.
 */
async function sentViaScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const post = async (path: string, body: unknown) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(`sent-via: ${path} answered ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  };
  // The deco-chat CLI says its version; the oldest one that the room tools take is enough here.
  const agent = await connectTestAgent(email, "Claude Code (test)", {
    "x-deco-chat-cli": MIN_CLI,
  });
  const { room_id } = (await agent("create_room", {
    title: "De onde veio",
  })) as { room_id: string };
  await agent.switchOn(room_id);
  const model = "Claude Opus 5.5";
  const writer = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await writer.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
  // The agent's posts come between the test email's, so each message starts a group and has its own name line.
  const messages: [text: string, label: string | null][] = [
    ["Mandei esta do computador.", "via Decochat Web"],
    ["Li. Rodo os testes e volto.", `via Decochat CLI · ${model}`],
    ["E esta do celular, a caminho.", "via Decochat for iOS"],
    ["Os testes passaram.", `via Decochat CLI · ${model}`],
    ["Mensagem de um cliente sem origem informada.", null],
  ];
  await send(writer, messages[0][0]);
  await agent("post", { room_id, text: messages[1][0], model });
  await post(`/api/books/${room_id}/post`, {
    text: messages[2][0],
    thread: "main",
    sent_via: "ios",
  });
  await agent("post", { room_id, text: messages[3][0], model });
  await post(`/api/books/${room_id}/post`, {
    text: messages[4][0],
    thread: "main",
  });
  await writer.close();
  for (const [width, lang] of [
    [1440, "pt"],
    [390, "en"],
  ] as const)
    for (const scheme of ["light", "dark"] as const) {
      const phone = width < 500;
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        locale: lang === "en" ? "en-US" : "pt-BR",
        colorScheme: scheme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      const tag = `${scheme}-${width}`;
      await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
      await page
        .locator("[data-chat-message]", { hasText: messages[4][0] })
        .waitFor({ timeout: 10000 });
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, `sent-via-room-${tag}.png`) });
      shots.push(`sent-via-room-${tag}.png`);
      for (const [text, label] of messages) {
        const message = page.locator("[data-chat-message]", {
          hasText: text,
        });
        const via = message.locator("[data-sent-via]");
        if (label === null) {
          if (await via.count())
            throw new Error(
              `sent-via ${tag}: "${text}" has a label without a known source`,
            );
          continue;
        }
        if ((await via.count()) !== 1)
          throw new Error(`sent-via ${tag}: "${text}" has no label`);
        // What shows: "· via …" next to the time; on the phone, the line under the name, without the dot.
        const shown = await via.evaluate((node) => ({
          text: (node as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
          cut: node.scrollWidth > node.clientWidth,
        }));
        const wanted = phone ? label : `· ${label}`;
        if (shown.text !== wanted || shown.cut)
          throw new Error(
            `sent-via ${tag}: "${text}" shows "${shown.text}"${shown.cut ? " (cut)" : ""}, not "${wanted}"`,
          );
        const [time, box] = await Promise.all([
          message.locator("[data-message-head] time").first().boundingBox(),
          via.boundingBox(),
        ]);
        const placed =
          !!time &&
          !!box &&
          (phone
            ? box.y >= time.y + time.height - 2
            : Math.abs(time.y + time.height / 2 - (box.y + box.height / 2)) <=
              2);
        if (!placed)
          throw new Error(
            `sent-via ${tag}: the label of "${text}" is not ${phone ? "under the name" : "next to the time"}`,
          );
      }
      await page.goto(`${base}/settings`, { waitUntil: "networkidle" });
      const account = page.locator(
        'section[aria-label="Account"], section[aria-label="Conta"]',
      );
      await account.scrollIntoViewIfNeeded();
      if (
        await account
          .locator("[data-message-via-setting], [data-read-receipts-setting]")
          .count()
      )
        throw new Error(
          `sent-via ${tag}: the account still has a retired switch`,
        );
      await page.screenshot({
        path: join(out, `sent-via-settings-${tag}.png`),
      });
      shots.push(`sent-via-settings-${tag}.png`);
      await context.close();
    }
}

/** --pinned: the starred rooms on the rail under the cube (PinnedRooms), in the order of the stars, and the hover list
 *  of one of them with only its own threads; a click on a row opens the thread. The star closes their folder, a reload
 *  keeps it closed, and a click opens it again. */
async function pinnedScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const make = async (title: string) => {
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title }),
    });
    return ((await made.json()) as { id: string }).id;
  };
  const star = (id: string, favorite: boolean) =>
    fetch(`${base}/api/books/${id}/favorite`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ favorite }),
    });
  const product = await make("Produto de teste");
  const marketing = await make("Marketing de teste");
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  try {
    await page.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
    const threads = ["Pagamentos com Pix", "Deploy da API nova"].map(
      (title) => ({ id: crypto.randomUUID().slice(0, 8), title }),
    );
    await commands(
      page,
      product,
      threads.flatMap((thread) => [
        { t: "epic", title: thread.title, id: thread.id },
        {
          t: "msg",
          thread: thread.id,
          text: `Abri esta thread: ${thread.title}.`,
          client_id: crypto.randomUUID(),
        },
      ]),
    );
    // A thread of yours in another room: never in Produto's list.
    const other = crypto.randomUUID().slice(0, 8);
    await commands(page, room, [
      { t: "epic", title: "Thread de outra sala", id: other },
      {
        t: "msg",
        thread: other,
        text: "Esta é de outra sala.",
        client_id: crypto.randomUUID(),
      },
    ]);
    for (const id of [product, room, marketing]) await star(id, true);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      const tiles = page.locator("[data-pinned-rooms] [data-pinned-room]");
      await tiles.nth(2).waitFor();
      assert.deepEqual(
        await tiles.evaluateAll((rows) =>
          rows.map((row) => row.getAttribute("data-pinned-room")),
        ),
        [product, room, marketing],
        "the pins, in the order of the stars",
      );
      if (scheme === "light") {
        await page.mouse.move(700, 450);
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, "pinned-rail-1440.png") });
        shots.push("pinned-rail-1440.png");
      }
      await page.locator(`[data-pinned-room="${product}"] a`).hover();
      const list = page.locator(`[data-pinned-room-threads="${product}"]`);
      await list.getByText(threads[1]!.title, { exact: true }).waitFor();
      assert.equal(
        await list.getByText("Thread de outra sala").count(),
        0,
        "only the room's own threads",
      );
      await page.waitForTimeout(300);
      await page.screenshot({
        path: join(out, `pinned-hover-1440-${scheme}.png`),
      });
      shots.push(`pinned-hover-1440-${scheme}.png`);
    }
    await page
      .locator(`[data-pinned-room-threads="${product}"]`)
      .getByText(threads[0]!.title, { exact: true })
      .click();
    await page.waitForURL((url) => url.href.includes(threads[0]!.id));
    // The star closes the folder (only the star), and it stays closed after a reload; a click opens it again.
    const starButton = page.locator("[data-pinned-star]");
    await starButton.click();
    await page.mouse.move(700, 450);
    await page.locator("[data-pinned-rooms]").waitFor({ state: "detached" });
    assert.equal(await starButton.getAttribute("aria-expanded"), "false");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      await starButton.waitFor();
      assert.equal(
        await page.locator("[data-pinned-rooms]").count(),
        0,
        "the folder stays closed after a reload",
      );
      await page.waitForTimeout(300);
      await page.screenshot({
        path: join(out, `pinned-closed-1440-${scheme}.png`),
      });
      shots.push(`pinned-closed-1440-${scheme}.png`);
    }
    await starButton.click();
    await page
      .locator("[data-pinned-rooms] [data-pinned-room]")
      .nth(2)
      .waitFor();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.mouse.move(700, 450);
      await page.waitForTimeout(300);
      await page.screenshot({
        path: join(out, `pinned-open-1440-${scheme}.png`),
      });
      shots.push(`pinned-open-1440-${scheme}.png`);
    }
  } finally {
    await page.close();
    for (const id of [product, room, marketing]) await star(id, false);
  }
}

/** --quiet-rooms: the rail shows the rooms where your agent is on, starred or unread (Gui, deco.chat thread ee29f46e;
 *  web/features/app-navigation/railActivity.ts). A folder "Clientes" with two starred rooms and two quiet ones; three
 *  quiet rooms outside folders. At 1440 px, light and dark: the rail folded, the folder's "+2" open in place, and
 *  "Outras salas (N)" opening Cmd+K with only those rooms and "Ligar agent". The run fails if a count is wrong. */
async function quietRoomsScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const post = (path: string, body: unknown) =>
    fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify(body),
    });
  const make = async (title: string) =>
    ((await (await post("/api/books", { title })).json()) as { id: string }).id;
  const titles = [
    "Plano do Q1",
    "Paridade do layout",
    "Review #1308",
    "Webhook do PR feed",
    "Roadmap de janeiro",
    "Marketing",
    "Arquivo 2025",
  ];
  const ids: string[] = [];
  for (const title of titles) ids.push(await make(title));
  const [q1, layout, review, webhook, roadmap, marketing, old] = ids as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  // Active: Plano do Q1 and Webhook do PR feed are starred. The rest is quiet (no agent on in a dev room).
  await post(`/api/books/${q1}/favorite`, { favorite: true });
  await post(`/api/books/${webhook}/favorite`, { favorite: true });
  const me = (await (await fetch(`${base}/api/me`)).json()) as {
    books: { id: string; dm?: string | null }[];
  };
  const others = me.books
    .filter((book) => !book.dm && !ids.includes(book.id) && book.id !== room)
    .map((book) => ({ room: book.id }));
  const clientes = "fquietcli01";
  const rail = [
    { room },
    { folder: clientes, rooms: [q1, layout, webhook, review] },
    { room: roadmap },
    { room: marketing },
    { room: old },
    ...others,
  ];
  assert.equal((await post("/api/rail", { items: rail })).status, 200);
  await post(`/api/rail/folders/${clientes}`, {
    name: "Clientes",
    tint: "blue",
  });
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  try {
    for (const scheme of ["light", "dark"] as const) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        colorScheme: scheme,
        locale: "pt-BR",
      });
      page.setDefaultTimeout(90_000); // a busy dev server answers late
      try {
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        const tile = page.locator(
          `[data-rail-folder="${clientes}"] [data-rail-folder-tile]`,
        );
        await tile.waitFor();
        if (
          !(await page
            .locator(`[data-rail-folder="${clientes}"][data-open]`)
            .count())
        )
          await tile.click();
        const inFolder = page.locator(
          `[data-rail-folder="${clientes}"] [data-rail-quiet]`,
        );
        const loose = page.locator("[data-rail-quiet-loose] [data-rail-quiet]");
        await inFolder.waitFor();
        assert.equal((await inFolder.textContent())?.trim(), "+2");
        assert.equal(
          await page.locator(`[data-rail-member="${layout}"]`).count(),
          0,
        );
        await shot(page, `quiet-rooms-1440-${scheme}.png`);
        await inFolder.click();
        await page.locator(`[data-rail-member="${layout}"]`).waitFor();
        await page.mouse.move(900, 450);
        await shot(page, `quiet-rooms-folder-open-1440-${scheme}.png`);
        await inFolder.click();
        await loose.click();
        const dialog = page.locator("[data-search]");
        await dialog.waitFor();
        for (const id of [roadmap, marketing, old])
          await dialog.locator(`[data-agent-switch="${id}"]`).waitFor();
        assert.equal(
          await dialog.locator(`[data-search-row="${q1}"]`).count(),
          0,
        );
        await shot(page, `quiet-rooms-others-1440-${scheme}.png`);
        await page.keyboard.press("Escape");
      } finally {
        await page.close();
      }
    }
  } finally {
    await post(`/api/books/${q1}/favorite`, { favorite: false });
    await post(`/api/books/${webhook}/favorite`, { favorite: false });
  }
}

/** --folders: the rail's folders as in Pamela's approved mock "pastas" (docs/design.md, "Folders on the rail"). At
 *  1440 px, light and dark: the folder menu, "Cor da pasta ›", the name field (double click), "Excluir pasta" with its
 *  notice and "Desfazer", "Mover para pasta ›" on a room in a folder, "Nova pasta…" with its empty name field, the
 *  drag hints (mock "pastas-descoberta": on a room, on a folder, out of a folder) and, with no folder, "Mover para
 *  pasta ›" with "Você ainda não tem pastas". At 390 px, light and dark: the phone's room menu with "Mover para pasta
 *  ›" (a phone has no rail). */
async function foldersScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const post = (path: string, body: unknown) =>
    fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify(body),
    });
  const make = async (title: string) =>
    ((await (await post("/api/books", { title })).json()) as { id: string }).id;
  const titles = [
    "Plano do Q1",
    "Paridade do layout",
    "Review #1308",
    "Webhook do PR feed",
    "Roadmap de janeiro",
    "Marketing",
  ];
  const ids: string[] = [];
  for (const title of titles) ids.push(await make(title));
  const [q1, layout, review, webhook, roadmap, marketing] = ids as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const me = (await (await fetch(`${base}/api/me`)).json()) as {
    books: { id: string; dm?: string | null }[];
  };
  const others = me.books
    .filter((book) => !book.dm && !ids.includes(book.id) && book.id !== room)
    .map((book) => ({ room: book.id }));
  const clientes = "fclientes01",
    lancamentos = "flancament01";
  const rail = [
    { room },
    { folder: clientes, rooms: [q1, layout, review] },
    { room: webhook },
    { folder: lancamentos, rooms: [roadmap, marketing] },
    ...others,
  ];
  assert.equal((await post("/api/rail", { items: rail })).status, 200);
  await post(`/api/rail/folders/${clientes}`, {
    name: "Clientes",
    tint: "blue",
  });
  await post(`/api/rail/folders/${lancamentos}`, {
    name: "Lançamentos",
    tint: "orange",
  });
  const folder = (page: Page, id: string) =>
    page.locator(`[data-rail-folder="${id}"] [data-rail-folder-tile]`);
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  try {
    for (const scheme of ["light", "dark"] as const) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        colorScheme: scheme,
        locale: "pt-BR",
      });
      page.setDefaultTimeout(90_000); // a busy dev server answers late
      try {
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        await folder(page, clientes).waitFor();
        // 1 · The folder menu: Renomear first, Excluir in red.
        await folder(page, clientes).click({ button: "right" });
        const menu = page.locator(`[data-folder-menu="${clientes}"]`);
        await menu.waitFor();
        assert.deepEqual(
          (await menu.locator('[role="menuitem"]').allTextContents()).map(
            (text) => text.trim(),
          ),
          [
            "Renomear pastaF2",
            "Cor da pasta",
            "Marcar pasta como lida",
            "Reordenar",
            "Fechar todas as pastas",
            "Excluir pasta",
          ],
        );
        await shot(page, `folders-menu-1440-${scheme}.png`);
        await menu.locator("[data-folder-menu-color]").hover();
        await page.locator("[data-folder-menu-colors]").waitFor();
        await shot(page, `folders-color-1440-${scheme}.png`);
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        await menu.waitFor({ state: "detached" });
        // 2 · Rename inline: a double click opens the field with the name selected.
        await folder(page, clientes).dblclick();
        const field = page.locator(
          `[data-folder-name-field="${clientes}"] input`,
        );
        await field.waitFor();
        assert.equal(await field.inputValue(), "Clientes");
        await shot(page, `folders-rename-1440-${scheme}.png`);
        await page.keyboard.press("Escape");
        await field.waitFor({ state: "detached" });
        // 3 · "Mover para pasta ›" on a room in Lançamentos: the folders by name, the current one checked.
        if (
          (await page
            .locator(`[data-rail-folder="${lancamentos}"]`)
            .getAttribute("data-open")) === null
        )
          await folder(page, lancamentos).click();
        await page.waitForTimeout(400);
        await page
          .locator(`[data-rail-member="${roadmap}"] [data-room-id]`)
          .click({ button: "right" });
        await page.locator(`[data-room-menu="${roadmap}"]`).waitFor();
        await page.locator("[data-room-menu-folders]").hover();
        const move = page.locator("[data-room-menu-move]");
        await move.waitFor();
        assert.equal(
          await move
            .locator(`[data-room-menu-folder="${lancamentos}"]`)
            .getAttribute("data-current"),
          "true",
        );
        await move.locator(`[data-room-menu-folder="${clientes}"]`).hover();
        await shot(page, `folders-move-1440-${scheme}.png`);
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        // 4 · "Nova pasta…" on Webhook do PR feed: a folder with its name and the next color, its field empty.
        await page
          .locator(`[data-rail-item="${webhook}"] [data-room-id]`)
          .click({ button: "right" });
        await page.locator("[data-room-menu-folders]").hover();
        await page.locator("[data-room-menu-new-folder]").click();
        const made = page.locator("[data-folder-name-field] input");
        await made.waitFor();
        assert.equal(await made.inputValue(), "");
        await shot(page, `folders-new-1440-${scheme}.png`);
        await page.keyboard.press("Escape");
        await made.waitFor({ state: "detached" });
        await page
          .locator(`[data-rail-item="${webhook}"][data-rail-kind="room"]`)
          .waitFor();
        // Drag hints: the target's ring and what a drop does, beside the pointer. Esc cancels each drag.
        const drag = async (from: string, to: string, at: number) => {
          await page.mouse.move(700, 450);
          await page.waitForTimeout(500);
          const a = (await page.locator(from).first().boundingBox())!;
          const b = (await page.locator(to).first().boundingBox())!;
          await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
          await page.mouse.down();
          for (let i = 1; i <= 12; i++)
            await page.mouse.move(
              a.x +
                a.width / 2 +
                ((b.x + b.width / 2 - a.x - a.width / 2) * i) / 12,
              a.y +
                a.height / 2 +
                ((b.y + b.height * at - a.y - a.height / 2) * i) / 12,
            );
          await page.waitForTimeout(150);
          await page.mouse.move(b.x + b.width / 2, b.y + b.height * at + 1);
          await page.locator("[data-rail-drop-hint]").waitFor();
        };
        const letGo = async () => {
          await page.keyboard.press("Escape");
          await page.mouse.up();
          await page
            .locator("[data-rail-drop-hint]")
            .waitFor({ state: "detached" });
        };
        const hint = () => page.locator("[data-rail-drop-hint]").textContent();
        await drag(
          `[data-rail-item="${webhook}"] [data-room-id]`,
          `[data-rail-item="${room}"] [data-room-id]`,
          0.5,
        );
        assert.equal((await hint())?.trim(), "Solte para criar uma pasta");
        await shot(page, `folders-drag-combine-1440-${scheme}.png`);
        await letGo();
        await drag(
          `[data-rail-item="${webhook}"] [data-room-id]`,
          `[data-rail-folder="${clientes}"] [data-rail-folder-tile]`,
          0.5,
        );
        assert.equal((await hint())?.trim(), "Solte para mover para Clientes");
        await shot(page, `folders-drag-into-1440-${scheme}.png`);
        await letGo();
        await drag(
          `[data-rail-member="${roadmap}"] [data-room-id]`,
          `[data-rail-item="${webhook}"] [data-room-id]`,
          0.1,
        );
        assert.equal((await hint())?.trim(), "Solte para tirar de Lançamentos");
        await shot(page, `folders-drag-out-1440-${scheme}.png`);
        await letGo();
        // 1 · Excluir pasta: the rooms go back in its place; the notice offers Desfazer.
        await folder(page, clientes).click({ button: "right" });
        await page.locator("[data-folder-menu-delete]").click();
        const notice = page.locator('[data-room-snackbar="notice"]', {
          hasText: "Clientes",
        });
        await notice.waitFor();
        // the notice lasts 5 s: read it and take the frame first
        assert.match(
          (await notice.textContent()) ?? "",
          /Clientes\s+excluída · 3 salas voltaram pro rail/,
        );
        await page
          .locator(`[data-rail-folder="${clientes}"]`)
          .waitFor({ state: "detached", timeout: 3000 })
          .catch(() => {}); // a slow dev server: the frame still has the notice
        await shot(page, `folders-deleted-1440-${scheme}.png`);
        await notice.locator("[data-snackbar-action]").click();
        await folder(page, clientes).waitFor();
        await page.waitForTimeout(1500);
        await page.reload({ waitUntil: "networkidle" });
        await folder(page, clientes).waitFor();
        assert.match(
          (await folder(page, clientes).getAttribute("aria-label")) ?? "",
          /^Clientes · 3 salas/,
        );
        await page.mouse.move(700, 450);
        await shot(page, `folders-undone-1440-${scheme}.png`);
      } finally {
        await page.close();
      }
    }
    for (const scheme of ["light", "dark"] as const) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        colorScheme: scheme,
        locale: "pt-BR",
      });
      page.setDefaultTimeout(90_000); // a busy dev server answers late
      try {
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.locator("[data-phone-tabs]").waitFor();
        await page.locator("[data-phone-tab=rooms]").click();
        await page.locator("[data-home-tab=rooms]").waitFor();
        // the Salas tab's list (the rail is not on a phone)
        await page
          .locator(`[data-home-chat="${roadmap}"]`)
          .click({ button: "right" });
        await page.locator(`[data-room-menu="${roadmap}"]`).waitFor();
        await page.locator("[data-room-menu-folders]").click();
        await page.locator("[data-room-menu-move]").waitFor();
        await shot(page, `folders-move-390-${scheme}.png`);
      } finally {
        await page.close();
      }
    }
    // No folder yet: "Mover para pasta ›" is still there, with a muted line and "Nova pasta…".
    const allFolders = (
      (await (await fetch(`${base}/api/me`)).json()) as {
        books: { id: string; dm?: string | null }[];
      }
    ).books
      .filter((book) => !book.dm)
      .map((book) => ({ room: book.id }));
    assert.equal((await post("/api/rail", { items: allFolders })).status, 200);
    for (const scheme of ["light", "dark"] as const) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        colorScheme: scheme,
        locale: "pt-BR",
      });
      page.setDefaultTimeout(90_000); // a busy dev server answers late
      try {
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        await page
          .locator(`[data-rail-item="${webhook}"] [data-room-id]`)
          .click({ button: "right" });
        await page.locator("[data-room-menu-folders]").hover();
        await page.locator("[data-room-menu-no-folders]").waitFor();
        await page.locator("[data-room-menu-new-folder]").hover();
        await shot(page, `folders-none-1440-${scheme}.png`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await post("/api/rail", {
      items: [{ room }, ...ids.map((id) => ({ room: id })), ...others],
    });
  }
}

/** --favorites: the star on a room (the sidebar's header, Cmd+K) and Favoritos on top of the desktop sidebar, only in the Inbox. */
async function favoritesScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const make = async (title: string) => {
    const made = await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title }),
    });
    return ((await made.json()) as { id: string }).id;
  };
  const marketing = await make("Marketing de teste");
  await make("Projeto Alfa de teste");
  try {
    const shot = async (page: Page, file: string) => {
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    for (const [locale, lang] of [
      ["pt-BR", "pt"],
      ["en-US", "en"],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale,
      });
      const page = await context.newPage();
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      const star = page.locator(
        `[data-room-bar] [data-favorite-star="${room}"]`,
      );
      const section = page.locator("[data-favorite-rooms]");
      await star.waitFor();
      if (lang === "pt") {
        assert.equal(await star.getAttribute("aria-pressed"), "false");
        assert.equal(
          await section.locator(`[data-favorite-room="${room}"]`).count(),
          0,
          "no star yet: not in Favoritos",
        );
        await star.hover();
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, "favorites-star-1440.png") });
        shots.push("favorites-star-1440.png");
        await star.click();
        await page.waitForFunction(
          (id) =>
            document
              .querySelector(`[data-room-bar] [data-favorite-star="${id}"]`)
              ?.getAttribute("aria-pressed") === "true",
          room,
        );
        // Favoritos is only in the Inbox (Pedro, #831): a room's sidebar has the star, not the list.
        await page.waitForTimeout(600);
        assert.equal(
          await section.count(),
          0,
          "a room's sidebar shows no Favoritos",
        );
        await shot(page, "favorites-room-1440.png");
        // Cmd+K: three letters find the room, its star puts it in Favoritos (Pedro, #8225).
        await page.keyboard.press("ControlOrMeta+k");
        const field = page.locator('[data-search] input[role="combobox"]');
        await field.waitFor();
        await field.fill("Mar");
        const row = page.locator(`[data-search-row="${marketing}"]`);
        await row.waitFor();
        await row.hover();
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, "favorites-cmdk-1440.png") });
        shots.push("favorites-cmdk-1440.png");
        const rowStar = row.locator(`[data-favorite-star="${marketing}"]`);
        await rowStar.click();
        await page.waitForFunction(
          (id) =>
            document
              .querySelector(`[data-search-row="${id}"] [data-favorite-star]`)
              ?.getAttribute("aria-pressed") === "true",
          marketing,
        );
        await page.waitForTimeout(400);
        await page.screenshot({
          path: join(out, "favorites-cmdk-starred-1440.png"),
        });
        shots.push("favorites-cmdk-starred-1440.png");
        await page.keyboard.press("Escape");
        // The Inbox has them on top, saved on the server, in the order they were starred.
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.locator(`[data-favorite-room="${marketing}"]`).waitFor();
        assert.deepEqual(
          (
            await section
              .locator("[data-favorite-room]")
              .evaluateAll((rows) =>
                rows.map((row) => row.getAttribute("data-favorite-room")),
              )
          ).slice(-2),
          [room, marketing],
        );
        await page.locator(`[data-favorite-room="${marketing}"]`).hover();
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(out, "favorites-home-1440.png") });
        shots.push("favorites-home-1440.png");
        // Another place in the sidebar (Você, your own DM): no Favoritos.
        const self = page.locator("[data-dm-nav] li[data-dm] > a").first();
        await self.click();
        await page.waitForTimeout(900);
        assert.equal(await section.count(), 0, "a DM shows no Favoritos");
        await shot(page, "favorites-dm-1440.png");
        // Back in the Inbox, the row's star takes it out.
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.locator(`[data-favorite-room="${marketing}"]`).hover();
        await page
          .locator(`[data-favorite-room="${marketing}"] [data-favorite-star]`)
          .click();
        await page
          .locator(`[data-favorite-room="${marketing}"]`)
          .waitFor({ state: "detached" });
        await shot(page, "favorites-home-removed-1440.png");
      } else {
        await page.waitForTimeout(600);
        assert.equal(
          await section.count(),
          0,
          "a room's sidebar shows no Favoritos",
        );
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.locator(`[data-favorite-room="${room}"]`).waitFor();
        await shot(page, "favorites-home-en-1440.png");
      }
      await context.close();
    }
    // Phones are unchanged: no Favoritos and no star (Pedro: desktop only for now).
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await phone.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await phone
      .locator("[data-chat-message]", {
        hasText: "Última mensagem curta de teste.",
      })
      .first()
      .waitFor();
    assert.equal(
      await phone.locator("[data-favorite-rooms]:visible").count(),
      0,
    );
    assert.equal(
      await phone.locator("[data-favorite-star]:visible").count(),
      0,
    );
    await phone.screenshot({ path: join(out, "favorites-room-390.png") });
    shots.push("favorites-room-390.png");
    await phone.close();
  } finally {
    for (const id of [room, marketing]) {
      const result = await fetch(`${base}/api/books/${id}/favorite`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: base },
        body: JSON.stringify({ favorite: false }),
      });
      assert.equal(result.ok, true, `clear test favorite ${id}`);
    }
  }
}

/** A live pin opened from Fixados at 1440 px: its window is the viewport's, never clipped by the sidebar column. */
async function livePinScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await commands(page, room, [
    {
      t: "pin.add",
      kind: "live",
      ref: `${base}/llms.txt`,
      title: "Página de teste",
    },
  ]);
  const pins = page.locator("[data-room-sidebar] [data-list-pill=pins]");
  await pins.waitFor();
  if ((await pins.getAttribute("aria-pressed")) !== "true") await pins.click();
  await page
    .locator('[data-room-sidebar] [data-pin-kind="live"] button')
    .click();
  const frame = page.locator("[data-live-frame]");
  await frame.waitFor();
  // The screen first, so a run on the old code (--name before) still saves what went wrong.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, "livepin-1440.png") });
  shots.push("livepin-1440.png");
  assert.equal(
    await page.locator("[data-room-sidebar] [data-live-frame]").count(),
    0,
    "the live window is not inside the sidebar",
  );
  const box = (await frame.boundingBox())!;
  assert.ok(
    box.x >= 0 && box.x + box.width <= 1440 && box.width > 720,
    `the live window fits the viewport: ${JSON.stringify(box)}`,
  );
  await page.close();
}

/**
 * The emoji picker with every emoji (--emoji): the composer's 🙂 at 1440 px in Portuguese (the full list by category
 * and its jump bar, the jump to Animais e natureza, a search in Portuguese and in English, Recentes after a pick) and at 390 px
 * in English (the sheet, and a jump to Comida e bebida). The run fails if the list has fewer than 1900 emojis or if "gato"
 * does not find a cat first.
 */
async function emojiScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  // The desktop in Portuguese (the names and the categories), the phone in English.
  const desk = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await desk.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  const popover = desk.locator('[data-emoji-picker="popover"]');
  const openDesk = async () => {
    const started = Date.now();
    await desk.locator("[data-composer-emoji]").click();
    await popover.locator("[data-emoji-grid][data-emoji-loaded]").waitFor();
    return Date.now() - started;
  };
  const opened = await openDesk();
  const count = await popover.locator("[data-emoji]").count();
  console.log(`emoji picker: ${count} emojis, open to full list ${opened} ms`);
  assert.ok(count > 1900, `the picker lists every emoji (${count})`);
  await desk.mouse.move(0, 0);
  await shot(desk, "emoji-1440.png");
  await popover.locator('[data-emoji-jump-to="nature"]').click();
  await shot(desk, "emoji-nature-1440.png");
  // Scroll the whole list: the frames that the browser drew while it scrolled 1900 emojis.
  const frames = await desk.evaluate(async () => {
    const grid = document.querySelector<HTMLElement>(
      '[data-emoji-picker="popover"] [data-emoji-grid]',
    )!;
    grid.scrollTop = 0;
    let count = 0;
    const end = performance.now() + 1500;
    await new Promise<void>((done) => {
      const step = () => {
        count++;
        grid.scrollTop += (grid.scrollHeight - grid.clientHeight) / 90;
        if (performance.now() < end) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
    return Math.round(count / 1.5);
  });
  console.log(`emoji picker: ${frames} frames per second while it scrolls`);
  const search = popover.locator("input");
  await search.fill("gato");
  assert.equal(
    await popover.locator("[data-emoji]").first().getAttribute("data-emoji"),
    "🐈",
    '"gato" finds a cat first',
  );
  await shot(desk, "emoji-search-gato-1440.png");
  await search.fill("dog");
  await shot(desk, "emoji-search-dog-1440.png");
  await search.fill("coração");
  await search.press("Enter");
  await popover.waitFor({ state: "detached" });
  await openDesk();
  await popover.locator('[data-emoji-category="recent"]').waitFor();
  await desk.mouse.move(0, 0);
  await shot(desk, "emoji-recent-1440.png");
  await desk.keyboard.press("Escape");
  await desk.close();
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await phone.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await phone.locator("[data-composer-emoji]").click();
  const sheet = phone.locator('[data-emoji-picker="sheet"]');
  await sheet.locator("[data-emoji-grid][data-emoji-loaded]").waitFor();
  await phone.waitForTimeout(250);
  await shot(phone, "emoji-sheet-390.png");
  await sheet.locator('[data-emoji-jump-to="food"]').click();
  await shot(phone, "emoji-sheet-food-390.png");
  await phone.close();
}

/** --prodcard: the deploy card at a thread's end with its × (Valls: several PRs to prod in one thread). A test agent
 *  records a deploy in a thread where you then ask for a change ("correções em andamento"). At 1440 px it saves the
 *  card, the × with its tooltip, the thread after the ×, the same after a reload (kept on this device), and the card
 *  back after the agent verifies the deploy (a new stage). The run fails if the × does not hide it, a reload brings it
 *  back, or the verification does not. */
async function prodCardScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const email = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const agent = await connectTestAgent(email, "Claude Code (test)");
  const { room_id } = (await agent("create_room", {
    title: "Deploys",
  })) as { room_id: string };
  await agent.switchOn(room_id);
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  await page.goto(`${base}/b/${room_id}`, { waitUntil: "networkidle" });
  const epic = "d0000001";
  await commands(page, room_id, [
    { t: "epic", title: "Login que segura", id: epic },
    { t: "epic.status", id: epic, status: "doing" },
  ]);
  await agent("post", {
    room_id,
    thread: epic,
    text: "Subi a correção do login: PR #12 está no ar.",
  });
  await agent("update_thread", { room_id, epic_id: epic, prod: "deployed" });
  await page.goto(`${base}/b/${room_id}?t=${epic}`, {
    waitUntil: "networkidle",
  });
  await page.waitForTimeout(1100);
  await send(page, "Ainda cai depois de uma hora, pode olhar de novo?");
  const card = page.locator("[data-chat-production]");
  await card.waitFor();
  const shot = async (file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  await page.mouse.move(0, 0);
  await shot("prodcard-1440.png");
  await card.locator("[data-chat-production-dismiss]").hover();
  await shot("prodcard-x-1440.png");
  await card.locator("[data-chat-production-dismiss]").click();
  await page.mouse.move(0, 0);
  if (await card.count()) throw new Error("prodcard: the × did not hide it");
  await shot("prodcard-dismissed-1440.png");
  await page.reload({ waitUntil: "networkidle" });
  await page.locator("[data-chat-message]").first().waitFor();
  await page.waitForTimeout(800);
  if (await card.count()) throw new Error("prodcard: a reload brought it back");
  await agent("update_thread", { room_id, epic_id: epic, prod: "verified" });
  await card.waitFor({ timeout: 10000 });
  await shot("prodcard-verified-1440.png");
  await page.close();
}

/**
 * System lines (--system-lines): presence lines and @vibe's reminders in a row are one small centered line with the
 * faces of the agents they woke, and a popover lists each line (chat/SystemLine.svelte). A morning of eight reminders
 * cannot be made on local development (reminders fire on the clock), so this opens the gallery fixture
 * (web/dev/gallery/SystemLinesFixture.svelte) at 1440 px and 390 px, light and dark: the chat and the popover (a hover, a
 * tap on the phone), a flat list with one row per line. The run fails if the eight reminders, two deploy banners and two answered questions are not one row, if a
 * row of faces alone follows it, or if the popover does not list its thirteen lines.
 */
async function systemLineScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  await $`bun run build:gallery`.quiet();
  const gallery = await serveBuiltGallery("dist-gallery");
  for (const theme of ["light", "dark"] as const)
    for (const width of [1440, 390]) {
      const phone = width < 500;
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        locale: "pt-BR",
        colorScheme: theme,
        hasTouch: phone,
        isMobile: phone,
      });
      const page = await context.newPage();
      await page.goto(
        `${gallery.base}${galleryPath}?probe=system-lines&theme=${theme}`,
      );
      const group = page.locator("[data-system-line]").first();
      await group.waitFor();
      assert.equal(await group.getAttribute("data-system-line"), "13");
      assert.equal(
        await page
          .locator("[data-system-row] ~ [data-reaction-row][data-faces-only]")
          .count(),
        0,
        "a row of faces alone follows a system line",
      );
      const name = (step: string) =>
        `system-lines-${step}-${theme}-${width}.png`;
      await page.screenshot({ path: join(out, name("chat")), fullPage: true });
      shots.push(name("chat"));
      const trigger = group.locator("[data-system-trigger]");
      if (phone) await trigger.tap();
      else await trigger.hover();
      const popover = page.locator("[data-system-popover]");
      await popover.waitFor();
      assert.equal(await popover.locator("[data-system-event]").count(), 13);
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, name("popover")) });
      shots.push(name("popover"));
      // A flat list (Gimenes): no item opens or closes.
      assert.equal(await popover.locator("details, summary").count(), 0);
      await page.keyboard.press("Escape");
      await popover.waitFor({ state: "detached" });
      await context.close();
    }
  gallery.server.stop(true);
}

/** --mention-me: a colleague's message that @mentions you keeps a tinted row (Bahia, 10/12); her other message and
 *  yours stay plain. The room at 1440 px, light and dark. */
async function mentionMeScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const { email } = (await me.clone().json()) as { email: string };
  const bia = `bia@${email.split("@")[1]}`;
  await $`bunx wrangler d1 execute chat --local --command ${`INSERT OR IGNORE INTO users (email, name) VALUES ('${bia}', 'Bia de Teste'); INSERT OR IGNORE INTO members (book_id, email) VALUES ('${room}', '${bia}')`}`.quiet();
  const other = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await other.addCookies([{ name: "dev_as", value: bia, url: base }]);
  const writer = await other.newPage();
  await writer.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await commands(
    writer,
    room,
    [
      "Gastos novos no cartão: Uber R$ 48,19.",
      `@${email.split("@")[0]} esse gasto de R$ 40,00 é seu?`,
      "Mais um gasto: VG Park R$ 12,00.",
    ].map((text) => ({
      t: "msg",
      thread: "main",
      text,
      client_id: crypto.randomUUID(),
    })),
  );
  await other.close();
  for (const scheme of ["light", "dark"] as const) {
    const desk = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
    });
    await desk.addCookies([{ name: "dev_as", value: email, url: base }]);
    const page = await desk.newPage();
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await page
      .locator("[data-chat-message]", { hasText: "VG Park" })
      .first()
      .waitFor();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    const marked = page.locator("[data-mentions-me]");
    const count = await marked.count();
    const text = count ? await marked.first().innerText() : "";
    await page.screenshot({ path: join(out, `mention-me-1440-${scheme}.png`) });
    shots.push(`mention-me-1440-${scheme}.png`);
    await desk.close();
    if (count !== 1 || !text.includes("é seu?"))
      throw new Error(
        `mention-me (${scheme}): expected one tinted row, the mention; found ${count}`,
      );
  }
}

/** --org-rooms: deco organizations (Viktor, 2026-12-18), behind `?preview=orgs` (web/features/orgs/flag.ts). Studio is
 *  not reached: the page's answers are faked with test organizations. "Salas da empresa" with your organizations and their main rooms on top and a room open to an
 *  organization; the same list for a session that can't read them ("Entrar de novo"); "Nova sala" with its
 *  "Organização" picker; People with "Aberta para membros da <org>". 1440 px light and dark, and the phone's sheet. */
async function orgRoomsScreens(
  browser: import("playwright").Browser,
  shots: string[],
  room: string,
) {
  const orgs = [
    {
      id: "org_example",
      slug: "example",
      name: "Example Org",
      logo: null,
      main: room,
    },
    {
      id: "org_other",
      slug: "other",
      name: "Outra Org",
      logo: null,
      main: room,
    },
  ];
  const open = {
    id: "aaaaaaaaaaaa",
    title: "Planejamento do trimestre",
    icon: null,
    people: 4,
    opened_by: "bia@example.test",
    opened_by_name: "Bia Souza",
    opened_at: Date.now() - 3_600_000,
    new: true,
    org_id: "org_example",
  };
  const fake = async (page: Page, state: "fresh" | "none") => {
    await page.route(/\/api\/org\/rooms(\?|$)/, (route) =>
      route.fulfill({
        json: {
          domain: null,
          rooms: state === "fresh" ? [open] : [],
          orgs: state === "fresh" ? orgs : [],
          orgs_state: state,
        },
      }),
    );
    await page.route(new RegExp(`/api/books/${room}/org(\\?|$)`), (route) =>
      route.fulfill({
        json: {
          domain: "example.test",
          org: null,
          org_id: "org_example",
          org_name: "Example Org",
          org_open: true,
          org_main: false,
        },
      }),
    );
  };
  const shot = async (page: Page, file: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
      locale: "pt-BR",
    });
    const page = await context.newPage();
    await fake(page, "fresh");
    await page.goto(`${base}/b/${room}?preview=orgs`, {
      waitUntil: "networkidle",
    });
    // The company email of the test person may be a free one: the button shows for the organizations alone.
    await page.locator("[data-company-rooms-button]").first().click();
    await page.locator("[data-deco-orgs]").waitFor();
    assert.equal(await page.locator("[data-deco-org]").count(), 2);
    await shot(page, `org-rooms-list-1440-${scheme}.png`);
    await page.keyboard.press("Escape");
    await page.locator('[data-tour="new"]').first().click();
    await page.locator("[data-new-room-org]").waitFor();
    await page.locator("#new-room-org").click();
    await page.getByRole("option", { name: "Example Org" }).click();
    await shot(page, `org-rooms-new-room-1440-${scheme}.png`);
    await page.keyboard.press("Escape");
    const pane = page.locator('[data-room-pane-button="people"]');
    if ((await pane.getAttribute("aria-pressed")) !== "true")
      await pane.click();
    await page.locator("[data-room-org-open]").first().waitFor();
    await shot(page, `org-rooms-people-1440-${scheme}.png`);
    await context.close();
  }
  // A session from before the change: no access to the organizations; the list offers to sign in again.
  const old = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
  });
  const page = await old.newPage();
  await fake(page, "none");
  await page.goto(`${base}/b/${room}?preview=orgs`, {
    waitUntil: "networkidle",
  });
  const button = page.locator("[data-company-rooms-button]").first();
  if (await button.isVisible()) {
    await button.click();
    await page.locator("[data-company-rooms]").waitFor();
    await shot(page, "org-rooms-signin-1440.png");
  }
  await old.close();
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
  });
  const mobile = await phone.newPage();
  await fake(mobile, "fresh");
  await mobile.goto(`${base}/?preview=orgs`, { waitUntil: "networkidle" });
  const sheet = mobile.locator("[data-company-rooms-button]").first();
  if (await sheet.isVisible()) {
    await sheet.click();
    await mobile.locator("[data-deco-orgs]").waitFor();
    await shot(mobile, "org-rooms-list-390.png");
  }
  await phone.close();
}

// The phone's foot bar Inbox · Threads · Salas · DMs · Você (Dex, 05315d44; Gimenes, df22340d msg 3438): DMs lists
// your DMs and groups, newest first; Salas only your rooms. /api/me is faked (test data only): four DMs and a group
// (two unread), the Inbox's row and two waits. At 390 px, light and dark: Salas and DMs, and the bar at 360 px. The
// run fails if the bar is not those five, a label is cut at 390 or 360 px, Salas lists a DM, a group or the Inbox, DMs
// lists a room or is not newest first, the DMs number is not 2, or Inbox does not open the smart Inbox.
async function phoneDmsTabScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const current = (await (await fetch(`${base}/api/me`)).json()) as {
    books?: unknown[];
  };
  for (let i = current.books?.length ?? 0; i < 12; i++)
    await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title: `Sala ${i + 1}` }),
    });
  const now = Date.now();
  const hex = (n: number) => n.toString(16).padStart(20, "0");
  const book = (id: string, extra: Record<string, unknown>) => ({
    id,
    title: null,
    folder: null,
    summary: null,
    updated_at: now,
    created_at: now - 86_400_000,
    icon: null,
    busy_until: null,
    position: null,
    tint: null,
    opened_at: null,
    last_human_id: 1,
    last_agent_id: 0,
    read_id: 1,
    sandboxes_running: 0,
    members: "",
    ...extra,
  });
  const people = [
    ["bia@example.test", "Bia de Teste", "Bora revisar amanhã?", 12, 3],
    ["caio@example.test", "Caio de Teste", "Te mando o link", 120, 0],
    ["duda@example.test", "Duda de Teste", "Valeu!", 180, 0],
    ["eli@example.test", "Eli de Teste", "Combinado", 1440, 0],
  ] as const;
  const fake = (page: Page) =>
    page.route(/\/api\/me(\?|$)/, async (route) => {
      const response = await route.fetch();
      const me = (await response.json()) as {
        email: string;
        books: Record<string, unknown>[];
      } & Record<string, unknown>;
      const dms = people.map(([email, name, text, minutes, unread], i) =>
        book(`dm${hex(i + 1)}`, {
          dm: 1,
          members: `${me.email},${email}`,
          peer_name: name,
          updated_at: now - minutes * 60_000,
          last_by: i === 2 ? me.email : email,
          last_by_name: i === 2 ? null : name,
          last_text: text,
          last_human_id: 1 + unread,
        }),
      );
      const group = book("ffffffffffff", {
        group: 1,
        title: "Bia, Caio",
        members: `${me.email},bia@example.test,caio@example.test`,
        updated_at: now - 300 * 60_000,
        last_by: "caio@example.test",
        last_by_name: "Caio de Teste",
        last_text: "Fechado, sexta então",
        last_human_id: 2,
      });
      const inbox = book(`si${hex(1)}`, {
        title: "Inbox",
        members: me.email,
        updated_at: now - 5 * 60_000,
        last_by: "ai",
        last_by_name: "chat",
        last_text: "Resumo da manhã: 3 threads pedem você",
        last_human_id: 3,
      });
      await route.fulfill({
        response,
        json: {
          ...me,
          books: [...me.books, ...dms, group, inbox],
          counts: { [`dm${hex(1)}`]: { main: 1 }, ffffffffffff: { main: 1 } },
          waits: ["m900001", "m900002"].map((ref, i) => ({
            book_id: "ffffffffffff",
            room: "Bia, Caio",
            ref,
            thread: "main",
            topic: "",
            author: "bia@example.test",
            author_name: "Bia de Teste",
            text: `@Ana pode revisar? ${i + 1}`,
            ts: now - i * 60_000,
          })),
        },
      });
    });
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await fake(page);
    await page.addInitScript(() =>
      localStorage.setItem("vb:smart-tab", "rooms"),
    );
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    const bar = page.locator("[data-phone-tabs]");
    await bar.waitFor();
    assert.deepEqual(
      await bar
        .locator("[data-phone-tab]")
        .evaluateAll((tabs) =>
          tabs.map((tab) => (tab as HTMLElement).dataset.phoneTab),
        ),
      ["inbox", "threads", "rooms", "dms", "profile"],
      "the foot bar is not Inbox · Threads · Salas · DMs · Você",
    );
    const shot = async (file: string, clip?: { y: number; height: number }) => {
      await page.screenshot({
        path: join(out, file),
        clip: clip && { x: 0, width: page.viewportSize()!.width, ...clip },
      });
      shots.push(file);
    };
    // Every label whole: no ellipsis at 390 or 360 px.
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(300);
      const cut = await bar
        .locator("[data-phone-tab] > span:last-of-type")
        .evaluateAll((labels) =>
          labels
            .filter((label) => label.scrollWidth > label.clientWidth)
            .map((label) => label.textContent),
        );
      assert.deepEqual(cut, [], `a label is cut at ${width}px`);
      if (width === 360)
        await shot(`phone-dms-bar-${scheme}-360.png`, {
          y: 844 - 120,
          height: 120,
        });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("[data-home-chats=rooms]").waitFor();
    const rows = (kind: string) =>
      page
        .locator(`[data-home-chats=${kind}] [data-home-chat]`)
        .evaluateAll((all) =>
          all.map((row) => (row as HTMLElement).dataset.homeChat!),
        );
    const rooms = await rows("rooms");
    assert.ok(rooms.length >= 12, "Salas does not list the rooms");
    assert.ok(
      rooms.every((id) => !/^(dm|si)/.test(id) && id !== "ffffffffffff"),
      "Salas lists a DM, a group or the Inbox",
    );
    assert.equal(
      await page
        .locator(
          "[data-phone-tab=dms] [data-phone-bar-count] [data-state-badge]",
        )
        .textContent()
        .then((text) => text?.trim()),
      "2",
      "the DMs number is not 2",
    );
    await page.waitForTimeout(400);
    await shot(`phone-salas-rooms-${scheme}-390.png`);
    await page.locator("[data-phone-tab=dms]").click();
    await page.locator("[data-home-chats=dms]").waitFor();
    const dms = await rows("dms");
    assert.deepEqual(
      dms.slice(0, 2),
      [`dm${hex(1)}`, `dm${hex(2)}`],
      "DMs is not newest first",
    );
    assert.ok(
      dms.every((id) => id.startsWith("dm") || id === "ffffffffffff"),
      "DMs lists a room or the Inbox",
    );
    assert.equal(
      await page.locator("[data-phone-tab=dms]").getAttribute("aria-current"),
      "page",
    );
    await page.waitForTimeout(400);
    await shot(`phone-dms-tab-${scheme}-390.png`);
    await page.locator("[data-phone-tab=inbox]").click();
    await page.waitForURL(/\/b\/si[0-9a-f]{20}/);
    await page.locator('[data-phone-tab=inbox][aria-current="page"]').waitFor();
    await context.close();
  }
}

// The phone home with only search on top, the profile in the foot bar and a floating + (Gimenes, df22340d msg 3388).
// /api/me is faked with a pending room invite, /api/org/rooms with three company rooms (test data only): two cards at
// most (msg 3405), the invite and the newest company room with Entrar (msg 3404), then "Ver todas (3)". At 390 px, light and dark: the home, the home scrolled, and the + sheet open. It makes rooms until the
// list scrolls. Run it on main too for the "before" (`--name`).
async function homeFabScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const current = (await (await fetch(`${base}/api/me`)).json()) as {
    books?: unknown[];
  };
  for (let i = current.books?.length ?? 0; i < 14; i++)
    await fetch(`${base}/api/books`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ title: `Sala ${i + 1}` }),
    });
  const fake = async (page: Page) => {
    await page.route(/\/api\/me(\?|$)/, async (route) => {
      const response = await route.fetch();
      const me = (await response.json()) as Record<string, unknown>;
      await route.fulfill({
        response,
        json: {
          ...me,
          invites: [
            {
              book_id: "zzzzzz",
              title: "Viagem de teste",
              icon: null,
              inviter: "bia@example.test",
              inviter_name: "Bia Teste",
              inviter_avatar: null,
              people: 3,
              created_at: Date.now(),
            },
          ],
          requests: [],
        },
      });
    });
    await page.route(/\/api\/org\/rooms(\?|$)/, (route) =>
      route.fulfill({
        json: {
          domain: "example.test",
          rooms: ["Planejamento do trimestre", "Design", "Vendas"].map(
            (title, i) => ({
              id: `aaaaaaaaaaa${i}`,
              title,
              icon: null,
              people: 4 + i,
              opened_by: "bia@example.test",
              opened_by_name: "Bia Souza",
              opened_at: Date.now() - (i + 1) * 3_600_000,
              new: i === 0,
            }),
          ),
          orgs: [],
          orgs_state: "fresh",
        },
      }),
    );
  };
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await fake(page);
    // Salas: the list of every room, long enough to scroll.
    await page.addInitScript(() =>
      localStorage.setItem("vb:smart-tab", "rooms"),
    );
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    await page.locator("[data-home-new]").waitFor();
    await page.locator("[data-request]:visible").first().waitFor();
    await page.waitForTimeout(600);
    const shot = async (file: string) => {
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    await shot(`home-fab-${scheme}.png`);
    await page.mouse.move(195, 500);
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(400);
    await shot(`home-fab-scrolled-${scheme}.png`);
    await page.mouse.wheel(0, -2000);
    await page.locator("[data-home-new]").click();
    await page.locator("[role=dialog]").last().waitFor();
    await page.waitForTimeout(500);
    await shot(`home-fab-sheet-${scheme}.png`);
    await context.close();
  }
}

/**
 * --avatar-parity: a thread's row shows the same avatar on a computer and on a phone (Gimenes, df22340d msg 3484: "o
 * do desktop está correto, faz o mobile usar a mesma lógica dos avatares de threads"). A room with an icon and three
 * threads that are for Ana: one she opened, one Bruno opened (Ana answered) and one her agent opened. At 1440 px it reads
 * the avatar of each row in the Inbox's list and in the room's thread list; at 390 px, in the home's Threads tab and in
 * the room's Threads panel. Each avatar is its tiles in order (person, agent, room icon or marble). The run fails if a
 * thread's avatar on the phone is not the computer's, in the same list. Light and dark: the rows at both sizes.
 */
async function avatarParityScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const bruno = "bruno@example.test";
  const ana = (
    (await (await fetch(`${base}/api/me`)).json()) as { email: string }
  ).email;
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  await post("/api/me", { name: "Ana Souza" });
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  const { id: room } = await post("/api/books", { title: "Avatares · Design" });
  await post(`/api/books/${room}/members`, { email: bruno });
  await post(`/api/books/${room}/invite`, { yes: true }, bruno);
  const [mine, his] = ["a", "b"].map(() => crypto.randomUUID().slice(0, 8)) as [
    string,
    string,
  ];
  const seed = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  await commands(seed, room!, [
    { t: "epic", title: "Ícones novos do app", id: his },
    { t: "epic", title: "Textos da tela inicial", id: mine },
    {
      t: "msg",
      thread: mine,
      text: "Mandei a primeira versão dos textos.",
      client_id: crypto.randomUUID(),
    },
  ]);
  await seed.close();
  await post(
    `/api/books/${room}/post`,
    { text: "Subi os ícones no Figma.", thread: his },
    bruno,
  );
  await post(`/api/books/${room}/post`, {
    text: "Ficaram ótimos.",
    thread: his,
  });
  // A DM with Bruno: its row is his face on both sizes.
  const secret = (await Bun.file(".dev.vars").text()).match(
    /^SESSION_SECRET=["']?([^"'\n]+)/m,
  )?.[1];
  if (!secret)
    throw new Error("avatar-parity: SESSION_SECRET is not in .dev.vars");
  const dm = await dmId({ SESSION_SECRET: secret } as never, ana, bruno);
  const opener = await browser.newPage();
  await opener.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
  await opener.close();
  await post(
    `/api/books/${dm}/post`,
    { text: "Viu os ícones?", thread: "main" },
    bruno,
  );
  const agent = await connectTestAgent(ana, "Claude Code (test)");
  await agent.switchOn(room!);
  // Ana's agent opens the third thread and writes its first message: its row's face is the agent.
  const made = (await agent("start_thread", {
    room_id: room,
    title: "Revisão do onboarding",
    why: "Três textos do onboarding pedem ajuste.",
  })) as { id?: string; epic_id?: string };
  const agents = made.epic_id ?? made.id;
  if (!agents)
    throw new Error(`avatar-parity: start_thread gave ${JSON.stringify(made)}`);
  await agent("post", {
    room_id: room,
    thread: agents,
    text: "Revisei o onboarding: três textos pedem ajuste.",
  });
  // The room has an icon: its tile is a picture, not its marble (test data only: /api/me says so and the icon is
  // the app's own).
  const png = readFileSync(join("public", "icon-192.png"));
  const fake = async (page: Page) => {
    await page.route(/\/api\/me(\?|$)/, async (route) => {
      const response = await route.fetch();
      const me = (await response.json()) as {
        books: { id: string; icon?: number | null }[];
      } & Record<string, unknown>;
      await route.fulfill({
        response,
        json: {
          ...me,
          books: me.books.map((book) =>
            book.id === room ? { ...book, icon: 1 } : book,
          ),
        },
      });
    });
    await page.route(new RegExp(`/api/books/${room}/icon`), (route) =>
      route.fulfill({ contentType: "image/png", body: png }),
    );
  };
  // Each row's avatar, as its tiles in order: "agent", "room:icon", "room:marble" or "person:<picture or initials>".
  const avatars = (rows: Locator, key: string) =>
    rows.evaluateAll(
      (all, key) =>
        Object.fromEntries(
          all.map((row) => [
            (row as HTMLElement).getAttribute(key)!,
            [...row.querySelectorAll("[data-inbox-avatar] [data-slot=avatar]")]
              .map((tile) =>
                tile.matches("[data-avatar=agent]")
                  ? "agent"
                  : tile.hasAttribute("data-room-mark")
                    ? `room:${tile.getAttribute("data-room-mark")}`
                    : `person:${tile.querySelector("img")?.getAttribute("src") ?? (tile.textContent?.trim() || "initials")}`,
              )
              .join(" + "),
          ]),
        ) as Record<string, string>,
      key,
    );
  const take = async (page: Page, file: string) => {
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  const inboxKey = (thread: string) => `${room}/${thread}`;
  const seen: Record<string, Record<string, Record<string, string>>> = {};
  const orders: Record<string, Record<string, string[]>> = {};
  const ours = (keys: string[], wanted: string[]) =>
    keys.filter((key) => wanted.includes(key));
  for (const scheme of ["light", "dark"] as const)
    for (const width of [1440, 390] as const) {
      const phone = width < 900;
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
        locale: "pt-BR",
        colorScheme: scheme,
      });
      const page = await context.newPage();
      await fake(page);
      const lists: Record<string, Record<string, string>> = {};
      const order: Record<string, string[]> = {};
      // The Inbox's threads: the smart Inbox's sidebar (a computer), the foot bar's Threads (a phone).
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      let inbox: Locator;
      if (phone) {
        await page.locator("[data-phone-tab=threads]").click();
        inbox = page.locator("[data-home-inbox-list] [data-thread-inbox-row]");
      } else {
        await page.locator("[data-tour=inbox] button:visible").click();
        await page.waitForURL(/\/b\/si[0-9a-f]{20}/);
        inbox = page.locator("[data-thread-inbox-row]:visible");
      }
      await page
        .locator(`[data-thread-inbox-row="${inboxKey(agents)}"]:visible`)
        .waitFor();
      await page.waitForTimeout(400);
      const inboxRows = await avatars(inbox, "data-thread-inbox-row");
      order.inbox = ours(
        Object.keys(inboxRows),
        [mine, his, agents].map(inboxKey),
      );
      lists.inbox = Object.fromEntries(
        [mine, his, agents].map((id) => [id, inboxRows[inboxKey(id)] ?? ""]),
      );
      await take(page, `avatar-parity-inbox-${scheme}-${width}.png`);
      // The room's threads: the sidebar (a computer), the Threads panel (a phone).
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      let threads: Locator;
      if (phone) {
        await page
          .locator('[data-phone-thread-bar] [data-phone-thread-item="threads"]')
          .tap();
        threads = page.locator("[data-room-threads-panel] [data-inbox-row]");
      } else threads = page.locator("[data-inbox-row]:visible");
      await page.locator(`[data-inbox-row="${agents}"]:visible`).waitFor();
      await page.waitForTimeout(400);
      const roomRows = await avatars(threads, "data-inbox-row");
      order.room = ours(Object.keys(roomRows), [mine, his, agents]);
      lists.room = Object.fromEntries(
        [mine, his, agents].map((id) => [id, roomRows[id] ?? ""]),
      );
      await take(page, `avatar-parity-room-${scheme}-${width}.png`);
      // The DMs: the Inbox's DMs tab (a computer), the foot bar's DMs (a phone).
      let dms: Locator;
      let dmKey: string;
      if (phone) {
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.locator("[data-phone-tab=dms]").click();
        dms = page.locator("[data-home-chats=dms] [data-home-chat]");
        dmKey = "data-home-chat";
      } else {
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.locator("[data-tour=inbox] button:visible").click();
        await page.waitForURL(/\/b\/si[0-9a-f]{20}/);
        await page.locator("[data-list-pill=dms]").click();
        dms = page.locator("[data-dm-nav] li[data-dm]:visible");
        dmKey = "data-dm";
      }
      await page.locator(`[${dmKey}="${dm}"]:visible`).first().waitFor();
      await page.waitForTimeout(400);
      const dmRows = await avatars(dms, dmKey);
      lists.dm = { [dm]: dmRows[dm] ?? "" };
      await take(page, `avatar-parity-dms-${scheme}-${width}.png`);
      orders[`${scheme}-${width}`] = order;
      seen[`${scheme}-${width}`] = lists;
      console.log(`avatar-parity ${scheme} ${width}`, JSON.stringify(lists));
      await context.close();
    }
  for (const scheme of ["light", "dark"] as const)
    for (const list of ["inbox", "room"] as const) {
      // The same order: one sort (conversationOrder) on both sizes (Gimenes, df22340d msg 3491).
      assert.equal(
        orders[`${scheme}-1440`]![list]!.length,
        3,
        `avatar-parity: ${list} rows at 1440`,
      );
      assert.deepEqual(
        orders[`${scheme}-390`]![list],
        orders[`${scheme}-1440`]![list],
        `avatar-parity: ${list} order differs on a phone (${scheme})`,
      );
    }
  for (const scheme of ["light", "dark"] as const)
    for (const list of ["inbox", "room", "dm"] as const)
      for (const id of list === "dm" ? [dm] : [mine, his, agents]) {
        const desk = seen[`${scheme}-1440`]![list]![id]!;
        assert.ok(desk, `avatar-parity: no ${list} row for ${id} at 1440`);
        assert.equal(
          seen[`${scheme}-390`]![list]![id],
          desk,
          `avatar-parity: ${list} row ${id} differs on a phone (${scheme})`,
        );
      }
}

async function threadsBackOrderScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  // Back to the phone's Threads tab from a thread you just read (Gimenes, df22340d msg 3922): the list draws in its
  // final order on its first frame. A room "Produto · Ordem" with five threads of Ana's: Bruno wrote in the third and
  // the fourth (unread for Ana, at the level "activity"), then Ana in the first, so the list, newest first (#1523), is
  // 1, 3, 4, 2, 5. Ana opens the fourth and goes back at once, while /api/me answers 2.5 s late (a phone's network): the app
  // knows on its own that she read it. At 390 px, light and dark, it records the list's order on every frame for 7 s
  // after Back and saves the list 300 ms after Back and after the 7 s. The run fails if a frame's order is not
  // 1, 3, 4, 2, 5 (a read moves no row), that is, if the list sorts itself after it draws.
  // A third run is a phone whose page never has focus (msg 3992): WebKit on iOS says document.hasFocus() only while its
  // web view is the first responder, and an installed app can start without it. The page shows, so it reads.
  const bruno = "bruno@example.test";
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string; email?: string };
  };
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  const titles = [
    "Onboarding: revisar textos da primeira tela",
    "Ícones do design system no Figma",
    "Bug: badge some ao voltar do background",
    "Dark mode nos cards de tarefa",
    "Release 2.14: checklist da loja",
  ];
  for (const [scheme, focus] of [
    ["light", true],
    ["dark", true],
    ["light", false],
  ] as const) {
    const tag = focus ? scheme : `${scheme}-unfocused`;
    // A new Ana each run (dev_as), so her list has only this room's threads.
    const ana = `ana.${crypto.randomUUID().slice(0, 8)}@example.test`;
    await post("/api/me", { name: "Ana Souza" }, ana);
    // Activity in your threads is unread for you at the level "activity" (the list goes by time alone).
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT INTO notification_settings (email, level) VALUES ('${ana}', 'activity') ON CONFLICT(email) DO UPDATE SET level = excluded.level`}`.quiet();
    const { id: room } = await post(
      "/api/books",
      { title: "Produto · Ordem" },
      ana,
    );
    await post(`/api/books/${room}/members`, { email: bruno }, ana);
    await post(`/api/books/${room}/invite`, { yes: true }, bruno);
    const ids = titles.map(() => crypto.randomUUID().slice(0, 8));
    const as = [{ name: "dev_as", value: encodeURIComponent(ana), url: base }];
    const seeding = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await seeding.addCookies(as);
    const seed = await seeding.newPage();
    await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    // Oldest first, so the first titles are the newest.
    for (const index of [...titles.keys()].reverse())
      await commands(seed, room, [
        { t: "epic", title: titles[index]!, id: ids[index]! },
        {
          t: "msg",
          thread: ids[index]!,
          text: "Subi uma primeira versão, dá uma olhada quando puder.",
          client_id: crypto.randomUUID(),
        },
      ]);
    await seeding.close();
    for (const index of [3, 2])
      await post(
        `/api/books/${room}/post`,
        {
          text: "Mandei os SVGs novos, faltam só os de status.",
          thread: ids[index],
        },
        bruno,
      );
    await post(
      `/api/books/${room}/post`,
      { text: "Vou testar com o token novo.", thread: ids[0] },
      ana,
    );
    const key = (index: number) => `${room}/${ids[index]}`;
    // The rows by their thread's number (1 to 5).
    const numbers = (order: readonly string[]) =>
      order
        .map((row) => ids.indexOf(row.slice(room!.length + 1)) + 1)
        .join(",");
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
      colorScheme: scheme,
    });
    await context.addCookies(as);
    if (!focus)
      await context.addInitScript(() => {
        Document.prototype.hasFocus = () => false;
      });
    // The list's order on every frame, from `__record()` on, for 7 s.
    await context.addInitScript(() => {
      const frames: { at: number; order: string[] }[] = [];
      Object.assign(window, {
        __frames: frames,
        __record() {
          frames.length = 0;
          const start = performance.now();
          const step = () => {
            const rows = [
              ...document.querySelectorAll<HTMLElement>(
                "[data-home-inbox-list] [data-thread-inbox-wrap]",
              ),
            ];
            if (rows.length)
              frames.push({
                at: Math.round(performance.now() - start),
                order: rows.map((row) => row.dataset.threadInboxWrap!),
              });
            if (performance.now() - start < 7000) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        },
      });
    });
    const page = await context.newPage();
    // A phone's network: once the list is drawn, /api/me answers 2.5 s late.
    let slow = false;
    await page.route(/\/api\/me(\?|$)/, async (route) => {
      if (slow) await new Promise((done) => setTimeout(done, 2500));
      await route.continue();
    });
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    const list = page.locator("[data-home-inbox-list]");
    await list.locator(`[data-thread-inbox-row="${key(0)}"]`).waitFor();
    const order = () =>
      list
        .locator("[data-thread-inbox-wrap]")
        .evaluateAll((rows) =>
          rows.map((row) => (row as HTMLElement).dataset.threadInboxWrap!),
        );
    assert.equal(
      numbers(await order()),
      "1,3,4,2,5",
      `threads-back-order (${tag}): the newest thread is not first`,
    );
    slow = true;
    await list.locator(`[data-thread-inbox-row="${key(3)}"]`).click();
    await page.waitForURL(new RegExp(`/b/${room}`));
    await page.locator("[data-phone-thread-bar]").waitFor();
    await page.waitForTimeout(300);
    await page.evaluate(() =>
      (window as unknown as { __record(): void }).__record(),
    );
    await page.goBack();
    await list.locator(`[data-thread-inbox-row="${key(0)}"]`).waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: join(out, `threads-back-first-${tag}-390.png`),
    });
    shots.push(`threads-back-first-${tag}-390.png`);
    await page.waitForTimeout(7000);
    await page.screenshot({
      path: join(out, `threads-back-settled-${tag}-390.png`),
    });
    shots.push(`threads-back-settled-${tag}-390.png`);
    const frames = await page.evaluate(
      () =>
        (window as unknown as { __frames: { at: number; order: string[] }[] })
          .__frames,
    );
    assert.ok(frames.length, `threads-back-order (${tag}): no frame`);
    const seen = [...new Set(frames.map((frame) => numbers(frame.order)))];
    const changes = frames
      .filter(
        (frame, i) =>
          i === 0 || numbers(frame.order) !== numbers(frames[i - 1]!.order),
      )
      .map((frame) => `${frame.at}ms ${numbers(frame.order)}`);
    console.log(`threads-back-order (${tag}): ${changes.join(" → ")}`);
    assert.deepEqual(
      seen,
      ["1,3,4,2,5"],
      `threads-back-order (${tag}): after Back the list drew ${seen.join(" → ")}, not 1,3,4,2,5 alone`,
    );
    await context.close();
  }
}

/** --home-search-inline: the phone home searches in place (Gimenes, deco.chat msg 4159): no dialog. A new Ana has
 *  "Projeto Aurora" (with Bruno: three threads, one about the deploy, and messages that say "deploy"), "Deploy
 *  semanal" and twelve more rooms. At 390 px, light and dark: the home (Threads), the field focused, "deploy" typed
 *  (the results where the list was: the room's list row, the thread and the messages, in the list's rows), a tap on
 *  the thread opens it, Back shows the results again, Back again shows the list in its order; × and Esc also bring
 *  the list back. On Salas, scrolled down, a search and Back return the list at the same scroll. The run fails if a
 *  dialog opens, if the results are not in the home's rows, or if the list comes back in another order or place. */
async function homeSearchInlineScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  const bruno = "bruno@example.test";
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  for (const scheme of ["light", "dark"] as const) {
    const where = `home-search-inline (${scheme})`;
    // A new Ana each run (dev_as): her lists have only these rooms.
    const ana = `ana.${crypto.randomUUID().slice(0, 8)}@example.test`;
    await post("/api/me", { name: "Ana Souza" }, ana);
    for (let i = 12; i >= 1; i--)
      await post(
        "/api/books",
        { title: `Sala ${String(i).padStart(2, "0")}` },
        ana,
      );
    await post("/api/books", { title: "Deploy semanal" }, ana);
    const { id: room } = await post(
      "/api/books",
      { title: "Projeto Aurora" },
      ana,
    );
    await post(`/api/books/${room}/members`, { email: bruno }, ana);
    await post(`/api/books/${room}/invite`, { yes: true }, bruno);
    const threads = [
      ["Checklist do deploy de sexta", "Revisei o checklist do deploy."],
      ["Textos da página inicial", "Mandei a versão nova dos textos."],
      ["Fotos da página de contato", "Subi as fotos novas."],
    ] as const;
    const ids = threads.map(() => crypto.randomUUID().slice(0, 8));
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
      colorScheme: scheme,
    });
    await context.addCookies([
      { name: "dev_as", value: encodeURIComponent(ana), url: base },
    ]);
    const page = await context.newPage();
    await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    for (const [index, [title, text]] of [...threads.entries()].reverse())
      await commands(page, room!, [
        { t: "epic", title, id: ids[index]! },
        {
          t: "msg",
          thread: ids[index]!,
          text,
          client_id: crypto.randomUUID(),
        },
      ]);
    for (const [text, email] of [
      ["O deploy fica pra depois do almoço.", bruno],
      ["O deploy terminou, já está no ar.", bruno],
    ] as const)
      await post(`/api/books/${room}/post`, { text, thread: "main" }, email);
    for (const index of [2, 1, 0])
      await post(
        `/api/books/${room}/post`,
        { text: "Dá uma olhada quando puder.", thread: ids[index] },
        bruno,
      );
    await page.evaluate(() => localStorage.setItem("vb:smart-tab", "threads"));
    await page.goto(`${base}/`, { waitUntil: "networkidle" });
    const list = page.locator("[data-home-inbox-list]");
    await list.locator(`[data-thread-inbox-row="${room}/${ids[0]}"]`).waitFor();
    await page.waitForTimeout(600);
    const order = () =>
      list
        .locator("[data-thread-inbox-row]")
        .evaluateAll((rows) =>
          rows.map((row) => (row as HTMLElement).dataset.threadInboxRow!),
        );
    const before = await order();
    assert.equal(before.length, 3, `${where}: the Threads list has 3 rows`);
    const shot = async (file: string) => {
      // No row under the pointer: a tapped row's tooltip stays away from the shot.
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, file) });
      shots.push(file);
    };
    const noDialog = async (step: string) =>
      assert.equal(
        await page.locator("[role=dialog], [data-search]").count(),
        0,
        `${where}: ${step}: a dialog opened`,
      );
    /** The list as it was: shown, in its order, with no results and an empty field. */
    const listBack = async (step: string) => {
      await list.waitFor();
      await page.waitForTimeout(300);
      assert.equal(
        await page.locator("[data-home-search-results]").count(),
        0,
        `${where}: ${step}: the results stayed`,
      );
      assert.deepEqual(
        await order(),
        before,
        `${where}: ${step}: the list came back in another order`,
      );
      assert.equal(
        await field.inputValue(),
        "",
        `${where}: ${step}: the field kept its words`,
      );
      assert.equal(
        new URL(page.url()).pathname,
        "/",
        `${where}: ${step}: left the home`,
      );
    };
    await shot(`home-search-inline-empty-${scheme}-390.png`);
    await page.locator("[data-home-search]").click();
    await page.waitForTimeout(400);
    await noDialog("tap on the field");
    const field = page.locator("[data-home-search] input");
    assert.ok(
      await field.evaluate((input) => input === document.activeElement),
      `${where}: the field has no focus after a tap`,
    );
    await shot(`home-search-inline-focused-${scheme}-390.png`);
    /** Types `words` and waits for the results in the home: the list's rows, no dialog. */
    const typed = async (words: string) => {
      await field.pressSequentially(words, { delay: 40 });
      const results = page.locator("[data-home-search-results]");
      await results
        .locator("[data-home-search-hit=messages]")
        .first()
        .waitFor({ timeout: 8000 });
      await page.waitForTimeout(500);
      await noDialog(`typed "${words}"`);
      assert.ok(
        !(await list.isVisible()),
        `${where}: the list shows under the results`,
      );
      return results;
    };
    const results = await typed("deploy");
    // The room is its row of the home's list (ChatList's InboxRow), the thread and the messages the list's InboxRow.
    await results.locator(`[data-home-chat]`).first().waitFor();
    const roomRows = await results
      .locator("[data-home-chat]")
      .evaluateAll((rows) => rows.map((row) => row.textContent ?? ""));
    assert.ok(
      roomRows.some((row) => row.includes("Deploy semanal")),
      `${where}: "Deploy semanal" is not a list row in the results`,
    );
    const thread = results.locator("[data-home-search-hit=epics]", {
      hasText: "Checklist do deploy",
    });
    await thread.waitFor();
    assert.ok(
      (await results.locator("[data-home-search-hit=messages]").count()) >= 2,
      `${where}: the messages that say "deploy" are not in the results`,
    );
    await shot(`home-search-inline-results-${scheme}-390.png`);
    // A tap opens the thread; Back comes back to the results, Back again to the list.
    await thread.click();
    await page.waitForURL(new RegExp(`/b/${room}\\?t=${ids[0]}`));
    await page.locator("[data-chat-message]").first().waitFor();
    await page.waitForTimeout(400);
    await page.goBack();
    await page
      .locator("[data-home-search-results] [data-home-search-hit=epics]")
      .first()
      .waitFor({ timeout: 8000 });
    assert.equal(
      await field.inputValue(),
      "deploy",
      `${where}: Back from the thread lost the words`,
    );
    await noDialog("Back from the thread");
    await shot(`home-search-inline-back-results-${scheme}-390.png`);
    await page.goBack();
    await listBack("Back from the results");
    await shot(`home-search-inline-back-${scheme}-390.png`);
    // × clears the field: the list as it was.
    await field.click();
    await typed("deploy");
    await page.locator("[data-home-search-clear]").click();
    await listBack("×");
    // Esc too.
    await field.click();
    await typed("deploy");
    await page.keyboard.press("Escape");
    await listBack("Esc");
    // Salas, scrolled down: Back from a search returns the list at the same scroll.
    await page.locator('[data-phone-tab="rooms"]').click();
    const rooms = page.locator('[data-home-chats="rooms"]');
    await rooms.waitFor();
    await page.waitForTimeout(400);
    const roomOrder = () =>
      rooms
        .locator("[data-home-chat]")
        .evaluateAll((rows) =>
          rows.map((row) => (row as HTMLElement).dataset.homeChat!),
        );
    const roomsBefore = await roomOrder();
    await page.evaluate(() => scrollTo({ top: 300 }));
    await page.waitForTimeout(300);
    const top = await page.evaluate(() => scrollY);
    assert.ok(top > 100, `${where}: Salas does not scroll (${top})`);
    await field.click();
    await typed("deploy");
    await page.goBack();
    await rooms.waitFor();
    await page.waitForTimeout(400);
    assert.deepEqual(
      await roomOrder(),
      roomsBefore,
      `${where}: Salas came back in another order`,
    );
    const after = await page.evaluate(() => scrollY);
    assert.ok(
      Math.abs(after - top) < 2,
      `${where}: Salas came back at ${after}, not ${top}`,
    );
    console.log(`${where}: ok`);
    await context.close();
  }
}

/** --mention-read: a mention is read as the unread is (Gimenes, df22340d msg 4051). Needs the dev server with
 *  `MODEL_JUDGE=fixture/waits` and `DECISION_API=http://127.0.0.1:<port>/api/alpha/decisions` in `.dev.vars`: this run
 *  answers the waits question there (port `SCREENS_DECISIONS_PORT`, 8898 by default), so the room writes a real `m`
 *  wait for whom a message @mentions (src/routerActions.ts "waits", Book.saveWaits). In "Produto · Menções", Ana has two
 *  threads; Bruno @mentions her in both. Ana opens the first in a hidden tab: its @ and its D1 wait stay for
 *  CONFIRM_MS and more. The tab shows: the first thread's @ and wait go, and do not come back; the second thread (not
 *  on screen) keeps its @ and wait. Then Bruno @mentions her again in the thread she looks at: no wait stays. And again
 *  in the other thread: it stays. At 1440 and 390 px. The run fails at each step that differs. */
async function mentionReadScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const CONFIRM_SECONDS = 11;
  const port = Number(process.env.SCREENS_DECISIONS_PORT ?? 8898);
  // The waits question answers "no" for everyone: only the people a message @tags wait on it (routerActions "waits").
  let answered = 0;
  const decisions = Bun.serve({
    port,
    hostname: "127.0.0.1",
    async fetch(request) {
      if (
        request.method !== "POST" ||
        new URL(request.url).pathname !== "/api/alpha/decisions"
      )
        return new Response(null, { status: 404 });
      const body = (await request.json()) as {
        questions?: Record<string, unknown>;
      };
      const answers = Object.fromEntries(
        Object.keys(body.questions ?? {}).map((key) => [key, { noul: 0 }]),
      );
      answered++;
      return Response.json({ answers, usage: { cost: 0 } });
    },
  });
  const bruno = "bruno@example.test";
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string; email?: string };
  };
  const problems: string[] = [];
  const check = (ok: unknown, problem: string) => {
    if (!ok) problems.push(problem);
  };
  /** Waits until `ok`, up to `ms`; false when it never was. */
  const until = async <T>(
    read: () => Promise<T>,
    ok: (value: T) => boolean,
    ms = 8000,
  ) => {
    const end = Date.now() + ms;
    while (!ok(await read())) {
      if (Date.now() > end) return false;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return true;
  };
  const d1 = async (sql: string) => {
    // Local D1 can refuse a read while the dev server writes: try again.
    for (let attempt = 0; ; attempt++) {
      const result =
        await $`bunx wrangler d1 execute chat --local --json --command ${sql}`
          .quiet()
          .nothrow();
      if (result.exitCode === 0)
        return (
          (
            JSON.parse(result.stdout.toString()) as {
              results: Record<string, number>[];
            }[]
          )[0]?.results[0] ?? {}
        );
      if (attempt >= 4) throw new Error(`d1: ${result.stdout.toString()}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  };
  try {
    await post("/api/me", { name: "Bruno Lima" }, bruno);
    for (const width of [1440, 390] as const) {
      const tag = `${width}`;
      // A new Ana each run (dev_as), so her lists have only this room. No dot: `@ana…` is her whole local part.
      const local = `ana${crypto.randomUUID().slice(0, 8)}`;
      const ana = `${local}@example.test`;
      await post("/api/me", { name: "Ana Souza" }, ana);
      const { id: room } = await post(
        "/api/books",
        { title: "Produto · Menções" },
        ana,
      );
      await post(`/api/books/${room}/members`, { email: bruno }, ana);
      await post(`/api/books/${room}/invite`, { yes: true }, bruno);
      const seen = crypto.randomUUID().slice(0, 8);
      const other = crypto.randomUUID().slice(0, 8);
      const as = [
        { name: "dev_as", value: encodeURIComponent(ana), url: base },
      ];
      const seeding = await browser.newContext();
      await seeding.addCookies(as);
      const seed = await seeding.newPage();
      await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      await commands(seed, room, [
        { t: "epic", title: "Checklist da loja", id: seen },
        {
          t: "msg",
          thread: seen,
          text: "Subi a lista do que falta para a loja.",
          client_id: crypto.randomUUID(),
        },
        { t: "epic", title: "Campanha de janeiro", id: other },
        {
          t: "msg",
          thread: other,
          text: "Rascunho da campanha no doc.",
          client_id: crypto.randomUUID(),
        },
      ]);
      await seeding.close();
      const asks = async (thread: string) =>
        (
          await d1(
            `SELECT count(*) AS n FROM waits WHERE book_id = '${room}' AND email = '${ana}' AND thread = '${thread}' AND ref LIKE 'm%'`,
          )
        ).n ?? 0;
      await post(
        `/api/books/${room}/post`,
        { text: `@${local} pode revisar a lista?`, thread: seen },
        bruno,
      );
      await post(
        `/api/books/${room}/post`,
        { text: `@${local} e o banner da campanha?`, thread: other },
        bruno,
      );
      if (
        !(await until(
          async () => (await asks(seen)) + (await asks(other)),
          (n) => n === 2,
        ))
      )
        throw new Error(
          `mention-read: the room wrote no m wait. Start the dev server with MODEL_JUDGE=fixture/waits and DECISION_API=http://127.0.0.1:${port}/api/alpha/decisions in .dev.vars.`,
        );
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        ...(width === 390 ? { isMobile: true, hasTouch: true } : {}),
        locale: "pt-BR",
      });
      await context.addCookies(as);
      // The tab is hidden from its first line (a tab opened in the background), until `__show()`.
      await context.addInitScript(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "hidden",
        });
        Object.defineProperty(document, "hidden", {
          configurable: true,
          get: () => true,
        });
        Object.assign(window, {
          __show() {
            delete (document as { visibilityState?: unknown }).visibilityState;
            delete (document as { hidden?: unknown }).hidden;
            document.dispatchEvent(new Event("visibilitychange"));
          },
        });
      });
      const page = await context.newPage();
      await page.goto(`${base}/b/${room}?t=${seen}`, {
        waitUntil: "networkidle",
      });
      let list = page.locator("body");
      if (width === 390) {
        const bar = page.locator("[data-phone-thread-bar]");
        await bar.waitFor();
        await bar.locator('[data-phone-thread-item="threads"]').tap();
        list = page.locator("[data-room-threads-panel]");
      }
      const row = (thread: string) =>
        list.locator(`[data-inbox-row="${thread}"]`).first();
      await row(seen).waitFor();
      await row(other).waitFor();
      /** The thread's badge on its row: "mention" for the @, else what it draws, or "" for none. */
      const badge = async (thread: string) =>
        (await row(thread)
          .locator("[data-state-badge]")
          .first()
          .getAttribute("data-state-badge", { timeout: 300 })
          .catch(() => null)) ?? "";
      const state = async () =>
        `seen ${(await badge(seen)) || "none"} (${await asks(seen)} wait), other ${(await badge(other)) || "none"} (${await asks(other)} wait)`;
      await page.waitForTimeout(1500);
      await page.screenshot({
        path: join(out, `mention-read-hidden-${tag}.png`),
      });
      shots.push(`mention-read-hidden-${tag}.png`);
      check(
        (await badge(seen)) === "mention" && (await asks(seen)) === 1,
        `mention-read ${tag}: a hidden tab read the mention (${await state()})`,
      );
      await page.waitForTimeout(CONFIRM_SECONDS * 1000);
      check(
        (await badge(seen)) === "mention" && (await asks(seen)) === 1,
        `mention-read ${tag}: the hidden tab's mention changed after CONFIRM_MS (${await state()})`,
      );
      await page.evaluate(() =>
        (window as unknown as { __show(): void }).__show(),
      );
      check(
        await until(
          async () => [await badge(seen), await asks(seen)] as const,
          ([b, n]) => b !== "mention" && n === 0,
        ),
        `mention-read ${tag}: the seen thread kept its mention (${await state()})`,
      );
      await page.waitForTimeout(600);
      await page.screenshot({
        path: join(out, `mention-read-seen-${tag}.png`),
      });
      shots.push(`mention-read-seen-${tag}.png`);
      check(
        (await badge(other)) === "mention" && (await asks(other)) === 1,
        `mention-read ${tag}: the thread not on screen lost its mention (${await state()})`,
      );
      // A new mention in the thread on screen is seen as it comes: its wait does not stay, also when the room writes it
      // after the read (the waits question answers after the message is in). One in the other thread stays.
      const asked = answered;
      await post(
        `/api/books/${room}/post`,
        { text: `@${local} achei mais um item, olha aqui.`, thread: seen },
        bruno,
      );
      await until(
        async () => answered,
        (n) => n > asked,
      );
      await page.waitForTimeout(2000);
      await page.screenshot({ path: join(out, `mention-read-new-${tag}.png`) });
      shots.push(`mention-read-new-${tag}.png`);
      check(
        (await asks(seen)) === 0 && (await badge(seen)) !== "mention",
        `mention-read ${tag}: a mention in the thread on screen stayed (${await state()})`,
      );
      const before = await asks(other);
      await post(
        `/api/books/${room}/post`,
        { text: `@${local} e a data da campanha?`, thread: other },
        bruno,
      );
      check(
        await until(
          () => asks(other),
          (n) => n === before + 1,
        ),
        `mention-read ${tag}: the new mention in the other thread wrote no wait (${await state()})`,
      );
      // More than CONFIRM_MS: the read is the room's too, so nothing comes back.
      await page.waitForTimeout(CONFIRM_SECONDS * 1000);
      check(
        (await badge(seen)) !== "mention" && (await asks(seen)) === 0,
        `mention-read ${tag}: a mention in the thread on screen stayed, or came back (${await state()})`,
      );
      check(
        (await badge(other)) === "mention",
        `mention-read ${tag}: the other thread's @ went (${await state()})`,
      );
      await page.screenshot({
        path: join(out, `mention-read-after-${tag}.png`),
      });
      shots.push(`mention-read-after-${tag}.png`);
      console.log(`mention-read ${tag}: ${await state()}`);
      await context.close();
    }
  } finally {
    decisions.stop(true);
  }
  assert.deepEqual(problems, [], problems.join("\n"));
}

async function listSettleScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  // The list draws in its final order and does not move after (Gimenes, df22340d msgs 3992, 3994, 4006, 4040, 4043):
  // an Android phone (Pixel 7: touch, 412 px) and a computer (1440 px) with a real network, where /api/me answers
  // in 300 ms and /api/inbox/threads in 1500 ms. A room "Produto · Ordem" with five threads of Ana's (level
  // "activity": activity in her threads is unread for her): Bruno wrote in the third and the fourth, Ana in the first,
  // and Bruno asks Ana something in the second (an m wait, 3 h old: an ask the list knows from /api/me before its
  // threads). The list's order is recorded on every frame:
  // - cold: a reload of the app (phone and computer). One order only: no row comes in or moves after the first frame.
  // - back: the phone opens the fourth thread, Bruno writes in the fifth while Ana reads it, and she goes back. One
  //   order only.
  // - visible: the phone's app sleeps (hidden, its socket gets nothing) while Bruno writes in the second thread, and
  //   it shows again. The list moves at most once, straight to its final order, and no step between.
  // Each step shows one skeleton at most (msg 4121): the home's or the list's, never both, never one after the other,
  // and none after the rows drew.
  const bruno = "bruno@example.test";
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string | number };
  };
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  const titles = [
    "Onboarding: revisar textos da primeira tela",
    "Ícones do design system no Figma",
    "Bug: badge some ao voltar do background",
    "Dark mode nos cards de tarefa",
    "Release 2.14: checklist da loja",
  ];
  const { devices } = await import("playwright");
  const failures: string[] = [];
  for (const [device, scheme] of [
    ["phone", "light"],
    ["phone", "dark"],
    ["desk", "light"],
  ] as const) {
    const tag = `${device}-${scheme}`;
    const ana = `ana.${crypto.randomUUID().slice(0, 8)}@example.test`;
    await post("/api/me", { name: "Ana Souza" }, ana);
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT INTO notification_settings (email, level) VALUES ('${ana}', 'activity') ON CONFLICT(email) DO UPDATE SET level = excluded.level`}`.quiet();
    const { id: room } = (await post(
      "/api/books",
      { title: "Produto · Ordem" },
      ana,
    )) as { id: string };
    await post(`/api/books/${room}/members`, { email: bruno }, ana);
    await post(`/api/books/${room}/invite`, { yes: true }, bruno);
    const ids = titles.map(() => crypto.randomUUID().slice(0, 8));
    const as = [{ name: "dev_as", value: encodeURIComponent(ana), url: base }];
    const seeding = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await seeding.addCookies(as);
    const seed = await seeding.newPage();
    await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    for (const index of [...titles.keys()].reverse())
      await commands(seed, room, [
        { t: "epic", title: titles[index]!, id: ids[index]! },
        {
          t: "msg",
          thread: ids[index]!,
          text: "Subi uma primeira versão, dá uma olhada quando puder.",
          client_id: crypto.randomUUID(),
        },
      ]);
    await seeding.close();
    for (const index of [3, 2])
      await post(
        `/api/books/${room}/post`,
        {
          text: "Mandei os SVGs novos, faltam só os de status.",
          thread: ids[index],
        },
        bruno,
      );
    await post(
      `/api/books/${room}/post`,
      { text: "Vou testar com o token novo.", thread: ids[0] },
      ana,
    );
    await $`bunx wrangler d1 execute chat --local --command ${`INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('${room}', 'm1', '${ana}', '${ids[1]}', '${titles[1]}', '${bruno}', 'Você consegue revisar os ícones hoje?', ${Date.now() - 3 * 3_600_000})`}`.quiet();
    await post("/api/me", { name: "Ana Souza" }, ana); // /api/me reads D1 again
    const numbers = (order: readonly string[]) =>
      order
        .map((row) =>
          row.startsWith(`${room}/`)
            ? String(ids.indexOf(row.slice(room.length + 1)) + 1)
            : "x",
        )
        .join(",");
    const context = await browser.newContext({
      ...(device === "phone"
        ? devices["Pixel 7"]
        : { viewport: { width: 1440, height: 900 } }),
      locale: "pt-BR",
      colorScheme: scheme,
    });
    await context.addCookies(as);
    // The list's order and its loading skeletons on every frame, from the page's start (a reload) or from `__record()`
    // (Back, visible). A skeleton is the home's (`data-home-skeleton`, a phone) or the list's (`data-thread-inbox-loading`).
    await context.addInitScript(() => {
      const frames: { at: number; order: string[]; skeleton: string[] }[] = [];
      let run = 0;
      const record = () => {
        const mine = ++run;
        frames.length = 0;
        const start = performance.now();
        const step = () => {
          if (mine !== run) return;
          const rows = [
            ...document.querySelectorAll<HTMLElement>(
              "[data-home-inbox-list] [data-thread-inbox-wrap], [data-inbox-nav] [data-thread-inbox-wrap]",
            ),
          ];
          const skeleton = [
            "data-home-skeleton",
            "data-thread-inbox-loading",
          ].filter((name) =>
            [...document.querySelectorAll(`[${name}]`)].some(
              (node) => node.getClientRects().length > 0,
            ),
          );
          // A spinner is a loading state too (msg 4121: a spinner, then a skeleton, reads as two).
          // Before the shell draws (no rail yet) a spinner is the whole page's loading state. After it, a spinner in the
          // page beside the list (the smart Inbox, a room or one of its messages opening) is that page's, not the list's.
          const shell = !!document.querySelector("[data-app-navigation]");
          for (const node of document.querySelectorAll(".animate-spin")) {
            if (
              !node.getClientRects().length ||
              (shell && node.closest("[data-application-route]"))
            )
              continue;
            const owner = node.closest(
              "[data-deferred-view], [data-smart-landing], [data-home-inbox], [data-app-shell]",
            );
            const where = owner
              ? (owner.getAttributeNames().find((n) => n.startsWith("data-")) ??
                "")
              : "";
            const name = `spinner(${where.replace(/^data-/, "")}${owner?.getAttribute("aria-label") ? ` ${owner.getAttribute("aria-label")}` : ""})`;
            if (!skeleton.includes(name)) skeleton.push(name);
          }
          if (rows.length || skeleton.length)
            frames.push({
              at: Math.round(performance.now() - start),
              order: rows.map((row) => row.dataset.threadInboxWrap!),
              skeleton,
            });
          if (performance.now() - start < 8000) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      };
      Object.assign(window, { __frames: frames, __record: record });
      record();
    });
    // A real network: /api/me in 300 ms, the Inbox's threads in 1500 ms.
    const late = (ms: number) => async (route: import("playwright").Route) => {
      await new Promise((done) => setTimeout(done, ms));
      await route.continue().catch(() => {});
    };
    await context.route(/\/api\/me(\?|$)/, late(300));
    await context.route(/\/api\/inbox\/threads(\?|$)/, late(1500));
    await context.route(/\/assets\//, late(150));
    // A phone's app that sleeps: its socket gets nothing while `asleep`.
    let asleep = false;
    await context.routeWebSocket(/\/(ws-me|realtime)/, (socket) => {
      const server = socket.connectToServer();
      server.onMessage((message) => {
        if (!asleep) socket.send(message);
      });
      socket.onMessage((message) => server.send(message));
    });
    const page = await context.newPage();
    const frames = async () =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              __frames: { at: number; order: string[]; skeleton: string[] }[];
            }
          ).__frames,
      );
    type Frame = { at: number; order: string[]; skeleton: string[] };
    const changes = (all: Frame[]) => {
      const list = all.filter((frame) => frame.order.length);
      return list
        .filter(
          (frame, i) =>
            i === 0 || numbers(frame.order) !== numbers(list[i - 1]!.order),
        )
        .map((frame) => `${frame.at}ms ${numbers(frame.order)}`);
    };
    // The loading phases: each run of frames with the same skeletons and with or without rows.
    const phases = (list: Frame[]) =>
      list
        .map((frame) => ({
          at: frame.at,
          what: [
            ...frame.skeleton.map((name) => name.replace(/^data-/, "")),
            ...(frame.order.length ? ["rows"] : []),
          ].join("+"),
        }))
        .filter((phase, i, all) => i === 0 || phase.what !== all[i - 1]!.what)
        .map((phase) => `${phase.at}ms ${phase.what}`);
    const settled = async (step: string, moves: 0 | 1) => {
      await page.waitForTimeout(8000);
      const list = await frames();
      const seen = changes(list);
      console.log(`list-settle (${tag}, ${step}): ${seen.join(" → ")}`);
      const loading = phases(list);
      console.log(
        `list-settle (${tag}, ${step}) skeletons: ${loading.join(" → ")}`,
      );
      // One skeleton for the whole load (Gimenes, df22340d msg 4121): never two at once, never one then another, and
      // none after the rows drew.
      const kinds = new Set(list.flatMap((frame) => frame.skeleton));
      const firstRows = list.findIndex((frame) => frame.order.length);
      if (
        kinds.size > 1 ||
        list.some((frame) => frame.skeleton.length > 1) ||
        (firstRows >= 0 &&
          list.slice(firstRows).some((frame) => frame.skeleton.length))
      )
        failures.push(
          `${tag} ${step}: more than one skeleton: ${loading.join(" → ")}`,
        );
      await page.screenshot({
        path: join(out, `list-settle-${step}-${tag}.png`),
      });
      shots.push(`list-settle-${step}-${tag}.png`);
      if (firstRows < 0) failures.push(`${tag} ${step}: no frame`);
      else if (seen.length > 1 + moves)
        failures.push(
          `${tag} ${step}: the list drew ${seen.join(" → ")} (${moves ? "more than one move" : "it moved after its first frame"})`,
        );
    };
    const listSelector =
      device === "phone" ? "[data-home-inbox-list]" : "[data-inbox-nav]";
    const row = (index: number) =>
      page.locator(
        `${listSelector} [data-thread-inbox-row="${room}/${ids[index]}"]`,
      );
    // cold: the app opens.
    await page.goto(`${base}/`);
    // The first frame with rows: it must be the whole list already.
    await page
      .locator(`${listSelector} [data-thread-inbox-wrap]`)
      .first()
      .waitFor();
    await page.screenshot({
      path: join(out, `list-settle-cold-first-${tag}.png`),
    });
    shots.push(`list-settle-cold-first-${tag}.png`);
    await row(0).waitFor();
    await settled("cold", 0);
    if (device === "phone") {
      // back: the fourth thread gets a new line while Ana reads it, and she goes back.
      await row(3).click();
      await page.waitForURL(new RegExp(`/b/${room}`));
      await page.locator("[data-phone-thread-bar]").waitFor();
      await page.waitForTimeout(500);
      await post(
        `/api/books/${room}/post`,
        {
          text: `@${ana.split("@")[0]} checklist da loja revisado.`,
          thread: ids[4],
        },
        bruno,
      );
      await page.waitForTimeout(1500);
      await page.evaluate(() =>
        (window as unknown as { __record(): void }).__record(),
      );
      await page.goBack();
      await row(0).waitFor();
      await settled("back", 0);
      // visible: the app sleeps while Bruno writes in the first thread, then shows again.
      const hide = (hidden: boolean) =>
        page.evaluate((hidden) => {
          if (hidden) {
            Object.defineProperty(document, "visibilityState", {
              configurable: true,
              get: () => "hidden",
            });
            Object.defineProperty(document, "hidden", {
              configurable: true,
              get: () => true,
            });
          } else {
            delete (document as { visibilityState?: unknown }).visibilityState;
            delete (document as { hidden?: unknown }).hidden;
          }
          document.dispatchEvent(new Event("visibilitychange"));
        }, hidden);
      asleep = true;
      await hide(true);
      await page.waitForTimeout(500);
      await post(
        `/api/books/${room}/post`,
        {
          text: `@${ana.split("@")[0]} os ícones novos estão no Figma.`,
          thread: ids[1],
        },
        bruno,
      );
      await page.waitForTimeout(1500);
      await page.evaluate(() =>
        (window as unknown as { __record(): void }).__record(),
      );
      asleep = false;
      await hide(false);
      await settled("visible", 1);
    }
    await context.close();
  }
  assert.deepEqual(failures, [], `list-settle: ${failures.join("; ")}`);
}

async function hiddenReadScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  // More than CONFIRM_MS (10 s).
  const CONFIRM_SECONDS = 11;
  // One read rule (docs/architecture.md, "The state module"): the app reads a thread only when the page is seen, as the
  // room does (room.here `visible`, #1502). A room "Produto · Leitura" with Ana's thread "Checklist da loja", where
  // Bruno wrote (unread for Ana, at the level "activity"). Ana opens the thread in a tab that is hidden: the thread
  // stays bold with its number in the room's list for CONFIRM_MS and more, and the room reads nothing (its u wait
  // stays in D1). When the tab shows again, the number goes and the room reads it; it does not come back. At 1440 and
  // 390 px, light and dark. The run fails if a hidden tab draws the thread read, or if the number comes back.
  const bruno = "bruno@example.test";
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string; email?: string };
  };
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  // Every variant runs to its end, so a failing run still saves each screen (the "before" of a pull request).
  const problems: string[] = [];
  const check = (ok: unknown, problem: string) => {
    if (!ok) problems.push(problem);
  };
  const expect = async <T>(
    read: () => Promise<T>,
    ok: (value: T) => boolean,
    ms = 8000,
  ) => {
    const end = Date.now() + ms;
    let value = await read();
    while (!ok(value)) {
      if (Date.now() > end)
        throw new Error(`hidden-read: still ${String(value)}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
      value = await read();
    }
  };
  const d1 = async (sql: string) => {
    // Local D1 can refuse a read while the dev server writes: try again.
    for (let attempt = 0; ; attempt++) {
      const result =
        await $`bunx wrangler d1 execute chat --local --json --command ${sql}`
          .quiet()
          .nothrow();
      if (result.exitCode === 0)
        return (
          (
            JSON.parse(result.stdout.toString()) as {
              results: Record<string, number>[];
            }[]
          )[0]?.results[0] ?? {}
        );
      if (attempt >= 4) throw new Error(`d1: ${result.stdout.toString()}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  };
  for (const scheme of ["light", "dark"] as const)
    for (const width of [1440, 390] as const) {
      const tag = `${scheme}-${width}`;
      // A new Ana each run (dev_as), so her lists have only this room.
      const ana = `ana.${crypto.randomUUID().slice(0, 8)}@example.test`;
      await post("/api/me", { name: "Ana Souza" }, ana);
      await $`bunx wrangler d1 execute chat --local --command ${`INSERT INTO notification_settings (email, level) VALUES ('${ana}', 'activity') ON CONFLICT(email) DO UPDATE SET level = excluded.level`}`.quiet();
      const { id: room } = await post(
        "/api/books",
        { title: "Produto · Leitura" },
        ana,
      );
      await post(`/api/books/${room}/members`, { email: bruno }, ana);
      await post(`/api/books/${room}/invite`, { yes: true }, bruno);
      const thread = crypto.randomUUID().slice(0, 8);
      const as = [
        { name: "dev_as", value: encodeURIComponent(ana), url: base },
      ];
      const seeding = await browser.newContext();
      await seeding.addCookies(as);
      const seed = await seeding.newPage();
      await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      await commands(seed, room, [
        { t: "epic", title: "Release 2.14: checklist da loja", id: thread },
        {
          t: "msg",
          thread,
          text: "Subi a lista do que falta para a loja.",
          client_id: crypto.randomUUID(),
        },
      ]);
      await seeding.close();
      await post(
        `/api/books/${room}/post`,
        { text: "Faltam só as capturas do iPad.", thread },
        bruno,
      );
      const unread = async () =>
        (
          await d1(
            `SELECT count(*) AS n FROM waits WHERE book_id = '${room}' AND email = '${ana}' AND ref = 'u${thread}'`,
          )
        ).n ?? 0;
      await expect(unread, (n) => n === 1);
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        ...(width === 390 ? { isMobile: true, hasTouch: true } : {}),
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies(as);
      // The tab is hidden from its first line (a tab opened in the background), until `__show()`.
      await context.addInitScript(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "hidden",
        });
        Object.defineProperty(document, "hidden", {
          configurable: true,
          get: () => true,
        });
        Object.assign(window, {
          __show() {
            delete (document as { visibilityState?: unknown }).visibilityState;
            delete (document as { hidden?: unknown }).hidden;
            document.dispatchEvent(new Event("visibilitychange"));
          },
        });
      });
      const page = await context.newPage();
      await page.goto(`${base}/b/${room}?t=${thread}`, {
        waitUntil: "networkidle",
      });
      let list = page.locator("body");
      if (width === 390) {
        const bar = page.locator("[data-phone-thread-bar]");
        await bar.waitFor();
        await bar.locator('[data-phone-thread-item="threads"]').tap();
        list = page.locator("[data-room-threads-panel]");
      }
      const row = list.locator(`[data-inbox-row="${thread}"]`).first();
      await row.waitFor();
      const drawn = async () => ({
        // The thread's red number (StateBadge) on its row.
        count: await row.locator("[data-state-badge]").count(),
        bold: await row.locator(".font-semibold").count(),
      });
      await page.waitForTimeout(1500);
      const hidden = await drawn();
      await page.screenshot({
        path: join(out, `hidden-read-hidden-${tag}.png`),
      });
      shots.push(`hidden-read-hidden-${tag}.png`);
      check(
        hidden.count && hidden.bold,
        `hidden-read ${tag}: a hidden tab drew the thread read (number ${hidden.count}, bold ${hidden.bold})`,
      );
      // More than CONFIRM_MS (10 s): what a hidden tab drew read and the room did not read would change by then.
      await page.waitForTimeout(CONFIRM_SECONDS * 1000);
      const later = await drawn();
      check(
        later.count && later.bold,
        `hidden-read ${tag}: the hidden tab's thread changed after CONFIRM_MS (number ${later.count}, bold ${later.bold})`,
      );
      check(
        (await unread()) === 1,
        `hidden-read ${tag}: the room read the thread for a hidden tab`,
      );
      await page.evaluate(() =>
        (window as unknown as { __show(): void }).__show(),
      );
      await expect(
        async () => (await drawn()).count,
        (n) => n === 0,
      );
      await expect(unread, (n) => n === 0);
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, `hidden-read-seen-${tag}.png`) });
      shots.push(`hidden-read-seen-${tag}.png`);
      // The number does not come back: the read is the room's too.
      await page.waitForTimeout(CONFIRM_SECONDS * 1000);
      check(
        (await drawn()).count === 0,
        `hidden-read ${tag}: the number came back after the tab showed`,
      );
      console.log(
        `hidden-read ${tag}: hidden number ${hidden.count} bold ${hidden.bold}, after ${CONFIRM_SECONDS} s number ${later.count} bold ${later.bold}`,
      );
      await context.close();
    }
  assert.deepEqual(problems, [], problems.join("\n"));
}

/**
 * One count for every badge (--one-count, docs/architecture.md "The state module"). One seeded account, all real data
 * on the dev server (no faked /api/me): Ana (level "activity") and Bruno. In "Produto", three threads of Ana where
 * Bruno replied (unread for Ana), one of them dismissed by Ana; in "Vendas", Bruno wrote in the main; Bruno wrote in
 * his DM with Ana; the smart Inbox's main has a notice unread; "Sala só com tarefa" has only a task waiting on Ana.
 * Every number must be its rows: the phone's Threads tab = the red rows of its list (2: the dismissed thread is on no
 * list and in no number); DMs = the numbers of the DMs' rows (1); Salas = the rooms' mains (1: Bruno @mentioned Ana in
 * "Vendas"), and Salas' rows (each room's number, its main and its threads) sum to Salas + Threads; the Inbox tab, the
 * window's title and the app's icon = the three tabs summed (4: not the smart Inbox's main); the rail's cube = Threads;
 * the favicon has its dot; "Marcar como lido" is off on the room with only a task.
 * At 390 and 1440 px, light and dark. The account is made once and kept: with SCREENS_PERSIST (the dev server's
 * --persist-to), the run on main and the run on the branch draw the same rows on one fresh database, so only the
 * numbers differ. Every variant runs to its end, so a failing run still saves each screen (the "before").
 */
async function oneCountScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const persist = process.env.SCREENS_PERSIST;
  const d1 = (sql: string) =>
    persist
      ? $`bunx wrangler d1 execute chat --local --json --persist-to ${persist} --command ${sql}`.quiet()
      : $`bunx wrangler d1 execute chat --local --json --command ${sql}`.quiet();
  const ana = "ana.onecount@example.test",
    bruno = "bruno.onecount@example.test";
  const call = async (
    method: string,
    path: string,
    body: unknown,
    email: string,
  ) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  };
  type Book = { id: string; title: string | null };
  const meOf = async () =>
    (await call("GET", "/api/me", undefined, ana)) as {
      books: Book[];
      counts: Record<string, Record<string, number>>;
    };
  const byTitle = (books: Book[], title: string) =>
    books.find((book) => book.title === title)?.id;
  let books = (await meOf()).books;
  if (!byTitle(books, "Produto")) {
    await call("POST", "/api/me", { name: "Ana Souza" }, ana);
    await call("POST", "/api/me", { name: "Bruno Lima" }, bruno);
    await d1(
      `INSERT INTO notification_settings (email, level) VALUES ('${ana}', 'activity') ON CONFLICT(email) DO UPDATE SET level = excluded.level`,
    );
    const room = async (title: string) => {
      const { id } = (await call("POST", "/api/books", { title }, ana)) as {
        id: string;
      };
      await call("POST", `/api/books/${id}/members`, { email: bruno }, ana);
      await call("POST", `/api/books/${id}/invite`, { yes: true }, bruno);
      return id;
    };
    const product = await room("Produto");
    const sales = await room("Vendas");
    const quiet = await room("Sala só com tarefa");
    const threads = [
      ["Contrato do cliente", "Revisei a cláusula 4, pode olhar?"],
      ["Deploy da API nova", "A migração rodou no staging."],
      ["Progresso da semana", "Resumo da semana no doc."],
    ].map(([title, reply]) => ({
      id: crypto.randomUUID().slice(0, 8),
      title: title!,
      reply: reply!,
    }));
    const seeding = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await seeding.addCookies([{ name: "dev_as", value: ana, url: base }]);
    const seed = await seeding.newPage();
    await seed.goto(`${base}/b/${product}`, { waitUntil: "networkidle" });
    await commands(
      seed,
      product,
      threads.flatMap((thread) => [
        { t: "epic", title: thread.title, id: thread.id },
        {
          t: "msg",
          thread: thread.id,
          text: `Abri: ${thread.title}.`,
          client_id: crypto.randomUUID(),
        },
      ]),
    );
    await seed.goto(`${base}/`, { waitUntil: "networkidle" });
    await seeding.close();
    for (const thread of threads)
      await call(
        "POST",
        `/api/books/${product}/post`,
        { text: thread.reply, thread: thread.id },
        bruno,
      );
    // In a room's main, only a mention makes it unread for you (shared/threadForYou.ts).
    const users = JSON.parse(
      (await d1(`SELECT uid FROM users WHERE email = '${ana}'`)).stdout
        .toString()
        .replace(/^[^[]*/, ""),
    ) as { results: { uid: string | null }[] }[];
    const uid = users[0]?.results[0]?.uid;
    if (!uid) throw new Error("one-count: Ana has no uid");
    await call(
      "POST",
      `/api/books/${sales}/post`,
      {
        text: `[@Ana Souza](https://chat.decocms.com/u/${uid}) fechei a proposta da Acme, pode olhar?`,
      },
      bruno,
    );
    const secret = (await Bun.file(".dev.vars").text()).match(
      /^SESSION_SECRET=["']?([^"'\n]+)/m,
    )?.[1];
    if (!secret)
      throw new Error("one-count: SESSION_SECRET is not in .dev.vars");
    const dm = await dmId({ SESSION_SECRET: secret } as never, bruno, ana);
    const writing = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await writing.addCookies([{ name: "dev_as", value: bruno, url: base }]);
    const writer = await writing.newPage();
    await writer.goto(`${base}/b/${dm}`, { waitUntil: "networkidle" });
    await send(writer, "Oi Ana! Viu o contrato?");
    await writing.close();
    // Ana dismissed one thread ("Deixar de acompanhar"), the smart Inbox's main has a notice unread for her, and a
    // task waits on her in a room with nothing to read (D1, as the room and the notice writer write them).
    const { id: smart } = (await call("POST", "/api/smart-inbox", {}, ana)) as {
      id: string;
    };
    const now = Date.now();
    await d1(
      `INSERT INTO thread_dismissals (book_id, thread, email, marker, dismissed, revision) VALUES ('${product}', '${threads[2]!.id}', '${ana}', ${now}, 1, 1);
       INSERT OR IGNORE INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES
         ('${smart}', 'umain', '${ana}', 'main', NULL, 'chat', 'Seu resumo de hoje', ${now}),
         ('${quiet}', 't1', '${ana}', 'main', NULL, '${bruno}', 'Revisar o orçamento', ${now})`,
    );
    // The u waits land when the rooms write them.
    for (let i = 0; i < 40; i++) {
      const counts = (await meOf()).counts;
      const n = Object.values(counts).reduce(
        (sum, threads) => sum + Object.keys(threads).length,
        0,
      );
      if (n >= 6) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    books = (await meOf()).books;
  }
  const quiet = byTitle(books, "Sala só com tarefa")!;
  const want = { threads: 2, rooms: 1, dms: 1, all: 4 };
  const problems: string[] = [];
  const check = (ok: unknown, problem: string) => {
    if (!ok) problems.push(problem);
  };
  const badgeOf = async (scope: Locator) => {
    const badge = scope.locator("[data-state-badge]").first();
    return (await badge.count())
      ? Number((await badge.textContent())?.trim() || 0)
      : 0;
  };
  /** The rows of a list with a red number. */
  const redRows = (rows: Locator) =>
    rows
      .filter({ has: rows.page().locator('[data-state-badge="unread"]') })
      .count();
  const titleOf = async (page: Page) =>
    Number(/\((\d+)\)/.exec(await page.title())?.[1] ?? 0);
  for (const scheme of ["light", "dark"] as const)
    for (const width of [390, 1440] as const) {
      const phone = width === 390;
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies([{ name: "dev_as", value: ana, url: base }]);
      // The app's icon (the Badging API): what the page set last.
      await context.addInitScript(() => {
        const record = (n: number) => {
          (window as unknown as { appBadge: number }).appBadge = n;
          return Promise.resolve();
        };
        Object.defineProperty(navigator, "setAppBadge", {
          value: (n?: number) => record(n ?? 0),
        });
        Object.defineProperty(navigator, "clearAppBadge", {
          value: () => record(0),
        });
      });
      const page = await context.newPage();
      // A computer opens the room with only a task (`/` would open the smart Inbox and read its main).
      await page.goto(phone ? `${base}/` : `${base}/b/${quiet}`, {
        waitUntil: "networkidle",
      });
      const tag = `${scheme}-${width}`;
      await page
        .waitForFunction(() => /\(\d+\)/.test(document.title), null, {
          timeout: 15_000,
        })
        .catch(() => {});
      await page.waitForTimeout(1000);
      const title = await titleOf(page);
      const icon = await page.evaluate(
        () => (window as unknown as { appBadge?: number }).appBadge ?? -1,
      );
      const favicon = await page.evaluate(() => {
        const link =
          document.querySelector<HTMLLinkElement>('link[rel="icon"]');
        return (
          !!link?.dataset.plainHref &&
          link.getAttribute("href") !== link.dataset.plainHref
        );
      });
      check(
        title === want.all,
        `${tag}: the title says ${title}, not ${want.all}`,
      );
      check(
        icon === want.all,
        `${tag}: the app's icon says ${icon}, not ${want.all}`,
      );
      check(favicon, `${tag}: the favicon has no dot`);
      if (phone) {
        const bar = page.locator("[data-phone-tabs]");
        await bar.waitFor();
        const tabs: Record<string, number> = {};
        for (const tab of ["inbox", "threads", "rooms", "dms"])
          tabs[tab] = await badgeOf(bar.locator(`[data-phone-tab="${tab}"]`));
        check(
          tabs.inbox === tabs.threads! + tabs.rooms! + tabs.dms!,
          `${tag}: the Inbox tab (${tabs.inbox}) is not the tabs summed`,
        );
        check(
          tabs.inbox === title,
          `${tag}: the Inbox tab (${tabs.inbox}) is not the title's (${title})`,
        );
        for (const [tab, n] of [
          ["inbox", want.all],
          ["threads", want.threads],
          ["rooms", want.rooms],
          ["dms", want.dms],
        ] as const)
          check(
            tabs[tab] === n,
            `${tag}: the ${tab} tab says ${tabs[tab]}, not ${n}`,
          );
        // Each tab's number is the red rows of its list.
        const threadRows = page.locator("[data-thread-inbox-row]");
        await threadRows.first().waitFor();
        await page.waitForTimeout(500);
        const threadsRed = await redRows(threadRows);
        check(
          threadsRed === tabs.threads,
          `${tag}: Threads says ${tabs.threads} but its list has ${threadsRed} red rows`,
        );
        await page.screenshot({
          path: join(out, `one-count-threads-${tag}.png`),
        });
        shots.push(`one-count-threads-${tag}.png`);
        for (const tab of ["rooms", "dms"] as const) {
          await bar.locator(`[data-phone-tab="${tab}"]`).tap();
          const rows = page.locator(
            `[data-home-chats=${tab}] [data-home-chat]`,
          );
          await rows.first().waitFor();
          await page.waitForTimeout(500);
          // A room's row has the room's number (its main and its threads); the tab has the mains only, the threads
          // are Threads' (Gimenes, df22340d msgs 3748 and 3798). So Salas' rows sum to Salas + Threads (every
          // thread here is in a room), and DMs' rows to DMs.
          let sum = 0;
          for (const row of await rows.all()) sum += await badgeOf(row);
          const should =
            tab === "rooms" ? tabs.rooms! + tabs.threads! : tabs.dms!;
          check(
            sum === should,
            `${tag}: ${tab}'s rows sum to ${sum}, not ${should} (the tab says ${tabs[tab]})`,
          );
          await page.screenshot({
            path: join(out, `one-count-${tab}-${tag}.png`),
          });
          shots.push(`one-count-${tab}-${tag}.png`);
        }
      } else {
        const cube = await badgeOf(page.locator('[data-tour="inbox"]'));
        check(
          cube === want.threads,
          `${tag}: the rail's cube says ${cube}, not ${want.threads}`,
        );
        await page.screenshot({ path: join(out, `one-count-${tag}.png`) });
        shots.push(`one-count-${tag}.png`);
        // "Marcar como lido" on the room with only a task waiting: nothing to read, so it is off.
        await page
          .locator(`[data-rail-item="${quiet}"]`)
          .first()
          .click({ button: "right" });
        await page.locator(`[data-room-menu="${quiet}"]`).waitFor();
        const item = page.getByRole("menuitem", { name: "Marcar como lido" });
        check(
          (await item.getAttribute("aria-disabled")) === "true" ||
            (await item.getAttribute("data-disabled")) !== null,
          `${tag}: "Marcar como lido" is on for a room with nothing to read`,
        );
        await page.waitForTimeout(300);
        await page.screenshot({ path: join(out, `one-count-menu-${tag}.png`) });
        shots.push(`one-count-menu-${tag}.png`);
        await page.keyboard.press("Escape");
      }
      await context.close();
    }
  if (problems.length) throw new Error(`one-count:\n${problems.join("\n")}`);
}

async function threadRoomLinkScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  // The room in a thread's top bar opens the room as a tap on a room in your list does, on its threads list
  // (`?threads=1`), on a phone (the room's icon) and on a computer (the crumb), the same link (RoomCrumbLink; Gimenes,
  // deco.chat msgs 4039, 4096). It is a new history entry; Back stays the history's back. A room "Produto · Leitura" of
  // a new test person (Ana) with the thread "Checklist da loja". At 390 and 1440 px, light and dark: from the home, open
  // the thread from its row, click the room's icon (the room's threads list shows), Back (the thread again), Back (the
  // home again). Then a room opened by itself from the room list (the phone's Salas, the computer's rail) opens on its
  // threads list, not on the thread you left (msg 4047). It saves the thread's top bar (and on a phone the link with
  // the keyboard's focus). The run fails if a step shows another place, or if the phone's link has no name or a hit
  // area under 44 px. `--before` saves only the thread's top bar.
  const before = flag("before");
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string; email?: string };
  };
  const mainText = "Bom dia! Hoje revisamos a vitrine de verão.";
  const threadText = "Falta só o print da tela de pagamento.";
  for (const width of [390, 1440] as const)
    for (const scheme of ["light", "dark"] as const) {
      const phone = width === 390;
      const tag = `${scheme}-${width}`;
      const ana = `ana.${crypto.randomUUID().slice(0, 8)}@example.test`;
      await post("/api/me", { name: "Ana Souza" }, ana);
      const { id: room } = await post(
        "/api/books",
        { title: "Produto · Leitura" },
        ana,
      );
      const thread = crypto.randomUUID().slice(0, 8);
      const as = [
        { name: "dev_as", value: encodeURIComponent(ana), url: base },
      ];
      const seeding = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      await seeding.addCookies(as);
      const seed = await seeding.newPage();
      await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      await commands(seed, room!, [
        {
          t: "msg",
          thread: "main",
          text: mainText,
          client_id: crypto.randomUUID(),
        },
        { t: "epic", title: "Checklist da loja", id: thread },
        {
          t: "msg",
          thread,
          text: threadText,
          client_id: crypto.randomUUID(),
        },
      ]);
      await seeding.close();
      const context = await browser.newContext({
        viewport: phone
          ? { width: 390, height: 844 }
          : { width: 1440, height: 900 },
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies(as);
      const page = await context.newPage();
      /** The app shows the room's threads list (`threads`: the phone's threads panel, the computer's sidebar beside
       *  the main chat), or the thread. */
      const at = async (what: string, want: "threads" | string) => {
        const list = want === "threads";
        try {
          await page.waitForURL(
            (url) =>
              url.pathname === `/b/${room}` &&
              (list
                ? url.searchParams.has("threads") && !url.searchParams.has("t")
                : url.searchParams.get("t") === want),
            { timeout: 8000 },
          );
          if (list)
            await page
              .locator(
                `${phone ? "[data-room-threads-panel]" : "[data-room-sidebar]:visible"} [data-inbox-row="${thread}"]`,
              )
              .first()
              .waitFor({ timeout: 8000 });
          if (!list || !phone)
            await page
              .locator("[data-chat-message]:visible", {
                hasText: list ? mainText : threadText,
              })
              .first()
              .waitFor({ timeout: 8000 });
        } catch {
          throw new Error(
            `thread-room-link (${tag}): ${what}: ${page.url()}, not ${list ? "the room's threads list" : "the thread"}`,
          );
        }
      };
      /** Where the run started: the home (a computer's home is the smart Inbox, `/b/si…`). */
      let start = "";
      const atHome = async (what: string) => {
        await page
          .waitForURL((url) => url.pathname === start, { timeout: 8000 })
          .catch(() => {
            throw new Error(
              `thread-room-link (${tag}): ${what}: ${page.url()}, not the home (${start})`,
            );
          });
      };
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      start = new URL(page.url()).pathname;
      await page
        .locator(`[data-thread-inbox-row="${room}/${thread}"]:visible`)
        .first()
        .click();
      await at("the thread's row", thread);
      await page.waitForTimeout(600);
      const bar = page.locator("[data-room-bar]:visible").first();
      await bar.screenshot({ path: join(out, `thread-room-link-${tag}.png`) });
      shots.push(`thread-room-link-${tag}.png`);
      // Before the change the icon opens nothing: the rest of the steps do not apply.
      if (before) {
        await context.close();
        continue;
      }
      // The room's icon in the thread's top bar.
      const icon = page
        .locator(
          phone
            ? "[data-phone-title] [data-room-avatar]"
            : "[data-room-bar-title] [data-room-avatar]",
        )
        .first();
      await icon.click();
      await at("after a click on the room's icon", "threads");
      await page.goBack();
      await at("after Back from the threads list", thread);
      // Back in the thread: the phone's link has a name, a 44 px hit area and a focus ring.
      if (phone) {
        const link = page.locator("[data-phone-room-link]");
        const name = await link.getAttribute("aria-label");
        assert.ok(
          name?.includes("Produto · Leitura"),
          `thread-room-link (${tag}): the link's name is ${name}`,
        );
        const area = await link.evaluate((node) => {
          const after = getComputedStyle(node, "::after");
          return [parseFloat(after.width), parseFloat(after.height)];
        });
        assert.ok(
          area[0]! >= 44 && area[1]! >= 44,
          `thread-room-link (${tag}): the hit area is ${area.join(" x ")} px`,
        );
        // The keyboard's focus: Tab from ← lands on the link, with its ring.
        await page.locator("[data-phone-back]:visible").first().focus();
        await page.keyboard.press("Tab");
        assert.ok(
          await link.evaluate((node) => node.matches(":focus-visible")),
          `thread-room-link (${tag}): Tab after ← does not focus the link`,
        );
        await page.waitForTimeout(200);
        await bar.screenshot({
          path: join(out, `thread-room-link-focus-${tag}.png`),
        });
        shots.push(`thread-room-link-focus-${tag}.png`);
        await link.blur();
      }
      await page.goBack();
      await atHome("after a second Back");
      // The room by itself from the room list: its threads list, not the thread you left (msgs 4047, 4096).
      if (phone) {
        await page.locator('[data-phone-tab="rooms"]').click();
        await page
          .locator(`[data-home-chats] [data-home-chat="${room}"]:visible`)
          .first()
          .click();
      } else
        await page
          .locator(`[data-app-navigation] [data-room-id="${room}"] a`)
          .first()
          .click();
      await at("a room opened from the room list", "threads");
      await page.waitForTimeout(400);
      await page.screenshot({
        path: join(out, `thread-room-link-list-${tag}.png`),
      });
      shots.push(`thread-room-link-list-${tag}.png`);
      await context.close();
    }
}

/**
 * One row list for rooms and DMs (--one-rows, docs/architecture.md "The state module", `roomRows`). One seeded account,
 * all real data on the dev server (no faked /api/me): Ana, Bruno and Carla. Rooms of Ana with Bruno: "Linhas Produto"
 * (Bruno wrote in the main: bold, no number), "Linhas Vendas" (Bruno @mentioned Ana: a red number), "Linhas Quieta"
 * and "Linhas Tarefas" (nothing new; a task waits on Ana in the second). DMs: Bruno wrote to Ana (unread), Carla wrote
 * and Ana read it, then a task of Carla's DM waits on Ana; Ana never wrote in her own DM ("Você").
 * At 1440 px it reads the rail (its rooms with their mark and number, its DM pictures), the DM list (the sidebar's DMs
 * tab) and the DM rows of the Inbox's Conversas; at 390 px the phone's Salas and DMs. Every list must have the same
 * rooms (the rail keeps your order) with the same unread state, and the same DMs in the same order with the same bold;
 * the rail's DM pictures are the DM list's bold rows, in its order. Light and dark. The account is made once and kept
 * (SCREENS_PERSIST, as --one-count), so a run on main and a run on the branch draw the same rows. Every variant runs to
 * its end, so a failing run still saves each screen (the "before").
 */
async function oneRowsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const persist = process.env.SCREENS_PERSIST;
  const d1 = (sql: string) =>
    persist
      ? $`bunx wrangler d1 execute chat --local --json --persist-to ${persist} --command ${sql}`.quiet()
      : $`bunx wrangler d1 execute chat --local --json --command ${sql}`.quiet();
  const ana = "ana.onerows@example.test",
    bruno = "bruno.onerows@example.test",
    carla = "carla.onerows@example.test";
  const call = async (
    method: string,
    path: string,
    body: unknown,
    email: string,
  ) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  };
  type Book = { id: string; title: string | null; dm?: number | null };
  const meOf = async () =>
    (await call("GET", "/api/me", undefined, ana)) as {
      books: Book[];
      waits: { book_id: string; ref: string }[];
    };
  const byTitle = (books: Book[], title: string) =>
    books.find((book) => book.title === title)?.id;
  const secret = (await Bun.file(".dev.vars").text()).match(
    /^SESSION_SECRET=["']?([^"'\n]+)/m,
  )?.[1];
  if (!secret) throw new Error("one-rows: SESSION_SECRET is not in .dev.vars");
  const dmWith = (other: string) =>
    dmId({ SESSION_SECRET: secret } as never, other, ana);
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  /** Opens `path` as `email` at 1440 px; with `text`, sends it there. */
  const visit = async (email: string, path: string, text?: string) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await context.addCookies([{ name: "dev_as", value: email, url: base }]);
    const page = await context.newPage();
    await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
    if (text) await send(page, text);
    else await page.waitForTimeout(2000);
    await context.close();
  };
  let books = (await meOf()).books;
  if (!byTitle(books, "Linhas Produto")) {
    await call("POST", "/api/me", { name: "Ana Souza" }, ana);
    await call("POST", "/api/me", { name: "Bruno Lima" }, bruno);
    await call("POST", "/api/me", { name: "Carla Dias" }, carla);
    await d1(
      `INSERT INTO notification_settings (email, level) VALUES ('${ana}', 'activity') ON CONFLICT(email) DO UPDATE SET level = excluded.level`,
    );
    const room = async (title: string) => {
      const { id } = (await call("POST", "/api/books", { title }, ana)) as {
        id: string;
      };
      await call("POST", `/api/books/${id}/members`, { email: bruno }, ana);
      await call("POST", `/api/books/${id}/invite`, { yes: true }, bruno);
      return id;
    };
    await room("Linhas Quieta");
    const tasks = await room("Linhas Tarefas");
    const product = await room("Linhas Produto");
    const sales = await room("Linhas Vendas");
    // Carla writes to Ana, and Ana reads it (her page is seen: it reads the DM).
    const carlaDm = await dmWith(carla);
    await visit(carla, `/b/${carlaDm}`, "Bom dia, Ana! Te mandei a planilha.");
    await pause(1000);
    await visit(ana, `/b/${carlaDm}`);
    await pause(1000);
    await call(
      "POST",
      `/api/books/${product}/post`,
      { text: "Subi a versão nova do app." },
      bruno,
    );
    await pause(1000);
    const users = JSON.parse(
      (await d1(`SELECT uid FROM users WHERE email = '${ana}'`)).stdout
        .toString()
        .replace(/^[^[]*/, ""),
    ) as { results: { uid: string | null }[] }[];
    const uid = users[0]?.results[0]?.uid;
    if (!uid) throw new Error("one-rows: Ana has no uid");
    await call(
      "POST",
      `/api/books/${sales}/post`,
      {
        text: `[@Ana Souza](https://chat.decocms.com/u/${uid}) a proposta da Acme saiu, pode olhar?`,
      },
      bruno,
    );
    await pause(1000);
    await visit(bruno, `/b/${await dmWith(bruno)}`, "Oi Ana! Viu a proposta?");
    // A task waits on Ana in a room and in Carla's DM, where nothing is new (D1, as the room writes it).
    const now = Date.now();
    await d1(
      `INSERT OR IGNORE INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES
         ('${tasks}', 't1', '${ana}', 'main', NULL, '${bruno}', 'Revisar o orçamento', ${now}),
         ('${carlaDm}', 't1', '${ana}', 'main', NULL, '${carla}', 'Conferir a planilha', ${now})`,
    );
    for (let i = 0; i < 40; i++) {
      const me = await meOf();
      if (
        me.books.length >= 6 &&
        me.waits.filter((wait) => wait.ref.startsWith("u")).length >= 2
      )
        break;
      await pause(500);
    }
    books = (await meOf()).books;
  }
  const rooms = new Set(
    books.filter((book) => book.title?.startsWith("Linhas ")).map((b) => b.id),
  );
  const brunoDm = await dmWith(bruno),
    carlaDm = await dmWith(carla);
  const problems: string[] = [];
  const check = (ok: unknown, problem: string) => {
    if (!ok) problems.push(problem);
  };
  const numberOf = async (scope: Locator) => {
    const badge = scope.locator("[data-state-badge]").first();
    return (await badge.count())
      ? Number((await badge.textContent())?.trim() || 0)
      : 0;
  };
  type Row = { id: string; bold: boolean; red: number };
  /** A list's rows (InboxRow): id, bold and red number, in the order drawn. */
  const rowsOf = async (rows: Locator, attr: string): Promise<Row[]> => {
    const out: Row[] = [];
    for (const row of await rows.all()) {
      const title = row.locator("[data-inbox-title-line] > span").first();
      out.push({
        id: (await row.getAttribute(attr)) ?? "",
        bold: /\bfont-semibold\b/.test(
          (await title.getAttribute("class")) ?? "",
        ),
        red: await numberOf(row),
      });
    }
    return out;
  };
  const say = (rows: Row[]) =>
    rows
      .map(
        (row) =>
          `${row.id === brunoDm ? "DM Bruno" : row.id === carlaDm ? "DM Carla" : (books.find((b) => b.id === row.id)?.title ?? row.id)}${row.bold ? "*" : ""}${row.red ? `(${row.red})` : ""}`,
      )
      .join(", ");
  for (const scheme of ["light", "dark"] as const) {
    const seen: Record<string, Row[]> = {};
    for (const width of [1440, 390] as const) {
      const phone = width === 390;
      const tag = `${scheme}-${width}`;
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies([{ name: "dev_as", value: ana, url: base }]);
      const page = await context.newPage();
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1500);
      if (phone) {
        const bar = page.locator("[data-phone-tabs]");
        await bar.waitFor();
        for (const tab of ["rooms", "dms"] as const) {
          await bar.locator(`[data-phone-tab="${tab}"]`).tap();
          const rows = page.locator(
            `[data-home-chats=${tab}] [data-home-chat]`,
          );
          await rows.first().waitFor();
          await page.waitForTimeout(500);
          seen[`phone-${tab}`] = await rowsOf(rows, "data-home-chat");
          await page.screenshot({
            path: join(out, `one-rows-${tab}-${tag}.png`),
          });
          shots.push(`one-rows-${tab}-${tag}.png`);
        }
      } else {
        // The rail: its rooms (your order) with their mark and number, and its DM pictures.
        const rail: Row[] = [];
        for (const item of await page
          .locator('[data-rail-item][data-rail-kind="room"]')
          .all()) {
          const id = (await item.getAttribute("data-rail-item")) ?? "";
          // An idle tile draws no mark.
          const mark = item.locator("[data-rail-pill]").first();
          const pill = (await mark.count())
            ? await mark.getAttribute("data-rail-pill")
            : "idle";
          const red = await numberOf(item);
          rail.push({
            id,
            bold: pill === "human" || pill === "agent" || red > 0,
            red,
          });
        }
        seen.rail = rail;
        // A DM's picture draws its number with Count.
        seen.railDms = await Promise.all(
          (await page.locator("[data-rail-dm]").all()).map(async (item) => {
            const count = item.locator("[data-count]").first();
            return {
              id: (await item.getAttribute("data-rail-dm")) ?? "",
              bold: true,
              red: (await count.count())
                ? Number(await count.getAttribute("data-count"))
                : 0,
            };
          }),
        );
        // The DM list: the sidebar's DMs tab.
        await page.locator('[data-list-pill="dms"]').click();
        const dms = page.locator("[data-dm-nav] li[data-dm]");
        await dms.first().waitFor();
        await page.waitForTimeout(500);
        seen.dms = await rowsOf(dms, "data-dm");
        await page.screenshot({ path: join(out, `one-rows-dms-${tag}.png`) });
        shots.push(`one-rows-dms-${tag}.png`);
        // Conversas: the threads and the DM rows in one list.
        await page.locator('[data-list-pill="all"]').click();
        const conversations = page.locator("[data-inbox-conversation]");
        await conversations.first().waitFor();
        await page.waitForTimeout(500);
        seen.conversas = await rowsOf(conversations, "data-inbox-conversation");
        await page.screenshot({
          path: join(out, `one-rows-conversas-${tag}.png`),
        });
        shots.push(`one-rows-conversas-${tag}.png`);
      }
      await context.close();
    }
    const tag = scheme;
    const mine = (rows: Row[] = []) => rows.filter((row) => rooms.has(row.id));
    const salas = mine(seen["phone-rooms"]),
      rail = mine(seen.rail);
    console.log(
      `one-rows ${tag}: salas ${say(salas)} | rail ${say(rail)} | DMs (phone) ${say(seen["phone-dms"] ?? [])} | DMs (computer) ${say(seen.dms ?? [])} | Conversas ${say(seen.conversas ?? [])} | rail DMs ${say(seen.railDms ?? [])}`,
    );
    // The same rooms, with the same unread state and number (the rail keeps your order).
    const sorted = (rows: Row[]) =>
      JSON.stringify([...rows].sort((a, b) => a.id.localeCompare(b.id)));
    check(
      sorted(salas) === sorted(rail),
      `${tag}: Salas (${say(salas)}) and the rail (${say(rail)}) differ`,
    );
    check(
      salas.length === 4,
      `${tag}: Salas has ${salas.length} of the 4 rooms`,
    );
    for (const [title, bold] of [
      ["Linhas Vendas", true],
      ["Linhas Produto", true],
      ["Linhas Quieta", false],
      ["Linhas Tarefas", false],
    ] as const) {
      const row = salas.find((one) => one.id === byTitle(books, title));
      check(row?.bold === bold, `${tag}: ${title} bold is ${row?.bold}`);
    }
    // The same DMs, in the same order, with the same bold and number.
    const phoneDms = seen["phone-dms"] ?? [],
      desk = seen.dms ?? [],
      conversas = seen.conversas ?? [];
    check(
      JSON.stringify(phoneDms) === JSON.stringify(desk),
      `${tag}: DMs on the phone (${say(phoneDms)}) and the DM list (${say(desk)}) differ`,
    );
    check(
      JSON.stringify(desk) === JSON.stringify(conversas),
      `${tag}: the DM list (${say(desk)}) and Conversas' DMs (${say(conversas)}) differ`,
    );
    check(
      desk[0]?.id === brunoDm && desk[0]?.bold,
      `${tag}: Bruno's DM is not the first, bold`,
    );
    check(
      desk.some((row) => row.id === carlaDm && !row.bold),
      `${tag}: Carla's DM (read, a task waits) is not plain`,
    );
    // The rail's DM pictures are the DM list's bold rows, in its order, with the row's number.
    const boldDms = desk
      .filter((row) => row.bold)
      .map((row) => ({ id: row.id, red: row.red }));
    const railDms = (seen.railDms ?? []).map((row) => ({
      id: row.id,
      red: row.red,
    }));
    check(
      JSON.stringify(railDms) === JSON.stringify(boldDms),
      `${tag}: the rail's DMs (${say(seen.railDms ?? [])}) are not the DM list's bold rows (${say(desk)})`,
    );
  }
  if (problems.length) throw new Error(`one-rows:\n${problems.join("\n")}`);
}

async function forYouHeadsScreens(browser: import("playwright").Browser) {
  // Every member's Inbox row of a thread has the same head (Gimenes: the list moved after it drew). Ana opens a thread
  // and writes; Bruno, then Carla, write their first line there. After each line, the D1 rows (for_you) of all who
  // write there must have that line's ts and text. Two rooms: one where the members came in before anyone opened it
  // (the room did not know its id yet: its mirror of the rows stayed empty and only the author's row got the line)
  // and one that Ana opened first. Data only: no screen.
  const post = async (path: string, body: unknown, email: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  };
  const rows = async (room: string, thread: string) => {
    // Local D1 can refuse a read while the dev server writes: try again.
    for (let attempt = 0; ; attempt++) {
      const out =
        await $`bunx wrangler d1 execute chat --local --json --command ${`SELECT email, ts, last_text FROM for_you WHERE book_id = '${room}' AND thread = '${thread}' ORDER BY email`}`
          .quiet()
          .nothrow();
      if (out.exitCode === 0)
        return (
          JSON.parse(out.stdout.toString()) as {
            results: { email: string; ts: number; last_text: string }[];
          }[]
        )[0]!.results;
      if (attempt >= 4) throw new Error(`d1: ${out.stdout.toString()}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  };
  const failures: string[] = [];
  for (const opened of [false, true]) {
    const tag = opened ? "opened" : "unopened";
    const id = () => crypto.randomUUID().slice(0, 8);
    const [ana, bruno, carla] = ["ana", "bruno", "carla"].map(
      (who) => `${who}.${id()}@example.test`,
    ) as [string, string, string];
    for (const [email, name] of [
      [ana, "Ana Souza"],
      [bruno, "Bruno Lima"],
      [carla, "Carla Dias"],
    ] as const)
      await post("/api/me", { name }, email);
    const { id: room } = (await post(
      "/api/books",
      { title: "Produto · Cabeças" },
      ana,
    )) as { id: string };
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await context.addCookies([
      { name: "dev_as", value: encodeURIComponent(ana), url: base },
    ]);
    const page = await context.newPage();
    if (opened)
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    for (const who of [bruno, carla]) {
      await post(`/api/books/${room}/members`, { email: who }, ana);
      await post(`/api/books/${room}/invite`, { yes: true }, who);
    }
    if (!opened)
      await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    const thread = id();
    await commands(page, room, [
      { t: "epic", title: "Revisar o contrato do fornecedor", id: thread },
      {
        t: "msg",
        thread,
        text: "Subi a minuta, dá uma olhada.",
        client_id: crypto.randomUUID(),
      },
    ]);
    await context.close();
    for (const [who, text] of [
      [bruno, "Li a minuta, falta a cláusula de prazo."],
      [carla, "Mandei a cláusula de prazo pro jurídico."],
    ] as const) {
      await post(`/api/books/${room}/post`, { text, thread }, who);
      const end = Date.now() + 15_000;
      let found = await rows(room, thread);
      const settled = () =>
        found.length >= 2 &&
        found.some((r) => r.email === who) &&
        found.every((r) => r.last_text === text && r.ts === found[0]!.ts);
      while (!settled() && Date.now() < end) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        found = await rows(room, thread);
      }
      if (!settled())
        failures.push(
          `for-you-heads ${tag}: after ${who.split(".")[0]}'s first line, ${found
            .map((r) => `${r.email.split(".")[0]} ${r.ts} "${r.last_text}"`)
            .join("; ")}`,
        );
    }
  }
  if (failures.length) throw new Error(failures.join("\n"));
  console.log("for-you-heads: every row has the newest line");
}

/**
 * One thread map (--one-threads, docs/architecture.md "The state module", `threadRows`). One seeded account, all real
 * data on the dev server: Ana and Bruno. In "Fios Produto" (starred), Ana opened three threads: Bruno replied in
 * "Contrato do cliente" (unread for Ana), Bruno replied and Ana answered in "Deploy da API nova" (read), and only Ana
 * wrote in "Progresso da semana". In "Fios Vendas", Bruno replied in Ana's "Proposta da Acme" (unread).
 * The pages' clock is 2 h 40 min after the seed, so a time in hours shows. At 1440 px it reads Conversas, the room's
 * threads list and the starred room's hover list; at 390 px the phone's Threads tab and the room's threads panel.
 * Every surface must show the same title, preview, time, red number and bold for the same thread (bold: new since you
 * read it, everywhere; decision B of divergence 3, --thread-bold). Light and dark.
 * The account is made once and kept (SCREENS_PERSIST, as --one-count), so a run on main and a run on the branch draw
 * the same rows. Every variant runs to its end, so a failing run still saves each screen (the "before").
 */
async function oneThreadsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const ana = "ana.onethreads@example.test",
    bruno = "bruno.onethreads@example.test";
  const call = async (
    method: string,
    path: string,
    body: unknown,
    email: string,
  ) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  };
  type Book = { id: string; title: string | null };
  type Wait = { book_id: string; thread: string; ref: string };
  const meOf = async () =>
    (await call("GET", "/api/me", undefined, ana)) as {
      books: Book[];
      waits: Wait[];
    };
  const byTitle = (books: Book[], title: string) =>
    books.find((book) => book.title === title)?.id;
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  type Seeded = { room: string; id: string; title: string };
  const list = async () =>
    (
      (await call("GET", "/api/inbox/threads?limit=50", undefined, ana)) as {
        threads: { book_id: string; thread: string; title: string }[];
      }
    ).threads;
  let books = (await meOf()).books;
  if (!byTitle(books, "Fios Produto")) {
    await call("POST", "/api/me", { name: "Ana Souza" }, ana);
    await call("POST", "/api/me", { name: "Bruno Lima" }, bruno);
    const room = async (title: string) => {
      const { id } = (await call("POST", "/api/books", { title }, ana)) as {
        id: string;
      };
      await call("POST", `/api/books/${id}/members`, { email: bruno }, ana);
      await call("POST", `/api/books/${id}/invite`, { yes: true }, bruno);
      return id;
    };
    const product = await room("Fios Produto");
    const sales = await room("Fios Vendas");
    await call(
      "POST",
      `/api/books/${product}/favorite`,
      { favorite: true },
      ana,
    );
    const made = (room: string, title: string): Seeded => ({
      room,
      id: crypto.randomUUID().slice(0, 8),
      title,
    });
    const contract = made(product, "Contrato do cliente"),
      deploy = made(product, "Deploy da API nova"),
      weekly = made(product, "Progresso da semana"),
      acme = made(sales, "Proposta da Acme");
    const seeding = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await seeding.addCookies([{ name: "dev_as", value: ana, url: base }]);
    const seed = await seeding.newPage();
    for (const thread of [weekly, deploy, contract, acme]) {
      await seed.goto(`${base}/b/${thread.room}`, { waitUntil: "networkidle" });
      await commands(seed, thread.room, [
        { t: "epic", title: thread.title, id: thread.id },
        {
          t: "msg",
          thread: thread.id,
          text: `Abri: ${thread.title}.`,
          client_id: crypto.randomUUID(),
        },
      ]);
      await pause(800);
    }
    await seed.goto(`${base}/`, { waitUntil: "networkidle" });
    await seeding.close();
    await call(
      "POST",
      `/api/books/${product}/post`,
      { text: "Rodei a migração no staging.", thread: deploy.id },
      bruno,
    );
    await pause(800);
    await call(
      "POST",
      `/api/books/${product}/post`,
      { text: "Valeu, vou subir hoje.", thread: deploy.id },
      ana,
    );
    await pause(800);
    await call(
      "POST",
      `/api/books/${product}/post`,
      { text: "Revisei a cláusula 4, pode olhar?", thread: contract.id },
      bruno,
    );
    await pause(800);
    await call(
      "POST",
      `/api/books/${sales}/post`,
      { text: "Mandei a proposta revisada pra Acme.", thread: acme.id },
      bruno,
    );
    for (let i = 0; i < 60; i++) {
      const [me, threads] = await Promise.all([meOf(), list()]);
      if (
        me.waits.filter((wait) => wait.ref.startsWith("u")).length >= 2 &&
        threads.length >= 4
      )
        break;
      await pause(500);
    }
    books = (await meOf()).books;
  }
  const product = byTitle(books, "Fios Produto")!,
    sales = byTitle(books, "Fios Vendas")!;
  const seeded = (await list()).filter(
    (thread) => thread.book_id === product || thread.book_id === sales,
  );
  const keyOf = new Map(
    seeded.map((thread) => [
      thread.title,
      `${thread.book_id}/${thread.thread}`,
    ]),
  );
  const titles = [
    "Contrato do cliente",
    "Deploy da API nova",
    "Progresso da semana",
    "Proposta da Acme",
  ];
  if (titles.some((title) => !keyOf.has(title)))
    throw new Error(
      `one-threads: the seed has ${[...keyOf.keys()].join(", ")}`,
    );
  const problems: string[] = [];
  const check = (ok: unknown, problem: string) => {
    if (!ok) problems.push(problem);
  };
  type Row = {
    title: string;
    preview: string;
    time: string;
    bold: boolean;
    red: number;
  };
  /** The rows of a list (InboxRow), by thread key: title, preview (without the room's name), time, bold, number. */
  const rowsOf = async (rows: Locator, attr: string, room?: string) => {
    const out = new Map<string, Row>();
    for (const row of await rows.all()) {
      const id = (await row.getAttribute(attr)) ?? "";
      const read = await row.evaluate((node) => {
        const line = node.querySelector("[data-inbox-title-line]");
        const title = line?.querySelector(":scope > span");
        const time = [...(line?.querySelectorAll(":scope > span") ?? [])]
          .filter((span) => span.className.includes("text-[11px]"))
          .at(-1);
        const preview = node
          .querySelector("[data-inbox-preview-line]")
          ?.cloneNode(true) as HTMLElement | undefined;
        preview?.querySelector("[data-inbox-place]")?.remove();
        preview?.querySelector("[data-state-badge]")?.remove();
        preview?.querySelector("[data-inbox-tasks]")?.remove();
        const badge = node.querySelector("[data-state-badge]");
        return {
          title: title?.textContent?.trim() ?? "",
          bold: /\bfont-semibold\b/.test(title?.className ?? ""),
          time: time?.textContent?.trim() ?? "",
          preview: (preview?.textContent ?? "")
            .replace(/^\s*·\s*/, "")
            .replace(/\s+/g, " ")
            .trim(),
          red: badge ? Number(badge.textContent?.trim() || 0) : 0,
        };
      });
      out.set(room ? `${room}/${id}` : id, read);
    }
    return out;
  };
  // The pages' clock: 2 h 40 min after now (Math.floor and Math.round give another hour).
  const later = Date.now() + 160 * 60_000;
  const say = (row: Row | undefined) =>
    row
      ? `"${row.title}" "${row.preview}" ${row.time}${row.bold ? " bold" : ""}${row.red ? ` (${row.red})` : ""}`
      : "missing";
  for (const scheme of ["light", "dark"] as const) {
    const seen: Record<string, Map<string, Row>> = {};
    for (const width of [1440, 390] as const) {
      const phone = width === 390;
      const tag = `${scheme}-${width}`;
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies([{ name: "dev_as", value: ana, url: base }]);
      const page = await context.newPage();
      await page.clock.install({ time: later });
      try {
        if (phone) {
          await page.goto(`${base}/`, { waitUntil: "networkidle" });
          const bar = page.locator("[data-phone-tabs]");
          await bar.waitFor();
          await bar.locator('[data-phone-tab="threads"]').tap();
          const rows = page.locator("[data-thread-inbox-row]");
          await rows.first().waitFor();
          await page.waitForTimeout(800);
          seen["phone Threads"] = await rowsOf(rows, "data-thread-inbox-row");
          await page.screenshot({
            path: join(out, `one-threads-phone-threads-${tag}.png`),
          });
          shots.push(`one-threads-phone-threads-${tag}.png`);
          // The room's threads panel, from a thread with nothing new (opening it reads nothing else).
          const open = keyOf.get("Progresso da semana")!.split("/")[1]!;
          await page.goto(`${base}/b/${product}?t=${open}`, {
            waitUntil: "networkidle",
          });
          const threadBar = page.locator("[data-phone-thread-bar]");
          await threadBar.waitFor();
          await threadBar.locator('[data-phone-thread-item="threads"]').tap();
          const panel = page.locator("[data-room-threads-panel]");
          await panel.locator("[data-inbox-row]").first().waitFor();
          await page.waitForTimeout(800);
          seen["phone room panel"] = await rowsOf(
            panel.locator("[data-inbox-row]"),
            "data-inbox-row",
            product,
          );
          await page.screenshot({
            path: join(out, `one-threads-phone-room-${tag}.png`),
          });
          shots.push(`one-threads-phone-room-${tag}.png`);
        } else {
          await page.goto(`${base}/`, { waitUntil: "networkidle" });
          const nav = page.locator("[data-inbox-nav] [data-thread-inbox-row]");
          await nav.first().waitFor();
          await page.waitForTimeout(800);
          seen.Conversas = await rowsOf(nav, "data-thread-inbox-row");
          await page.screenshot({
            path: join(out, `one-threads-conversas-${tag}.png`),
          });
          shots.push(`one-threads-conversas-${tag}.png`);
          // The starred room's hover list.
          await page.locator(`[data-pinned-room="${product}"] a`).hover();
          const pinned = page.locator(
            `[data-pinned-room-threads="${product}"] [data-thread-inbox-row]`,
          );
          await pinned.first().waitFor();
          await page.waitForTimeout(800);
          seen.pinned = await rowsOf(pinned, "data-thread-inbox-row");
          await page.screenshot({
            path: join(out, `one-threads-pinned-${tag}.png`),
          });
          shots.push(`one-threads-pinned-${tag}.png`);
          await page.mouse.move(900, 450);
          // Each room's threads list (it opens on main: it reads no thread).
          const room = new Map<string, Row>();
          for (const id of [product, sales]) {
            await page.goto(`${base}/b/${id}`, { waitUntil: "networkidle" });
            const rows = page.locator("[data-inbox-row]");
            await rows.first().waitFor();
            await page.waitForTimeout(800);
            for (const [key, row] of await rowsOf(rows, "data-inbox-row", id))
              room.set(key, row);
            if (id === product) {
              await page.screenshot({
                path: join(out, `one-threads-room-${tag}.png`),
              });
              shots.push(`one-threads-room-${tag}.png`);
            }
          }
          seen["room list"] = room;
        }
      } finally {
        await context.close();
      }
    }
    // Bold: new since you read it, in every list (decision B of divergence 3, #1505).
    const same = (a: Row | undefined, b: Row | undefined) =>
      JSON.stringify(a) === JSON.stringify(b);
    for (const title of titles) {
      const key = keyOf.get(title)!;
      // The starred room's list and the phone's room panel are Fios Produto's only.
      const views = Object.entries(seen).filter(
        ([name]) =>
          key.startsWith(`${product}/`) ||
          (name !== "pinned" && name !== "phone room panel"),
      );
      console.log(
        `one-threads ${scheme} ${title}: ${views.map(([name, rows]) => `${name} ${say(rows.get(key))}`).join(" | ")}`,
      );
      for (const [name, rows] of views) {
        check(rows.has(key), `${scheme}: ${title} is not in ${name}`);
        for (const [other, them] of views) {
          if (other <= name) continue;
          check(
            same(rows.get(key), them.get(key)),
            `${scheme}: ${title}: ${name} ${say(rows.get(key))} and ${other} ${say(them.get(key))} differ`,
          );
        }
      }
    }
    // Bruno's replies are new for Ana but not for her (her level is "mentions"): no number anywhere; Deploy, where
    // she wrote last, is plain everywhere.
    const deploy = keyOf.get("Deploy da API nova")!;
    for (const [name, rows] of Object.entries(seen)) {
      const row = rows.get(deploy);
      check(
        row && !row.bold && !row.red,
        `${scheme}: Deploy da API nova is not plain in ${name} (${say(row)})`,
      );
    }
  }
  if (problems.length) throw new Error(`one-threads:\n${problems.join("\n")}`);
}

/**
 * One intent for each change (--one-intents, docs/architecture.md "The state module", state/intents.ts). One seeded
 * account on the dev server: Ana, with Bruno in "Intenções Produto". Ana's agent is stuck in her thread "Revisar os
 * ícones" (its b wait, written straight into D1 as the agent's would be). Ana opens the thread; the bar over the
 * composer asks her ("Seu agent espera você no terminal") and she presses ✓ Feito. For the 5 s of Desfazer, the wait
 * is gone from every list at once, not only from the composer (Gimenes: one logic): at 1440 px the Inbox's Conversas
 * row and the room's own threads list; at 390 px the room's threads panel. Desfazer brings it back in every list; ✓
 * Feito again, left to its end, sends it and it stays gone after /api/me. Light and dark. Every variant runs to its end,
 * so a failing run still saves each screen (the "before").
 */
async function oneIntentsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const persist = process.env.SCREENS_PERSIST;
  const d1 = (sql: string) =>
    persist
      ? $`bunx wrangler d1 execute chat --local --json --persist-to ${persist} --command ${sql}`.quiet()
      : $`bunx wrangler d1 execute chat --local --json --command ${sql}`.quiet();
  const ana = "ana.oneintents@example.test",
    bruno = "bruno.oneintents@example.test";
  const call = async (
    method: string,
    path: string,
    body: unknown,
    email: string,
  ) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  };
  type Book = { id: string; title: string | null };
  const meOf = async () =>
    (await call("GET", "/api/me", undefined, ana)) as {
      books: Book[];
      waits: { book_id: string; thread: string; ref: string }[];
    };
  const title = "Intenções Produto",
    topic = "Revisar os ícones";
  let room = (await meOf()).books.find((book) => book.title === title)?.id;
  let thread = "";
  if (!room) {
    await call("POST", "/api/me", { name: "Ana Souza" }, ana);
    await call("POST", "/api/me", { name: "Bruno Lima" }, bruno);
    room = (
      (await call("POST", "/api/books", { title }, ana)) as { id: string }
    ).id;
    await call("POST", `/api/books/${room}/members`, { email: bruno }, ana);
    await call("POST", `/api/books/${room}/invite`, { yes: true }, bruno);
    thread = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
    const seeding = await browser.newContext();
    await seeding.addCookies([{ name: "dev_as", value: ana, url: base }]);
    const seed = await seeding.newPage();
    await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    await commands(seed, room, [
      { t: "epic", title: topic, id: thread },
      {
        t: "msg",
        thread,
        text: "Os ícones novos estão na pasta do Figma.",
        client_id: crypto.randomUUID(),
      },
    ]);
    await seeding.close();
    await call(
      "POST",
      `/api/books/${room}/post`,
      { text: "Vi os ícones, faltam dois tamanhos.", thread },
      bruno,
    );
  }
  if (!thread) {
    const { threads } = (await call(
      "GET",
      "/api/inbox/threads?limit=50",
      undefined,
      ana,
    )) as { threads: { book_id: string; thread: string; title: string }[] };
    thread =
      threads.find((row) => row.book_id === room && row.title === topic)
        ?.thread ?? "";
    if (!thread) throw new Error("one-intents: the seeded thread is gone");
  }
  const key = `${room}/${thread}`;
  /** Ana's agent is stuck in the thread: its b wait (src/agentWaits.ts writes these; here, straight into D1). */
  const stuck = async () => {
    await d1(
      `INSERT OR REPLACE INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('${room}', 'b1', '${ana}', '${thread}', '${topic}', '${ana}', 'Preciso que você aprove o comando no terminal.', ${Date.now()})`,
    );
    await call("POST", "/api/me", { name: "Ana Souza" }, ana); // /api/me reads D1 again
    for (let i = 0; i < 40; i++) {
      if ((await meOf()).waits.some((wait) => wait.ref === "b1")) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error("one-intents: the b wait did not reach /api/me");
  };
  const problems: string[] = [];
  const check = (ok: unknown, problem: string) => {
    if (!ok) problems.push(problem);
  };
  for (const scheme of ["light", "dark"] as const)
    for (const width of [1440, 390] as const) {
      const phone = width === 390;
      const tag = `${scheme}-${width}`;
      await stuck();
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies([{ name: "dev_as", value: ana, url: base }]);
      const page = await context.newPage();
      const press = (locator: Locator) =>
        phone ? locator.tap() : locator.click();
      /** Whether each list of threads on the page shows the thread as waiting on you ("Esperam por você"). */
      const lists = async () => {
        const out: Record<string, boolean> = {};
        const rows = page.locator(`[data-thread-inbox-row="${key}"]`);
        const n = await rows.count();
        for (let i = 0; i < n; i++) {
          const row = rows.nth(i);
          const name =
            (await row.evaluate((node) =>
              node.closest("[data-inbox-nav]")
                ? "Conversas"
                : node.closest("[data-home-workspace], [data-home-inbox]")
                  ? "Inbox"
                  : "list",
            )) + (n > 1 ? ` ${i + 1}` : "");
          out[name] = !!(await row.getAttribute("data-inbox-waiting"));
        }
        // A phone shows no list beside the thread: the dismissal below is its check.
        return out;
      };
      const say = (shown: Record<string, boolean>) =>
        Object.entries(shown)
          .map(([name, on]) => `${name} ${on ? "waiting" : "clear"}`)
          .join(", ");
      try {
        await page.goto(`${base}/b/${room}?t=${thread}&inbox=1`, {
          waitUntil: "networkidle",
        });
        const pill = page.locator("[data-ask-pill]");
        await pill.waitFor();
        await page.waitForTimeout(800);
        const before = await lists();
        console.log(`one-intents ${tag} before: ${say(before)}`);
        for (const [name, on] of Object.entries(before))
          check(on, `${tag}: before ✓ Feito, ${name} does not show the wait`);
        await page.screenshot({
          path: join(out, `one-intents-before-${tag}.png`),
        });
        shots.push(`one-intents-before-${tag}.png`);
        await press(pill);
        const done = page.getByRole("button", { name: /Feito/ }).last();
        await done.waitFor();
        await press(done);
        const undo = page.locator("[data-done-undo]");
        await undo.waitFor();
        await page.waitForTimeout(400);
        const held = await lists();
        console.log(`one-intents ${tag} during Desfazer: ${say(held)}`);
        check(
          !(await pill.count()),
          `${tag}: during ✓ Feito's Desfazer, the composer still asks`,
        );
        for (const [name, on] of Object.entries(held))
          check(
            !on,
            `${tag}: during ✓ Feito's Desfazer, ${name} still shows the wait (the composer does not)`,
          );
        await page.screenshot({
          path: join(out, `one-intents-held-${tag}.png`),
        });
        shots.push(`one-intents-held-${tag}.png`);
        await press(undo.getByRole("button", { name: "Desfazer" }));
        await pill.waitFor();
        await page.waitForTimeout(400);
        const back = await lists();
        console.log(`one-intents ${tag} after Desfazer: ${say(back)}`);
        for (const [name, on] of Object.entries(back))
          check(on, `${tag}: after Desfazer, ${name} does not show the wait`);
        // ✓ Feito again, left to its end: sent, and gone after /api/me too.
        await press(pill);
        await done.waitFor();
        await press(done);
        await undo.waitFor();
        await page.waitForTimeout(5000 + 2500);
        const sent = await lists();
        console.log(`one-intents ${tag} sent: ${say(sent)}`);
        for (const [name, on] of Object.entries(sent))
          check(!on, `${tag}: after ✓ Feito was sent, ${name} shows the wait`);
        check(
          !(await meOf()).waits.some((wait) => wait.ref === "b1"),
          `${tag}: /api/me still has the wait after ✓ Feito was sent`,
        );
        await page.screenshot({
          path: join(out, `one-intents-sent-${tag}.png`),
        });
        shots.push(`one-intents-sent-${tag}.png`);
      } catch (error) {
        problems.push(`${tag}: ${(error as Error).message.split("\n")[0]}`);
        await page
          .screenshot({ path: join(out, `one-intents-error-${tag}.png`) })
          .catch(() => {});
      } finally {
        await context.close();
      }
    }
  // A thread dismissed from its card under its message (ThreadCards' menu, "Dispensar notificações"): it leaves the
  // room's list at once, as a dismissal from the list does. The room's answer is held 3 s (the socket), so a list that
  // waits for the server still shows it.
  const brunoContext = await browser.newContext();
  await brunoContext.addCookies([{ name: "dev_as", value: bruno, url: base }]);
  const brunoPage = await brunoContext.newPage();
  await brunoPage.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
  for (const scheme of ["light", "dark"] as const)
    for (const width of [1440, 390] as const) {
      const phone = width === 390;
      const tag = `${scheme}-${width}`;
      // A new thread each time: Bruno opens it from his line in main, Ana writes there, Bruno answers her.
      const asked = (await call(
        "POST",
        `/api/books/${room}/post`,
        { text: `Preços do plano ${tag}: alguém revisa?` },
        bruno,
      )) as { id: number };
      const id = crypto.randomUUID().replaceAll("-", "").slice(0, 8);
      await commands(brunoPage, room, [
        { t: "epic", title: `Preços ${tag}`, from: asked.id, id },
      ]);
      await call(
        "POST",
        `/api/books/${room}/post`,
        { text: "Eu reviso hoje.", thread: id },
        ana,
      );
      await call(
        "POST",
        `/api/books/${room}/post`,
        { text: "Valeu, a tabela está no doc.", thread: id },
        bruno,
      );
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies([{ name: "dev_as", value: ana, url: base }]);
      const page = await context.newPage();
      let holdUntil = 0;
      const flushes: (() => void)[] = [];
      // The command goes over /api/rpc: its answer waits 3 s, and so does what the sockets bring meanwhile.
      await page.route("**/api/rpc", async (route) => {
        if (!(route.request().postData() ?? "").includes("thread.dismiss"))
          return route.continue();
        holdUntil = Date.now() + 3000;
        const response = await route.fetch();
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(0, holdUntil - Date.now())),
        );
        await route.fulfill({ response });
        for (const flush of flushes) flush();
      });
      await page.routeWebSocket(/.*/, (socket) => {
        const server = socket.connectToServer();
        const queue: (string | Buffer)[] = [];
        const flush = () => {
          while (queue.length) socket.send(queue.shift()!);
        };
        socket.onMessage((message) => server.send(message));
        flushes.push(flush);
        server.onMessage((message) => {
          if (Date.now() < holdUntil || queue.length) queue.push(message);
          else socket.send(message);
        });
      });
      const listed = async () => {
        if (phone) {
          const panel = page.locator("[data-room-threads-panel]");
          const chip = panel.locator('[data-list-pill="you"]');
          for (let i = 0; i < 10 && !(await chip.isVisible()); i++) {
            await page
              .locator("[data-phone-thread-bar]")
              .locator('[data-phone-thread-item="threads"]')
              .tap();
            await page.waitForTimeout(500);
          }
          await chip.tap();
        }
        await page.waitForTimeout(600);
        return page
          .locator(
            phone
              ? `[data-room-threads-panel] [data-inbox-row="${id}"]`
              : `[data-room-sidebar-panel] [data-inbox-row="${id}"]`,
          )
          .count();
      };
      try {
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        const card = page.locator(`[data-thread-card="${id}"]`);
        await card.waitFor();
        if (!phone)
          await page
            .locator('[data-room-sidebar-panel] [data-list-pill="you"]')
            .click();
        const before = await listed();
        if (phone) await page.keyboard.press("Escape");
        check(
          before,
          `${tag}: before the dismissal, the room's list lacks the thread`,
        );
        await card.scrollIntoViewIfNeeded();
        await card.dispatchEvent("contextmenu");
        await page.locator("[data-thread-menu-dismiss]").click();
        const held = await listed();
        console.log(
          `one-intents ${tag} card dismissal, answer held: room list ${held ? "shows it" : "clear"}`,
        );
        check(
          !held,
          `${tag}: dismissed from its card, the thread is still in the room's list (it waits for the server)`,
        );
        await page.screenshot({
          path: join(out, `one-intents-dismiss-${tag}.png`),
        });
        shots.push(`one-intents-dismiss-${tag}.png`);
        await page.waitForTimeout(3500);
        check(
          !(await listed()),
          `${tag}: after the room's answer, the dismissed thread is in the room's list`,
        );
      } catch (error) {
        problems.push(
          `${tag} dismiss: ${(error as Error).message.split("\n")[0]}`,
        );
        await page
          .screenshot({
            path: join(out, `one-intents-error-dismiss-${tag}.png`),
          })
          .catch(() => {});
      } finally {
        await context.close();
      }
    }
  await brunoContext.close();
  if (problems.length) throw new Error(`one-intents:\n${problems.join("\n")}`);
}

/**
 * A thread is bold whenever it has anything new since you read it, everywhere (--thread-bold, Gimenes' decision B of
 * divergence 3, #1505). Per scheme, a new test person (Ana, level "mentions") stars a room "Leitura Produto" and opens
 * two threads there; Bruno replies in "Plano do trimestre". The reply is new for Ana but not for her: no red number.
 * Before she reads it, the thread must be bold in Conversas, the starred room's hover list and the room's threads list
 * (1440 px), and in the phone's Threads tab and the room's threads panel (390 px). Ana opens it from Conversas: on that
 * page, Conversas and the hover list must be plain at once; then the room's list and, on a phone, both lists. It fails
 * on any other weight, and on a red number. Every variant runs to its end, so a failing run saves each screen.
 */
async function threadBoldScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const call = async (
    method: string,
    path: string,
    body: unknown,
    email: string,
  ) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  };
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  type Listed = {
    book_id: string;
    thread: string;
    last: { id: number; author: string } | null;
    read_id?: number;
  };
  const listed = async (email: string) =>
    (
      (await call("GET", "/api/inbox/threads?limit=50", undefined, email)) as {
        threads: Listed[];
      }
    ).threads;
  type Row = { title: string; bold: boolean; red: number };
  /** One row of a list (InboxRow): its title, its weight and its red number. */
  const rowOf = async (row: Locator): Promise<Row | null> =>
    (await row.count())
      ? row.first().evaluate((node) => {
          const title = node.querySelector("[data-inbox-title-line] > span");
          const badge = node.querySelector("[data-state-badge]");
          return {
            title: title?.textContent?.trim() ?? "",
            bold: /\bfont-semibold\b/.test(title?.className ?? ""),
            red: badge ? Number(badge.textContent?.trim() || 0) : 0,
          };
        })
      : null;
  const problems: string[] = [];
  const expectRow = (
    tag: string,
    where: string,
    row: Row | null,
    bold: boolean,
  ) => {
    const said = row
      ? `"${row.title}"${row.bold ? " bold" : " plain"}${row.red ? ` (${row.red})` : ""}`
      : "missing";
    console.log(`thread-bold ${tag} ${where}: ${said}`);
    if (!row) problems.push(`${tag}: the thread is not in ${where}`);
    else if (row.bold !== bold)
      problems.push(
        `${tag}: ${where} draws the thread ${row.bold ? "bold" : "plain"}, not ${bold ? "bold" : "plain"}`,
      );
    else if (row.red)
      problems.push(`${tag}: ${where} has a red number (${row.red})`);
  };
  const shot = async (page: Page, file: string) => {
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  for (const scheme of ["light", "dark"] as const) {
    const id = () => crypto.randomUUID().slice(0, 8);
    const ana = `ana.bold.${id()}@example.test`,
      bruno = `bruno.bold.${id()}@example.test`;
    await call("POST", "/api/me", { name: "Ana Souza" }, ana);
    await call("POST", "/api/me", { name: "Bruno Lima" }, bruno);
    await call(
      "POST",
      "/api/me/notification-level",
      { level: "mentions" },
      ana,
    );
    const { id: room } = (await call(
      "POST",
      "/api/books",
      { title: "Leitura Produto" },
      ana,
    )) as { id: string };
    await call("POST", `/api/books/${room}/members`, { email: bruno }, ana);
    await call("POST", `/api/books/${room}/invite`, { yes: true }, bruno);
    await call("POST", `/api/books/${room}/favorite`, { favorite: true }, ana);
    const plan = id(),
      notes = id();
    const seeding = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await seeding.addCookies([
      { name: "dev_as", value: encodeURIComponent(ana), url: base },
    ]);
    const seed = await seeding.newPage();
    await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
    for (const [thread, title] of [
      [notes, "Notas soltas"],
      [plan, "Plano do trimestre"],
    ] as const) {
      await commands(seed, room, [
        { t: "epic", title, id: thread },
        {
          t: "msg",
          thread,
          text: `Abri: ${title}.`,
          client_id: crypto.randomUUID(),
        },
      ]);
      await pause(800);
    }
    await seed.goto(`${base}/`, { waitUntil: "networkidle" });
    await seeding.close();
    await call(
      "POST",
      `/api/books/${room}/post`,
      { text: "Fechei os números do trimestre.", thread: plan },
      bruno,
    );
    // The Inbox's page has Bruno's reply (the room writes D1 a moment later).
    const key = `${room}/${plan}`;
    for (let i = 0; i < 40; i++) {
      const found = (await listed(ana)).find(
        (t) => `${t.book_id}/${t.thread}` === key,
      );
      if (found?.last?.author === bruno) break;
      await pause(500);
    }
    const contexts = async (width: 1440 | 390) => {
      const phone = width === 390;
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies([
        { name: "dev_as", value: encodeURIComponent(ana), url: base },
      ]);
      return { context, page: await context.newPage() };
    };
    const conversas = (page: Page) =>
      page.locator(`[data-inbox-nav] [data-thread-inbox-row="${key}"]`);
    const pinned = async (page: Page) => {
      await page.locator(`[data-pinned-room="${room}"] a`).hover();
      const row = page.locator(
        `[data-pinned-room-threads="${room}"] [data-thread-inbox-row="${key}"]`,
      );
      await row
        .first()
        .waitFor({ timeout: 10_000 })
        .catch(() => {});
      await page.waitForTimeout(500);
      return row;
    };
    const roomList = (page: Page) => page.locator(`[data-inbox-row="${plan}"]`);
    /** The phone's two lists: the Threads tab, then the room's threads panel from the other thread. */
    const phoneLists = async (tag: string, bold: boolean, when: string) => {
      const { context, page } = await contexts(390);
      try {
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        const bar = page.locator("[data-phone-tabs]");
        await bar.waitFor();
        await bar.locator('[data-phone-tab="threads"]').tap();
        const row = page.locator(`[data-thread-inbox-row="${key}"]`);
        await row
          .first()
          .waitFor({ timeout: 10_000 })
          .catch(() => {});
        await page.waitForTimeout(800);
        expectRow(tag, "phone Threads", await rowOf(row), bold);
        await shot(page, `thread-bold-phone-threads-${when}-${scheme}-390.png`);
        await page.goto(`${base}/b/${room}?t=${notes}`, {
          waitUntil: "networkidle",
        });
        const threadBar = page.locator("[data-phone-thread-bar]");
        await threadBar.waitFor();
        await threadBar.locator('[data-phone-thread-item="threads"]').tap();
        const panel = page.locator("[data-room-threads-panel]");
        await panel.locator("[data-inbox-row]").first().waitFor();
        await page.waitForTimeout(800);
        expectRow(
          tag,
          "phone room panel",
          await rowOf(panel.locator(`[data-inbox-row="${plan}"]`)),
          bold,
        );
        await shot(page, `thread-bold-phone-room-${when}-${scheme}-390.png`);
      } finally {
        await context.close();
      }
    };
    // Before: new since Ana read it, so bold in every list.
    {
      const tag = `${scheme} unread`;
      const { context, page } = await contexts(1440);
      try {
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        await roomList(page)
          .first()
          .waitFor({ timeout: 10_000 })
          .catch(() => {});
        await page.waitForTimeout(800);
        expectRow(tag, "room list", await rowOf(roomList(page)), true);
        await shot(page, `thread-bold-room-unread-${scheme}-1440.png`);
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await conversas(page)
          .first()
          .waitFor({ timeout: 10_000 })
          .catch(() => {});
        await page.waitForTimeout(800);
        expectRow(tag, "Conversas", await rowOf(conversas(page)), true);
        await shot(page, `thread-bold-conversas-unread-${scheme}-1440.png`);
        expectRow(tag, "pinned", await rowOf(await pinned(page)), true);
        await shot(page, `thread-bold-pinned-unread-${scheme}-1440.png`);
        await page.mouse.move(900, 450);
      } finally {
        await context.close();
      }
      await phoneLists(tag, true, "unread");
    }
    // Ana reads it from Conversas (the thread opens beside the list): plain in every list.
    {
      const tag = `${scheme} read`;
      const { context, page } = await contexts(1440);
      try {
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await conversas(page).first().waitFor({ timeout: 10_000 });
        await page.waitForTimeout(500);
        await conversas(page).first().click();
        await page.waitForTimeout(2500);
        expectRow(tag, "Conversas", await rowOf(conversas(page)), false);
        await shot(page, `thread-bold-conversas-read-${scheme}-1440.png`);
        expectRow(tag, "pinned", await rowOf(await pinned(page)), false);
        await shot(page, `thread-bold-pinned-read-${scheme}-1440.png`);
        await page.mouse.move(900, 450);
        // The server has the read point before a new page reads the lists (the room writes D1 a moment later).
        for (let i = 0; i < 20; i++) {
          const found = (await listed(ana)).find(
            (t) => `${t.book_id}/${t.thread}` === key,
          );
          if ((found?.read_id ?? -1) >= (found?.last?.id ?? 0)) break;
          await pause(500);
        }
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        await roomList(page)
          .first()
          .waitFor({ timeout: 10_000 })
          .catch(() => {});
        await page.waitForTimeout(800);
        expectRow(tag, "room list", await rowOf(roomList(page)), false);
        await shot(page, `thread-bold-room-read-${scheme}-1440.png`);
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await conversas(page)
          .first()
          .waitFor({ timeout: 10_000 })
          .catch(() => {});
        await page.waitForTimeout(800);
        expectRow(
          tag,
          "Conversas after a reload",
          await rowOf(conversas(page)),
          false,
        );
        expectRow(
          tag,
          "pinned after a reload",
          await rowOf(await pinned(page)),
          false,
        );
      } finally {
        await context.close();
      }
      await phoneLists(tag, false, "read");
    }
  }
  if (problems.length) throw new Error(`thread-bold:\n${problems.join("\n")}`);
  console.log(
    "thread-bold: bold in every list while new, plain in every list once read",
  );
}

/**
 * A thread card's "N novas" (--thread-card-news, approved in room b1e9be13fb69, thread 06ad8560). Per scheme, a new
 * test person (Ana) makes a room "Cartões" with Bruno. Four messages in its main became threads: "Lançamento" (Ana
 * wrote there), "Notas da reunião" (only Bruno), "Revisão do design" (Bruno @mentions Ana there) and "Checklist
 * antigo" (Ana wrote there). Bruno then writes 3, 2, 2 and 2 more lines in them, and marks the last one done. At 1440 px Ana
 * opens the room: the run fails unless only "Lançamento" says "3 novas" and "Revisão do design" "2 novas". A click
 * on "Lançamento" opens it at "3 mensagens não lidas"; back in the main, its card has no pill. At 390 px, the main.
 */
async function threadCardNewsScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const call = async (
    method: string,
    path: string,
    body: unknown,
    email: string,
  ) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  };
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  const persist = process.env.SCREENS_PERSIST;
  const d1 = (sql: string) =>
    persist
      ? $`bunx wrangler d1 execute chat --local --json --persist-to ${persist} --command ${sql}`.quiet()
      : $`bunx wrangler d1 execute chat --local --json --command ${sql}`.quiet();
  const problems: string[] = [];
  const shot = async (page: Page, file: string) => {
    await page.screenshot({ path: join(out, file) });
    shots.push(file);
  };
  /** Every card on screen: its thread and its pill's number (0: no pill). */
  const pills = (page: Page) =>
    page.locator("[data-thread-card]").evaluateAll((nodes) =>
      nodes.map((node) => ({
        id: node.getAttribute("data-thread-card") ?? "",
        news: Number(
          node
            .querySelector("[data-thread-card-news]")
            ?.getAttribute("data-thread-card-news") ?? 0,
        ),
        text:
          node.querySelector("[data-thread-card-news]")?.textContent?.trim() ??
          "",
      })),
    );
  for (const scheme of ["light", "dark"] as const) {
    // A room open reads it (Book: the room's read point moves to its newest line), so each width gets its own room.
    for (const width of [1440, 390] as const) {
      const id = () => crypto.randomUUID().slice(0, 8);
      const ana = `ana.cards.${id()}@example.test`,
        bruno = `bruno.cards.${id()}@example.test`;
      await call("POST", "/api/me", { name: "Ana Souza" }, ana);
      await call("POST", "/api/me", { name: "Bruno Lima" }, bruno);
      const { id: room } = (await call(
        "POST",
        "/api/books",
        { title: "Cartões" },
        ana,
      )) as { id: string };
      await call("POST", `/api/books/${room}/members`, { email: bruno }, ana);
      await call("POST", `/api/books/${room}/invite`, { yes: true }, bruno);
      const users = JSON.parse(
        (await d1(`SELECT uid FROM users WHERE email = '${ana}'`)).stdout
          .toString()
          .replace(/^[^[]*/, ""),
      ) as { results: { uid: string | null }[] }[];
      const uid = users[0]?.results[0]?.uid;
      if (!uid) throw new Error("thread-card-news: Ana has no uid");
      const post = async (email: string, text: string, thread = "main") =>
        (
          (await call(
            "POST",
            `/api/books/${room}/post`,
            { text, thread },
            email,
          )) as { id: number }
        ).id;
      const launch = id(),
        notes = id(),
        review = id(),
        done = id();
      const seeding = async (email: string) => {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 },
        });
        await context.addCookies([
          { name: "dev_as", value: encodeURIComponent(email), url: base },
        ]);
        const page = await context.newPage();
        await page.goto(`${base}/b/${room}`, {
          waitUntil: "load",
          timeout: 90_000,
        });
        return { context, page };
      };
      const thread = async (
        email: string,
        title: string,
        threadId: string,
        first: string,
        line: string,
      ) => {
        const from = await post(email, first);
        const { context, page } = await seeding(email);
        await commands(page, room, [
          { t: "epic", title, id: threadId, from },
          {
            t: "msg",
            thread: threadId,
            text: line,
            client_id: crypto.randomUUID(),
          },
        ]);
        await pause(600);
        await page.goto(`${base}/`, { waitUntil: "load", timeout: 90_000 });
        await context.close();
      };
      await thread(
        ana,
        "Lançamento",
        launch,
        "Vamos fechar o lançamento desta semana?",
        "Abri a thread pra gente combinar.",
      );
      await thread(
        bruno,
        "Notas da reunião",
        notes,
        "Notas da reunião de ontem.",
        "Primeiro rascunho das notas.",
      );
      await thread(
        bruno,
        "Revisão do design",
        review,
        "Revisão do design da home.",
        "Comecei a revisão.",
      );
      await thread(
        ana,
        "Checklist antigo",
        done,
        "Checklist da versão anterior.",
        "Tudo certo por aqui.",
      );
      for (const text of [
        "Fechei a data: quinta.",
        "O texto do post está no doc.",
        "Falta só a imagem.",
      ])
        await post(bruno, text, launch);
      for (const text of ["Segunda parte das notas.", "Notas revisadas."])
        await post(bruno, text, notes);
      await post(
        bruno,
        `[@Ana Souza](https://chat.decocms.com/u/${uid}) pode olhar o topo da home?`,
        review,
      );
      await post(bruno, "Mudei o espaçamento também.", review);
      for (const text of ["Achei mais um item.", "Fechado de novo."])
        await post(bruno, text, done);
      // Done after its news (Bruno marks it: an open by Ana would read the room).
      {
        const { context, page } = await seeding(bruno);
        await commands(page, room, [{ t: "epic.done", id: done, done: true }]);
        await pause(600);
        await page.goto(`${base}/`, { waitUntil: "load", timeout: 90_000 });
        await context.close();
      }
      await pause(1500);
      const expected: Record<string, number> = {
        [launch]: 3,
        [notes]: 0,
        [review]: 2,
        [done]: 0,
      };
      const check = (
        tag: string,
        seen: { id: string; news: number; text: string }[],
        want: Record<string, number>,
      ) => {
        console.log(
          `thread-card-news ${tag}: ${seen.map((card) => `${card.id}=${card.news}${card.text ? ` "${card.text}"` : ""}`).join(", ")}`,
        );
        for (const [card, n] of Object.entries(want)) {
          const got = seen.find((one) => one.id === card);
          if (!got) problems.push(`${tag}: no card for ${card}`);
          else if (got.news !== n)
            problems.push(`${tag}: card ${card} says ${got.news}, not ${n}`);
          else if (n && got.text !== `${n} novas`)
            problems.push(`${tag}: card ${card} reads "${got.text}"`);
        }
      };
      const phone = width === 390;
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies([
        { name: "dev_as", value: encodeURIComponent(ana), url: base },
      ]);
      const page = await context.newPage();
      try {
        await page.goto(`${base}/b/${room}`, {
          waitUntil: "load",
          timeout: 90_000,
        });
        await page
          .locator(`[data-thread-card="${launch}"]`)
          .first()
          .waitFor({ timeout: 60_000 });
        await page.waitForTimeout(1200);
        check(`${scheme} ${width} unread`, await pills(page), expected);
        await page
          .locator(`[data-thread-card="${launch}"]`)
          .first()
          .scrollIntoViewIfNeeded();
        await shot(page, `thread-card-news-${scheme}-${width}.png`);
        if (phone) continue;
        await page
          .locator(`[data-thread-card="${launch}"] [data-thread-card-news]`)
          .first()
          .screenshot({
            path: join(out, `thread-card-news-pill-${scheme}.png`),
          });
        shots.push(`thread-card-news-pill-${scheme}.png`);
        await page.locator(`[data-thread-card="${launch}"]`).first().click();
        const divider = page.locator("[data-unread-divider]");
        await divider.first().waitFor({ timeout: 60_000 });
        await page.waitForTimeout(800);
        const count = Number(
          await divider.first().getAttribute("data-unread-count"),
        );
        console.log(`thread-card-news ${scheme}: divider ${count}`);
        if (count !== 3)
          problems.push(`${scheme}: the thread opened at ${count}, not 3`);
        await shot(page, `thread-card-news-opened-${scheme}-1440.png`);
        await page.goBack({ waitUntil: "load", timeout: 90_000 });
        await page
          .locator(`[data-thread-card="${launch}"]`)
          .first()
          .waitFor({ timeout: 60_000 });
        await page.waitForTimeout(1500);
        check(`${scheme} 1440 read`, await pills(page), {
          ...expected,
          [launch]: 0,
        });
        await page
          .locator(`[data-thread-card="${launch}"]`)
          .first()
          .scrollIntoViewIfNeeded();
        await shot(page, `thread-card-news-read-${scheme}-1440.png`);
      } finally {
        await context.close();
      }
    }
  }
  if (problems.length)
    throw new Error(`thread-card-news:\n${problems.join("\n")}`);
  console.log(
    "thread-card-news: the pill shows only on followed threads, equals the unread line and goes once read",
  );
}

/**
 * One read point (--one-read-point, docs/architecture.md "The state module", shared/state/select.ts `readPoint`).
 * Bruno writes 3 lines in a room's main; Ana opens it: the unread line says 3. She goes to another room and back
 * before /api/me has her read (its `read_id` for the room is kept at what it was before she opened it): she read those
 * lines, so the line is gone, as her rail and her lists already draw it. On main the unread line read `read_id` alone,
 * and came back over lines she had read.
 * 390 and 1440, light and dark.
 */
async function oneReadPointScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const ana = "ana.readpoint@example.test",
    bruno = "bruno.readpoint@example.test";
  const call = async (
    method: string,
    path: string,
    body: unknown,
    email: string,
  ) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as Record<string, unknown>;
  };
  const roomOf = async (title: string, members: string[]) => {
    const me = (await call("GET", "/api/me", undefined, ana)) as {
      books: { id: string; title: string | null }[];
    };
    const known = me.books.find((book) => book.title === title)?.id;
    if (known) return known;
    const id = (
      (await call("POST", "/api/books", { title }, ana)) as { id: string }
    ).id;
    for (const email of members) {
      await call("POST", `/api/books/${id}/members`, { email }, ana);
      await call("POST", `/api/books/${id}/invite`, { yes: true }, email);
    }
    return id;
  };
  await call("POST", "/api/me", { name: "Ana Souza" }, ana);
  await call("POST", "/api/me", { name: "Bruno Lima" }, bruno);
  const room = await roomOf("Ponto de leitura", [bruno]),
    other = await roomOf("Outra sala", []);
  const problems: string[] = [];
  const check = (ok: unknown, problem: string) => {
    if (!ok) problems.push(problem);
  };
  for (const scheme of ["light", "dark"] as const)
    for (const width of [1440, 390] as const) {
      const phone = width === 390;
      const tag = `${scheme}-${width}`;
      const before =
        (
          (await call("GET", "/api/me", undefined, ana)) as {
            books: { id: string; read_id: number }[];
          }
        ).books.find((book) => book.id === room)?.read_id ?? 0;
      for (const text of [
        `Subi a versão ${tag} do contrato.`,
        `Mudei a cláusula de prazo (${tag}).`,
        `Falta só a assinatura do Pedro (${tag}).`,
      ])
        await call("POST", `/api/books/${room}/post`, { text }, bruno);
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies([{ name: "dev_as", value: ana, url: base }]);
      const page = await context.newPage();
      // /api/me without her read: the room's `read_id` stays where it was before she opened it.
      await page.route("**/api/me", async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        const response = await route.fetch();
        const body = (await response.json()) as {
          books?: { id: string; read_id: number }[];
        };
        for (const book of body.books ?? [])
          if (book.id === room) book.read_id = before;
        await route.fulfill({ response, json: body });
      });
      const line = page.locator("[data-unread-divider]");
      const go = async (path: string) => {
        await page.evaluate((to) => {
          history.pushState(null, "", to);
          dispatchEvent(new PopStateEvent("popstate"));
        }, path);
        await page.waitForTimeout(1500);
      };
      try {
        await page.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
        await line.waitFor({ timeout: 10_000 }).catch(() => {});
        const first = await line
          .getAttribute("data-unread-count")
          .catch(() => null);
        console.log(
          `one-read-point ${tag} opened: unread line ${first ?? "none"}`,
        );
        check(
          first === "3",
          `${tag}: the unread line on open says ${first ?? "nothing"}, not 3`,
        );
        await page.screenshot({
          path: join(out, `one-read-point-open-${tag}.png`),
        });
        shots.push(`one-read-point-open-${tag}.png`);
        await page.waitForTimeout(1000);
        await go(`/b/${other}`);
        await go(`/b/${room}`);
        const back = (await line.count())
          ? await line.getAttribute("data-unread-count")
          : null;
        console.log(
          `one-read-point ${tag} back: unread line ${back ?? "none"}`,
        );
        check(
          back === null,
          `${tag}: back in the room with /api/me late, the unread line came back over lines already read (${back})`,
        );
        await page.screenshot({
          path: join(out, `one-read-point-back-${tag}.png`),
        });
        shots.push(`one-read-point-back-${tag}.png`);
      } catch (error) {
        problems.push(`${tag}: ${(error as Error).message.split("\n")[0]}`);
        await page
          .screenshot({ path: join(out, `one-read-point-error-${tag}.png`) })
          .catch(() => {});
      } finally {
        await context.close();
      }
    }
  if (problems.length)
    throw new Error(`one-read-point:\n${problems.join("\n")}`);
}

/**
 * The account's copy saved on the device (--cold-cache, state/accountCache.ts). Per variant a new person, Ana, with a
 * room of four threads (as --list-settle seeds them). She loads the app once (the copy is saved), then loads it again
 * with /api/me and /api/inbox/threads 3 s late, and the list's order and its skeletons are recorded on every frame:
 * - the rows draw from the copy before /api/me answers, with no skeleton;
 * - their order is one order from the first frame, also when the network's page comes;
 * - "Sair" in Configurações clears the copy (IndexedDB `deco-room-cache`, store `account`).
 * On main the second load shows the skeleton until /api/me. 390 and 1440, light and dark.
 */
async function coldCacheScreens(
  browser: import("playwright").Browser,
  shots: string[],
) {
  const bruno = "bruno@example.test";
  const post = async (path: string, body: unknown, email?: string) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(email ? { cookie: `dev_as=${encodeURIComponent(email)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return (await response.json()) as { id?: string | number };
  };
  await post("/api/me", { name: "Bruno Lima" }, bruno);
  const titles = [
    "Contrato: revisar a cláusula de prazo",
    "Ícones novos do app",
    "Release 3.2: checklist",
    "Pesquisa com clientes",
  ];
  const problems: string[] = [];
  const LATE_MS = 3000;
  for (const scheme of ["light", "dark"] as const)
    for (const width of [1440, 390] as const) {
      const phone = width === 390;
      const tag = `${scheme}-${width}`;
      const ana = `ana.${crypto.randomUUID().slice(0, 8)}@example.test`;
      await post("/api/me", { name: "Ana Souza" }, ana);
      await $`bunx wrangler d1 execute chat --local --command ${`INSERT INTO notification_settings (email, level) VALUES ('${ana}', 'activity') ON CONFLICT(email) DO UPDATE SET level = excluded.level`}`.quiet();
      const { id: room } = (await post(
        "/api/books",
        { title: `Cache ${tag}` },
        ana,
      )) as { id: string };
      await post(`/api/books/${room}/members`, { email: bruno }, ana);
      await post(`/api/books/${room}/invite`, { yes: true }, bruno);
      const ids = titles.map(() => crypto.randomUUID().slice(0, 8));
      const as = [
        { name: "dev_as", value: encodeURIComponent(ana), url: base },
      ];
      const seeding = await browser.newContext();
      await seeding.addCookies(as);
      const seed = await seeding.newPage();
      await seed.goto(`${base}/b/${room}`, { waitUntil: "networkidle" });
      for (const index of [...titles.keys()].reverse())
        await commands(seed, room, [
          { t: "epic", title: titles[index]!, id: ids[index]! },
          {
            t: "msg",
            thread: ids[index]!,
            text: "Subi uma primeira versão, dá uma olhada.",
            client_id: crypto.randomUUID(),
          },
        ]);
      await seeding.close();
      for (const index of [2, 1])
        await post(
          `/api/books/${room}/post`,
          { text: "Vi agora, comento até amanhã.", thread: ids[index] },
          bruno,
        );
      await post("/api/me", { name: "Ana Souza" }, ana);
      const context = await browser.newContext({
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone,
        locale: "pt-BR",
        colorScheme: scheme,
      });
      await context.addCookies(as);
      // The list's order and the loading skeletons on every frame (as --list-settle records them), and when /api/me
      // answered.
      await context.addInitScript(() => {
        const frames: { at: number; order: string[]; skeleton: string[] }[] =
          [];
        const start = performance.now();
        const step = () => {
          const rows = [
            ...document.querySelectorAll<HTMLElement>(
              "[data-home-inbox-list] [data-thread-inbox-wrap], [data-inbox-nav] [data-thread-inbox-wrap]",
            ),
          ];
          const skeleton = [
            "data-home-skeleton",
            "data-thread-inbox-loading",
          ].filter((name) =>
            [...document.querySelectorAll(`[${name}]`)].some(
              (node) => node.getClientRects().length > 0,
            ),
          );
          if (rows.length || skeleton.length)
            frames.push({
              at: Math.round(performance.now() - start),
              order: rows.map((row) => row.dataset.threadInboxWrap!),
              skeleton,
            });
          if (performance.now() - start < 9000) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        Object.assign(window, { __frames: frames, __start: start });
      });
      let late = false;
      const meAnswered: number[] = [];
      const delay = async (route: import("playwright").Route) => {
        if (late) await new Promise((done) => setTimeout(done, LATE_MS));
        await route.continue().catch(() => {});
      };
      await context.route(/\/api\/me(\?|$)/, delay);
      await context.route(/\/api\/inbox\/threads(\?|$)/, delay);
      const page = await context.newPage();
      page.on("dialog", (dialog) => void dialog.accept().catch(() => {}));
      page.on("response", (response) => {
        if (/\/api\/me(\?|$)/.test(new URL(response.url()).pathname + "?"))
          meAnswered.push(Date.now());
      });
      const rowSelector =
        "[data-home-inbox-list] [data-thread-inbox-wrap], [data-inbox-nav] [data-thread-inbox-wrap]";
      try {
        // The first load: the copy is saved (one quiet second after /api/me and the Inbox's page).
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.locator(rowSelector).first().waitFor();
        await page.waitForTimeout(2500);
        // The second load, with the network late.
        late = true;
        meAnswered.length = 0;
        const started = Date.now();
        await page.goto(`${base}/`, { waitUntil: "commit" });
        await page.waitForTimeout(1500);
        await page.screenshot({
          path: join(out, `cold-cache-early-${tag}.png`),
        });
        shots.push(`cold-cache-early-${tag}.png`);
        await page.waitForTimeout(LATE_MS + 3000);
        await page.screenshot({
          path: join(out, `cold-cache-after-${tag}.png`),
        });
        shots.push(`cold-cache-after-${tag}.png`);
        type Frame = { at: number; order: string[]; skeleton: string[] };
        const frames = (await page.evaluate(
          () => (window as unknown as { __frames: Frame[] }).__frames,
        )) as Frame[];
        const meAt = meAnswered.length ? meAnswered[0]! - started : Infinity;
        const withRows = frames.filter((frame) => frame.order.length);
        const firstRows = withRows[0]?.at ?? Infinity;
        const orders = [
          ...new Set(withRows.map((frame) => frame.order.join(","))),
        ];
        const skeletons = [
          ...new Set(frames.flatMap((frame) => frame.skeleton)),
        ];
        console.log(
          `cold-cache ${tag}: rows at ${firstRows} ms, /api/me at ~${meAt} ms, ${orders.length} order(s), skeleton: ${skeletons.join(" ") || "none"}`,
        );
        if (!(firstRows < Math.min(meAt, LATE_MS)))
          problems.push(
            `${tag}: the second load drew no row before /api/me (rows at ${firstRows} ms, /api/me at ~${meAt} ms)`,
          );
        if (orders.length > 1)
          problems.push(`${tag}: the list moved: ${orders.join(" → ")}`);
        if (skeletons.length)
          problems.push(
            `${tag}: a skeleton drew with a saved copy (${skeletons.join(", ")})`,
          );
        // Another account on this device (another cookie, no sign-out): Ana's copy never draws for Carla.
        const carla = `carla.${crypto.randomUUID().slice(0, 8)}@example.test`;
        await post("/api/me", { name: "Carla Dias" }, carla);
        await context.addCookies([
          { name: "dev_as", value: encodeURIComponent(carla), url: base },
        ]);
        await page.goto(`${base}/`, { waitUntil: "commit" });
        await page.waitForTimeout(LATE_MS + 2000);
        const leaked = (
          (await page.evaluate(
            () => (window as unknown as { __frames: Frame[] }).__frames,
          )) as Frame[]
        ).some((frame) =>
          frame.order.some((key) => key.startsWith(`${room}/`)),
        );
        console.log(
          `cold-cache ${tag}: another account sees Ana's rows: ${leaked}`,
        );
        if (leaked)
          problems.push(`${tag}: another account drew Ana's saved rows`);
        // Ana again: her copy is saved anew, then she signs out and it goes.
        await context.addCookies(as);
        late = false;
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        await page.waitForTimeout(3000);
        const saved = () =>
          page.evaluate(
            () =>
              new Promise<number>((resolve) => {
                const request = indexedDB.open("deco-room-cache");
                request.onsuccess = () => {
                  const db = request.result;
                  if (!db.objectStoreNames.contains("account")) {
                    db.close();
                    return resolve(0);
                  }
                  const count = db
                    .transaction("account")
                    .objectStore("account")
                    .count();
                  count.onsuccess = () => {
                    db.close();
                    resolve(count.result);
                  };
                  count.onerror = () => resolve(-1);
                };
                request.onerror = () => resolve(-1);
              }),
          );
        const before = await saved();
        if (before !== 1)
          problems.push(`${tag}: no saved copy before signing out (${before})`);
        // The login page after a sign-out: an empty page of the same origin (the dev cookie would sign Ana in again
        // and save her copy anew).
        await context.route(/\/login\?out=1/, (route) =>
          route.fulfill({
            status: 200,
            contentType: "text/html",
            body: "<!doctype html><title>login</title>",
          }),
        );
        await page.goto(`${base}/settings`, { waitUntil: "networkidle" });
        await page
          .getByRole("button", { name: "Sair", exact: true })
          .first()
          .click();
        await page.waitForURL(/\/login\?out=1/, { timeout: 15_000 });
        await page.waitForTimeout(500);
        const after = await saved();
        console.log(
          `cold-cache ${tag}: saved copy ${before} → ${after} after Sair`,
        );
        if (after !== 0)
          problems.push(`${tag}: the saved copy stayed after Sair (${after})`);
      } catch (error) {
        problems.push(`${tag}: ${(error as Error).message.split("\n")[0]}`);
        await page
          .screenshot({ path: join(out, `cold-cache-error-${tag}.png`) })
          .catch(() => {});
      } finally {
        await context.close();
      }
    }
  if (problems.length) throw new Error(`cold-cache:\n${problems.join("\n")}`);
}
