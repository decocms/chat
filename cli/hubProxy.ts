// Every call of the CLI goes through this machine's hub (docs/machine-hub.md, "One way out"): `deco-chat call`,
// listen's wait_for_messages, the runner's claude_rooms, uploads and the update checks talk to the hub on 127.0.0.1,
// and only the hub talks to deco.chat. The hub holds the session (one refresher, one token), adds the machine's
// headers and keeps tools/list for a while: a `call` used to be two requests to the server (tools/list, tools/call),
// now it is one. `deco-chat login` is the one exception: it makes the session the hub runs on.

/** A hub's own answer (not deco.chat's) says so in this header: "fatal" (die with its error), "login" (no session: a
 *  person must run `deco-chat login`; the CLI exits NEEDS_LOGIN) or "transient" (retry). */
export const HUB_ERROR_HEADER = "x-deco-chat-hub-error";
/** The largest body the hub forwards to /mcp (a tools/call with a long post fits easily). */
export const MCP_BODY_MAX = 4 << 20;
/** How long the hub keeps a tools/list answer. A new CLI or server version changes the key or waits this long. */
export const TOOLS_TTL_MS = 5 * 60_000;
const TOOLS_MAX = 100;

/** The caller's headers that go on to deco.chat: its MCP session and its own x-deco-chat-* (session, agent, seat,
 *  folder, role, context, CLI version). Never the hub's token, and never the machine's (the hub sets those). */
export function forwardHeaders(
  incoming: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(incoming)) {
    const name = k.toLowerCase();
    if (typeof v !== "string") continue;
    if (
      name === "mcp-session-id" ||
      (name.startsWith("x-deco-chat-") &&
        name !== "x-deco-chat-hub" &&
        !name.startsWith("x-deco-chat-machine"))
    )
      out[name] = v;
  }
  return out;
}

/** What a tools/list answer depends on: who asks (the MCP session, the agent's binding, its role) and the CLI's version.
 *  Not the context or usage, which change every call. */
const VOLATILE = new Set([
  "x-deco-chat-context",
  "x-deco-chat-usage",
  "x-deco-chat-limits",
]);
export function toolsKey(headers: Record<string, string>): string {
  return JSON.stringify(
    Object.entries(headers)
      .filter(([k]) => !VOLATILE.has(k))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

type HubError = "fatal" | "login" | "transient";
export type ProxyAnswer = {
  status: number;
  body: string;
  contentType: string;
  upstream: boolean;
  error?: HubError;
};

export function hubProxy(deps: {
  /** The hub's session: throws with a message a person can act on (not logged in, refresh refused). `rejected`: the
   *  access token that deco.chat just answered 401 to; the session comes back with another one, or it throws. */
  session: (rejected?: string) => Promise<{ origin: string; access_token: string }>;
  machine: () => Record<string, string>;
  fetch?: typeof fetch;
  now?: () => number;
}) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const tools = new Map<string, { at: number; body: string }>();
  /** The access token whose 401 already spent its one refresh, and whose retry was also 401. A later 401 of that
   *  same token does not refresh again. Cleared when deco.chat accepts a token. A retry that never reached
   *  deco.chat does not set this, so a later 401 of that token can still refresh. */
  let renewed: string | undefined;
  const own = (
    status: number,
    error: HubError,
    message: string,
  ): ProxyAnswer => ({
    status,
    body: JSON.stringify({ error: message }),
    contentType: "application/json",
    upstream: false,
    error,
  });
  // The session could not be had. Only a person can fix a missing or refused login: "login", the caller exits with
  // NEEDS_LOGIN (not 75, which `deco-chat watch` took for an update and restarted at once: a refresh every second).
  // A refresh that could not reach deco.chat (a laptop in a dark wake: getaddrinfo ENOTFOUND) or found the session
  // locked by another process is for a moment (the CLI's die(…, 75), or a system error's string code): transient, a
  // listen waits and tries again. Before this, a listen exited 75 on it and its Claude stopped listening (Dec 2026).
  const sessionError = (e: unknown): ProxyAnswer => {
    const code = (e as { code?: unknown } | null)?.code;
    const message = (e as Error | null)?.message || "no deco.chat session";
    return code === 75 || typeof code === "string"
      ? own(503, "transient", message)
      : own(502, "login", message);
  };
  return {
    tools,
    /** One JSON-RPC request of the CLI to deco.chat's /mcp. tools/list is answered from memory when fresh. */
    async mcp(
      body: string,
      incoming: Record<string, string | string[] | undefined>,
    ): Promise<ProxyAnswer> {
      const headers = forwardHeaders(incoming);
      let msg: { id?: unknown; method?: unknown };
      try {
        msg = JSON.parse(body) as typeof msg;
      } catch {
        return own(400, "fatal", "not JSON");
      }
      const key = msg.method === "tools/list" ? toolsKey(headers) : null;
      const hit = key ? tools.get(key) : undefined;
      if (key && hit && now() - hit.at < TOOLS_TTL_MS) {
        // The cached result under this request's id.
        const result = (JSON.parse(hit.body) as { result?: unknown }).result;
        return {
          status: 200,
          body: JSON.stringify({ jsonrpc: "2.0", id: msg.id ?? null, result }),
          contentType: "application/json",
          upstream: true,
        };
      }
      let s: { origin: string; access_token: string };
      try {
        s = await deps.session();
      } catch (e) {
        return sessionError(e);
      }
      const send = () =>
        doFetch(`${s.origin}/mcp`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...headers,
            authorization: `Bearer ${s.access_token}`,
            ...deps.machine(),
          },
          body,
        });
      let r: Response;
      try {
        r = await send();
        // 401: the access token is not good any more (the person removed the connection, or this clock is behind). Only
        // the refresh says which one. deco.chat refused the request before it ran, so sending it again is safe.
        if (r.status === 401 && s.access_token !== renewed) {
          await r.body?.cancel();
          try {
            s = await deps.session(s.access_token);
          } catch (e) {
            return sessionError(e);
          }
          r = await send();
          // The new token already had its one refresh only when deco.chat answered the retry. A retry that threw
          // never reached deco.chat: a later 401 of this token must still refresh.
          renewed = r.status === 401 ? s.access_token : undefined;
        } else if (r.status !== 401) renewed = undefined;
      } catch (e) {
        return own(
          503,
          "transient",
          `deco.chat unreachable: ${(e as Error).message}`,
        );
      }
      const text = await r.text();
      if (key && r.ok) {
        try {
          if (
            (JSON.parse(text) as { result?: { tools?: unknown } }).result?.tools
          ) {
            tools.set(key, { at: now(), body: text });
            while (tools.size > TOOLS_MAX)
              tools.delete(tools.keys().next().value!);
          }
        } catch {}
      }
      return {
        status: r.status,
        body: text,
        contentType: r.headers.get("content-type") ?? "application/json",
        upstream: true,
      };
    },
    /** A one-time upload URL of deco.chat (upload_link): only one on the session's origin. */
    async put(
      url: string,
      type: string,
      body: Uint8Array<ArrayBuffer>,
    ): Promise<ProxyAnswer> {
      let s: { origin: string };
      try {
        s = await deps.session();
      } catch (e) {
        return sessionError(e);
      }
      let u: URL;
      try {
        u = new URL(url);
      } catch {
        return own(400, "fatal", "bad upload url");
      }
      if (u.origin !== new URL(s.origin).origin)
        return own(400, "fatal", "the upload url is not deco.chat's");
      try {
        const r = await doFetch(u, {
          method: "PUT",
          headers: { "content-type": type || "application/octet-stream" },
          body,
        });
        return {
          status: r.status,
          body: await r.text(),
          contentType: r.headers.get("content-type") ?? "text/plain",
          upstream: true,
        };
      } catch (e) {
        return own(
          503,
          "transient",
          `deco.chat unreachable: ${(e as Error).message}`,
        );
      }
    },
  };
}
export type HubProxy = ReturnType<typeof hubProxy>;

/** The public reads of deco.chat that the CLI's update checks make (no session): only these paths. This CLI no longer
 *  reads /api/tray/latest (the app does, itself), but an older CLI's menu (`watch --menu` of an app before 1.11.x)
 *  may still ask the machine's one hub for it: kept until no supported app runs that menu. */
export const PUBLIC_PATHS = new Set(["/cli.mjs", "/api/tray/latest"]);
