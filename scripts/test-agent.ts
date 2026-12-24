// A real agent for the browser checks and scripts/screens.ts, against the local test Worker.
import assert from "node:assert/strict";
import { switchOn } from "./test-mcp";

/** A test agent of `email` (OAuth as that person, then an MCP session): returns its tool call. `headers` go on each
 *  MCP call, as a client's own headers (x-deco-chat-cli: the deco-chat CLI). */
export async function connectTestAgent(
  base: string,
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
