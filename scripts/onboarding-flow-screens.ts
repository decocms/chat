// Screens of the real product for the onboarding flow board (web/features/onboarding-flow, `/?preview=onboarding-flow`),
// against a local Worker (`bun run dev`, DEV_EMAIL set). A new person of a new test company goes through the login,
// the guided onboarding, the home without an agent, "Copiar prompt", the agent's consent page, and a test agent that
// comes online in the room and posts; then the smart Inbox. The desktop lane is the web build at the app's size, with
// the computer and its runner faked (no chat-desktop here). Test data only. Saves PNGs (1440x900) into
// public/onboarding-flow/ by default (TEST_OUTPUT_DIR).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, type BrowserContext, type Page } from "playwright";
import { switchOn } from "./test-mcp";

const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base),
  "Use a disposable loopback DEV_EMAIL Worker",
);
const out = process.env.TEST_OUTPUT_DIR ?? "public/onboarding-flow";
await mkdir(out, { recursive: true });
const run = Date.now().toString(36);
const domain = `empresa-${run}.test`;
const me = `ana-${run}@${domain}`;
const browser = await chromium.launch({ headless: true });
const viewport = { width: 1440, height: 900 };
const saved: string[] = [];

async function as(email: string): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport,
    locale: "pt-BR",
    colorScheme: "light",
  });
  await context.addCookies([
    { name: "vb_lang", value: "pt", url: base },
    { name: "dev_as", value: email, url: base },
  ]);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: base,
  });
  return context;
}
const post = async (email: string, path: string, body: unknown) => {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: base,
      cookie: `dev_as=${encodeURIComponent(email)}`,
    },
    body: JSON.stringify(body),
  });
  assert(response.ok, `${path}: ${response.status}`);
  return (await response.json()) as Record<string, unknown>;
};
const shot = async (page: Page, name: string) => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${name}.png` });
  saved.push(name);
};

/** An OAuth client of deco.chat for a test agent (as the CLI's `deco-chat login` makes one): its consent query. */
async function consentQuery() {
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
        client_name: "deco-chat CLI",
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
  return { query, verifier, redirect, client: reg.client_id };
}

/** A test agent of `email`, signed in through the consent page (approved by the person) and connected over MCP. */
async function connectAgent(email: string) {
  const { query, verifier, redirect, client } = await consentQuery();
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
  assert(code, `agent: consent gave no code (${approved.status})`);
  const token = (
    (await (
      await fetch(`${base}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirect,
          client_id: client,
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
    switchOn: (room: string) =>
      switchOn(room, () => tool("open_doc", { room_id: room }), {
        get: (path) => http(path),
        post: async (path, body) => void (await http(path, body)),
      }),
  });
}

/** The desktop lane: this computer runs the app (`deco-chat watch`), with Claude Code installed and no agent yet. */
async function fakeComputer(page: Page) {
  await page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
    const response = await route.fetch();
    const data = (await response.json()) as Record<string, unknown>;
    await route.fulfill({
      response,
      json: {
        ...data,
        machines: [
          {
            id: "m_mac",
            name: "MacBook da Ana",
            kind: "herdr-app",
            online: true,
            seen_at: Date.now(),
            on: true,
            kinds: { claude: "2.1.0" },
          },
        ],
      },
    });
  });
}

try {
  // Colleagues open rooms to the company, so the onboarding's step 2 has rooms.
  const colleagues = [
    ["bia", "Bia Souza", "Lançamento do site novo"],
    ["rui", "Rui Matos", "Produto · Roadmap"],
    ["lia", "Lia Prado", "Infra e custos"],
  ] as const;
  const rooms: string[] = [];
  for (const [user, name, title] of colleagues) {
    const email = `${user}-${run}@${domain}`;
    await post(email, "/api/me", { name });
    const { id } = (await post(email, "/api/books", { title })) as {
      id: string;
    };
    await post(email, `/api/books/${id}/org`, { open: true });
    rooms.push(id);
  }
  await post(me, "/api/me", { name: "Ana Lima" });

  // Shared start: the login, the onboarding's two steps, the tour's first stop.
  const context = await as(me);
  let page = await context.newPage();
  await page.goto(`${base}/login?out=1&next=/`, { waitUntil: "networkidle" });
  await shot(page, "01-login");
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const wizard = page.locator('[role="dialog"][data-onboarding]');
  await wizard.waitFor();
  await shot(page, "02-welcome");
  await wizard.getByRole("button", { name: "Continuar" }).click();
  await page
    .locator('[data-onboarding][data-onboarding-step="rooms"]')
    .waitFor();
  const row = wizard.locator(`[data-company-room="${rooms[0]}"]`);
  await row.getByRole("button", { name: "Entrar" }).click();
  await row.locator("[data-onboarding-joined]").waitFor();
  await shot(page, "03-rooms");
  await wizard.getByRole("button", { name: "Continuar" }).click();
  await page.waitForURL(`**/b/${rooms[0]}**`);
  const card = page.locator("[data-tour-card]");
  await card.waitFor({ timeout: 10_000 });
  await shot(page, "04-tour");
  for (let n = 0; n < 12 && (await card.count()); n++) {
    const last = await card.getByRole("button", { name: "Concluir" }).count();
    await card
      .getByRole("button", { name: last ? "Concluir" : "Próximo" })
      .click();
    await page.waitForTimeout(300);
  }

  // Web lane: no runner of hers is online, so the Inbox's one action is "Copiar prompt".
  const { id: inbox } = (await post(me, "/api/smart-inbox", {})) as {
    id: string;
  };
  await page.goto(`${base}/b/${inbox}`, { waitUntil: "networkidle" });
  const copy = page.locator("[data-smart-review-hint-copy]:visible");
  await copy.waitFor();
  await shot(page, "05-web-inbox");
  await copy.click();
  await page.locator("[data-smart-review-hint] [role=status]").waitFor();
  await shot(page, "06-web-copied");
  // The person pastes it into their agent; its `deco-chat login` opens this consent page in the browser.
  const { query } = await consentQuery();
  await page.goto(`${base}/authorize?${query}`, { waitUntil: "networkidle" });
  await shot(page, "07-web-consent");

  // The agent comes online in the room and says so.
  const agent = await connectAgent(me);
  await agent.switchOn(rooms[0]);
  await agent("post", {
    room_id: rooms[0],
    text: "Oi, Ana. Conectei e estou ouvindo esta sala. Quer ver o que dá pra fazer aqui? Posso ler as salas e te dizer o que espera você, ou criar um projeto novo a partir de uma frase.",
  });
  await page.goto(`${base}/b/${rooms[0]}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await shot(page, "08-agent-online");

  // Shared end: the smart Inbox, with the agent's first review.
  await agent.switchOn(inbox);
  await agent("post", {
    room_id: inbox,
    text: [
      "Bom dia, Ana. Li suas 2 salas. Uma coisa espera você:",
      "",
      "1. **Lançamento do site novo** · a Bia pediu sua opinião sobre a página de preços. _Responder com um rascunho?_",
      "",
      "Primeiros passos: agent conectado, primeira revisão feita. Próximo: me conta um projeto em uma frase.",
    ].join("\n"),
  });
  await page.goto(`${base}/b/${inbox}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await shot(page, "09-inbox");
  await context.close();

  // Desktop lane (web build at the app's size): a computer with the runner and Claude Code, no agent yet.
  const desk = await as(`leo-${run}@${domain}`);
  await post(`leo-${run}@${domain}`, "/api/me", { name: "Leo Dias" });
  const { id: room } = (await post(`leo-${run}@${domain}`, "/api/books", {
    title: "Produto · Roadmap",
  })) as { id: string };
  page = await desk.newPage();
  await page.addInitScript(() => localStorage.setItem("vb.obDone", "1"));
  await fakeComputer(page);
  const { id: deskInbox } = (await post(
    `leo-${run}@${domain}`,
    "/api/smart-inbox",
    {},
  )) as { id: string };
  await page.goto(`${base}/b/${deskInbox}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  await shot(page, "10-desk-inbox");
  const hint = page.locator("[data-smart-review-hint-open]:visible");
  await hint.waitFor();
  await hint.click();
  await page.waitForTimeout(800);
  await shot(page, "11-desk-agents");
  void room;
  await desk.close();
  console.log(`ok: ${saved.join(", ")} in ${out}`);
} finally {
  await browser.close();
}
