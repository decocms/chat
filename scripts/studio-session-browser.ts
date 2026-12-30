// The question before an address opens a linked server's app with the person's deco Studio account (web/features/apps/
// AppFrame.svelte), in real Chromium against a real loopback Worker. CI runs it with the application suite. The linked
// servers are page routes: scripts/studio-session-mcp.test.ts has the Worker's side. At 1440 and 390 px, light and dark,
// nothing goes out before "Permitir". It saves a picture of the question, of a cut one and of the Apps tab.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, expect as baseExpect } from "@playwright/test";
import {
  STUDIO_SESSION_HEADER,
  type Connection,
  type ConnectionCallResult,
  type ConnectionIdentityResult,
  type ConnectionsResult,
  type ConnectionUiResult,
} from "../shared/schemas";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-studio-session";
await mkdir(output, { recursive: true });

const ANA = "ana-session@example.test";
const post = async (path: string, body: unknown) => {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: base,
      cookie: `dev_as=${encodeURIComponent(ANA)}`,
    },
    body: JSON.stringify(body),
  });
  assert(response.ok, `${path}: ${response.status}`);
  return (await response.json()) as { id?: string };
};
const linked = (
  id: string,
  title: string,
  tool: string,
  description: string,
): Connection => ({
  id,
  title,
  host: `${title.toLowerCase()}.example.test`,
  scope: "room",
  owner: ANA,
  mine: true,
  created_at: 1,
  auth: "identity",
  signed_in: false,
  apps: [{ tool, title, description, screen: true }],
  tools: [{ name: tool, description, read_only: false, app: true }],
  context: {},
});
const board: Connection = {
    ...linked("b".repeat(12), "Quadro", "move_card", "As tarefas do time"),
    studio_session: true,
  },
  poll = linked("c".repeat(12), "Enquete", "vote", "Uma pergunta ao time");

await post("/api/me", { name: "Ana Souza" });
const { id: room } = await post("/api/books", { title: "Projeto Aurora" });
const connections = `/api/books/${room}/connections`;
const address = ({ id, apps }: Connection, args: string) =>
  `${base}/b/${room}#app:${id}/${apps[0]!.tool}?${args}`;

async function run(width: number, colorScheme: "light" | "dark") {
  const phone = width < 500;
  const context = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 },
    locale: "pt-BR",
    colorScheme,
    deviceScaleFactor: phone ? 2 : 1,
    ...(phone ? { isMobile: true, hasTouch: true } : {}),
  });
  await context.addCookies([
    { name: "dev_as", value: encodeURIComponent(ANA), url: base },
    { name: "vb_lang", value: "pt", url: base },
  ]);
  const page = await context.newPage();
  /** The requests for a linked server, and which of them may carry the person's session. */
  const sent: string[] = [];
  await page.route(
    (url) => url.pathname.startsWith(connections),
    (route) => {
      const request = route.request(),
        kind = new URL(request.url()).pathname.split("/")[6];
      if (!kind)
        return route.fulfill({
          json: { connections: [board, poll] } satisfies ConnectionsResult,
        });
      const session = STUDIO_SESSION_HEADER in request.headers();
      sent.push(session ? `${kind} with the session` : kind);
      const answers: Record<string, unknown> = {
        ui: {
          html: "<!doctype html><p>App</p>",
          tool: { name: "app" },
        } satisfies ConnectionUiResult,
        identity: {
          direct: false,
          why: "signed_in",
        } satisfies ConnectionIdentityResult,
        call: { result: { content: [] } } satisfies ConnectionCallResult,
      };
      return route.fulfill({ json: answers[kind] ?? { ok: true } });
    },
  );
  const question = page.getByRole("region", { name: "Permissão do app" }),
    card = ({ id }: Connection) =>
      page.locator(`[data-connection-card="${id}"]`);
  const picture = (name: string) =>
    page.screenshot({ path: `${output}/${name}-${colorScheme}-${width}.png` });
  const asks = async (text: string) => {
    await expect(question).toContainText(
      "usar move_card em Quadro (quadro.example.test)",
    );
    await expect(question).toContainText(text);
    await page.waitForTimeout(800);
    assert.deepEqual(sent, [], "a request went out before the answer");
  };
  const opens = async (requests: string[]) => {
    await expect.poll(() => sent.length).toBe(requests.length);
    assert.deepEqual(sent.splice(0), requests);
    await expect(question).toHaveCount(0);
  };
  const session = ["ui with the session", "call with the session"];

  // Someone sent this address: the page loads on it.
  await page.goto(address(board, "card=42&column=Feito"));
  await asks('{"card":"42","column":"Feito"}');
  await picture("question");
  await question.getByRole("button", { name: "Permitir" }).click();
  await opens(session);

  // The Apps tab says whose account it is, and a click on its list opens at once.
  await page.getByRole("button", { name: "Voltar para os apps" }).click();
  const account = "Os apps daqui usam a sua conta do deco Studio.";
  await expect(card(board)).toContainText(account);
  await expect(card(poll)).not.toContainText(account);
  await picture("apps");
  await card(board).getByRole("button", { name: "Quadro" }).click();
  await opens(session);

  // An address followed inside the app, with more text than the question shows.
  const long = "Texto+de+teste+".repeat(20);
  await page.goto(address(board, `title=${long}&note=${long}`));
  await asks("O texto foi cortado. Só o começo aparece aqui.");
  await picture("question-cut");

  // Any other server opens as before.
  await page.goto(address(poll, "id=7"));
  await opens(["ui", "identity", "call"]);
  await context.close();
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
try {
  for (const width of [1440, 390])
    for (const scheme of ["light", "dark"] as const) await run(width, scheme);
} finally {
  await browser.close();
}
