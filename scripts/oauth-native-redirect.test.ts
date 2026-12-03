// A native app signs in through its own scheme (RFC 8252 §7.1), not only through a 127.0.0.1 listener:
// Android freezes an app that waits behind the browser, so its loopback listener stops answering.
import { expect, mock, test } from "bun:test";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { providerFor } = await import("../src/connect");

const ORIGIN = "http://127.0.0.1:8797";
const APP = "cx.deco.android:/oauth/callback";

function kv() {
  const m = new Map<string, string>();
  return {
    get: async (k: string, o?: string | { type?: string }) => {
      const v = m.get(k) ?? null;
      const type = typeof o === "string" ? o : o?.type;
      return v !== null && type === "json" ? JSON.parse(v) : v;
    },
    put: async (k: string, v: string) => void m.set(k, v),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ keys: [], list_complete: true }),
  };
}

// The authorize endpoint here only asks the provider whether it would serve this request.
const provider = providerFor(ORIGIN, {
  fetch: async (req: Request, env: any) => {
    try {
      await env.OAUTH_PROVIDER.parseAuthRequest(req);
      return new Response("ok");
    } catch (e: any) {
      return new Response(e?.description ?? String(e), { status: 400 });
    }
  },
} as ExportedHandler<any>);
const env = { OAUTH_KV: kv() } as any;
const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as any;
const call = (path: string, init?: RequestInit) =>
  provider.fetch(new Request(ORIGIN + path, init) as any, env, ctx);

async function register(redirect: string) {
  return call("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "deco.chat Android",
      redirect_uris: [redirect],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
}

const authorize = (clientId: string, redirect: string, challenge = true) =>
  call(
    "/authorize?" +
      new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: redirect,
        scope: "person offline_access",
        state: "s",
        ...(challenge
          ? {
              code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
              code_challenge_method: "S256",
            }
          : {}),
      }),
  );

test("a native app registers and authorizes with its own scheme", async () => {
  const r = await register(APP);
  expect(r.status).toBe(201);
  const { client_id } = (await r.json()) as { client_id: string };
  const a = await authorize(client_id, APP);
  expect(await a.text()).toBe("ok");
  expect(a.status).toBe(200);
});

test("its own scheme still needs PKCE", async () => {
  const { client_id } = (await (await register(APP)).json()) as {
    client_id: string;
  };
  const a = await authorize(client_id, APP, false);
  expect(a.status).not.toBe(200);
});

test("loopback keeps working, remote http and dangerous schemes stay refused", async () => {
  expect((await register("http://127.0.0.1:5555/callback")).status).toBe(201);
  expect((await register("http://evil.example/callback")).status).toBe(400);
  expect((await register("javascript:alert(1)")).status).toBe(400);
});
