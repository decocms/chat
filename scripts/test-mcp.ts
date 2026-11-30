import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import * as z from "zod/mini";

/** A real OAuth/PKCE agent for loopback browser fixtures. Never use production credentials. */
export async function testAgent(page: Page, base: string) {
  assert(/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base));
  const request = page.context().request;
  const redirect = `${base}/verification-callback`;
  const registration = await request.post(`${base}/oauth/register`, {
    data: {
      client_name: "Navigation verification",
      redirect_uris: [redirect],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
  });
  assert(
    registration.ok(),
    `Local OAuth registration: ${registration.status()}`,
  );
  const client = z
    .object({ client_id: z.string() })
    .parse(await registration.json());
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(16).toString("hex");
  const params = new URLSearchParams({
    response_type: "code",
    client_id: client.client_id,
    redirect_uri: redirect,
    scope: "rooms",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  });
  await page.goto(`${base}/authorize?${params}`);
  const handle = await page
    .locator('input[name="handle"]')
    .getAttribute("value");
  assert(handle, "Local OAuth consent handle missing");
  const consent = await request.post(`${base}/authorize`, {
    form: { handle, decision: "approve" },
    headers: { origin: base },
    maxRedirects: 0,
  });
  assert.equal(consent.status(), 302, "Local OAuth consent failed");
  const location = consent.headers().location;
  assert(location, "Local OAuth authorization redirect missing");
  const callback = new URL(location);
  assert.equal(callback.origin + callback.pathname, redirect);
  assert.equal(callback.searchParams.get("state"), state);
  const code = callback.searchParams.get("code");
  assert(code, "Local OAuth code missing");
  const tokenResponse = await request.post(`${base}/oauth/token`, {
    form: {
      grant_type: "authorization_code",
      code,
      redirect_uri: redirect,
      client_id: client.client_id,
      code_verifier: verifier,
    },
  });
  assert(
    tokenResponse.ok(),
    `Local OAuth token exchange: ${tokenResponse.status()}`,
  );
  const token = z
    .object({ access_token: z.string() })
    .parse(await tokenResponse.json());
  let id = 0;
  const raw = async (name: string, args: Record<string, unknown>) => {
    const response = await request.post(`${base}/mcp`, {
      headers: { authorization: `Bearer ${token.access_token}` },
      data: {
        jsonrpc: "2.0",
        id: ++id,
        method: "tools/call",
        params: { name, arguments: args },
      },
    });
    assert(response.ok(), `Local MCP ${name}: ${response.status()}`);
    return z
      .object({
        result: z.object({
          isError: z.optional(z.boolean()),
          structuredContent: z.optional(z.unknown()),
          content: z.optional(
            z.array(z.object({ text: z.optional(z.string()) })),
          ),
        }),
      })
      .parse(await response.json());
  };
  const call = async (
    name: string,
    args: Record<string, unknown>,
    expectation: "success" | "refusal" = "success",
  ): Promise<unknown> => {
    const body = await raw(name, args);
    if (expectation === "refusal")
      assert.equal(
        body.result.isError,
        true,
        `Local MCP ${name} must explicitly refuse`,
      );
    else
      assert(
        !body.result.isError,
        `Local MCP ${name} rejected the fixture operation: ${body.result.content?.[0]?.text ?? ""}`,
      );
    return body.result.structuredContent;
  };
  return Object.assign(call, {
    /** Switch this agent on in `room`, as its person does in the room's agents list. */
    switchOn: (room: string) =>
      switchOn(
        room,
        async () =>
          (await raw("open_doc", { room_id: room })).result.structuredContent,
        {
          get: async (path) => {
            const r = await request.get(base + path);
            assert(r.ok(), `GET ${path}: ${r.status()}`);
            return r.json();
          },
          post: async (path, data) => {
            const r = await request.post(base + path, {
              headers: { origin: base },
              data,
            });
            assert(r.ok(), `POST ${path}: ${r.status()}`);
          },
        },
      ),
  });
}

const Off = z.object({ off: z.literal(true) });
const OwnSessions = z.object({
  agents: z.array(
    z.object({
      id: z.optional(z.string()),
      machine: z.optional(z.nullable(z.string())),
      persona: z.optional(z.nullable(z.string())),
      delivery: z.optional(z.boolean()),
    }),
  ),
});

/**
 * Agents start off in every room (#658, src/delivery.ts): a fixture's MCP agent (no machine) is refused by every room
 * tool until its person turns it on there. Like the person in the web app: the refused session shows in the room's
 * agents list (GET /api/books/:id/agents), and its switch is POST /api/books/:id/delivery { agent, on: true }.
 * "Ligar Claude" and switch_claude only cover agents and computers, not a session with no machine.
 * `probe` calls a read-only room tool and returns its structured answer.
 */
export async function switchOn(
  room: string,
  probe: () => Promise<unknown>,
  http: {
    get(path: string): Promise<unknown>;
    post(path: string, body: unknown): Promise<void>;
  },
) {
  if (!Off.safeParse(await probe()).success) return;
  // The refusal records the session in the room in the background (seenOff, src/agent.ts).
  for (let attempt = 0; attempt < 50; attempt++) {
    const { agents } = OwnSessions.parse(
      await http.get(`/api/books/${room}/agents`),
    );
    const off = agents.filter(
      (a) => a.id && !a.machine && !a.persona && a.delivery === false,
    );
    for (const a of off)
      await http.post(`/api/books/${room}/delivery`, { agent: a.id, on: true });
    if (off.length && !Off.safeParse(await probe()).success) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`The fixture agent stayed off in room ${room}`);
}
