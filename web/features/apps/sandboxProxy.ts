import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { appMessage } from "./transport";

/**
 * MCP Apps sandbox proxy (spec "Rendering the MCP App", repo decocms/sandbox).
 * The app document lives on https://<label>.apps.decocms.com, a real origin, so sites
 * that allow only `frame-ancestors https://*.decocms.com` load inside the app.
 * Override with VITE_APPS_SANDBOX_HOST (for example a staging sandbox).
 */
export const APPS_SANDBOX_HOST: string =
  (typeof import.meta.env?.VITE_APPS_SANDBOX_HOST === "string" &&
    import.meta.env.VITE_APPS_SANDBOX_HOST) ||
  "apps.decocms.com";
/** Local development and the browser tests (http://localhost:PORT or 127.0.0.1): a copy of the proxy
 * (`public/sandbox.html`) on http://<label>.localhost:PORT, the same server on another origin. */
export function sandboxBase(
  loc: Pick<Location, "protocol" | "hostname" | "port"> = location,
): { scheme: "https" | "http"; host: string } {
  if (
    loc.protocol === "http:" &&
    (loc.hostname === "localhost" || loc.hostname === "127.0.0.1")
  )
    return {
      scheme: "http",
      host: `localhost${loc.port ? `:${loc.port}` : ""}`,
    };
  return { scheme: "https", host: APPS_SANDBOX_HOST };
}
/** allow-popups*: a link with target="_blank" opens a browser tab (the proxy's inner frame needs them too). */
export const SANDBOX_PROXY_ATTRS =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox";
const PROXY_READY = "ui/notifications/sandbox-proxy-ready";
const RESOURCE_READY = "ui/notifications/sandbox-resource-ready";
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export type SandboxCsp = {
  resourceDomains: string[];
  connectDomains: string[];
  frameDomains: string[];
  baseUriDomains: string[];
};

const K = Uint32Array.from(
  Array.from({ length: 64 }, (_, i) => {
    let n = 2,
      found = -1;
    for (; found < i; n++) {
      let prime = true;
      for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
      if (prime) found++;
    }
    return ((Math.cbrt(n - 1) % 1) * 2 ** 32) >>> 0;
  }),
);
/** SHA-256 in hex, synchronous (crypto.subtle is async and absent on plain http). */
export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text),
    length = ((bytes.length + 9 + 63) >> 6) << 6,
    data = new Uint8Array(length);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(length - 4, bytes.length * 8);
  view.setUint32(length - 8, Math.floor(bytes.length / 2 ** 29));
  const h = Uint32Array.from(
    [2, 3, 5, 7, 11, 13, 17, 19].map(
      (n) => ((Math.sqrt(n) % 1) * 2 ** 32) >>> 0,
    ),
  );
  const w = new Uint32Array(64),
    r = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3),
        s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const t1 =
          (k +
            (r(e, 6) ^ r(e, 11) ^ r(e, 25)) +
            ((e & f) ^ (~e & g)) +
            K[i] +
            w[i]) >>>
          0,
        t2 =
          ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>>
          0;
      k = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, k].forEach((v, i) => (h[i] = (h[i] + v) >>> 0));
  }
  return Array.from(h, (n) => n.toString(16).padStart(8, "0")).join("");
}

/** The app's own `_meta.ui.domain` when it is one label under the sandbox host; else a stable hash of connection and tool. */
export function sandboxOrigin(
  connection: string,
  tool: string,
  domain?: string,
  base: { scheme: "https" | "http"; host: string } = {
    scheme: "https",
    host: APPS_SANDBOX_HOST,
  },
): string {
  const suffix = `.${base.host}`;
  if (domain?.endsWith(suffix)) {
    const label = domain.slice(0, -suffix.length);
    if (LABEL.test(label)) return `${base.scheme}://${label}${suffix}`;
  }
  return `${base.scheme}://${sha256Hex(`${connection}\n${tool}`).slice(0, 32)}${suffix}`;
}

/** Accept a message only from the proxy window of this frame, from its origin. */
export function acceptsProxyMessage(
  frame: { window: unknown; connected: boolean },
  origin: string,
  event: { origin: string; source: unknown },
  current: boolean,
) {
  return (
    current &&
    frame.connected &&
    !!frame.window &&
    event.source === frame.window &&
    event.origin === origin
  );
}

/** Host side of the proxy handshake: wait for proxy-ready, send the resource, then relay JSON-RPC with targetOrigin = proxy origin. */
export class SandboxProxyTransport implements Transport {
  onmessage?: Transport["onmessage"];
  onclose?: () => void;
  onerror?: (error: Error) => void;
  private started = false;
  private closed = false;
  private ready = false;
  private sent = false;
  private resource: { html: string; csp?: SandboxCsp } | null = null;
  private legacyId = 0;
  private queue: JSONRPCMessage[] = [];
  constructor(
    private frame: HTMLIFrameElement,
    private origin: string,
    private current: () => boolean,
    private legacy?: (value: { height: number } | { text: string }) => void,
  ) {}
  private listener = (event: MessageEvent<unknown>) => {
    if (
      this.closed ||
      !acceptsProxyMessage(
        {
          window: this.frame.contentWindow,
          connected: this.frame.isConnected,
        },
        this.origin,
        event,
        this.current(),
      )
    )
      return;
    const value = event.data;
    if (
      value !== null &&
      typeof value === "object" &&
      "method" in value &&
      value.method === PROXY_READY
    ) {
      // A new proxy document (reload) gets the resource again.
      this.ready = true;
      this.sent = false;
      this.flush();
      return;
    }
    if (!this.sent) return;
    const next = appMessage(value, () => `legacy-${++this.legacyId}`);
    if (next && "legacy" in next) this.legacy?.(next.legacy);
    else if (next) this.onmessage?.(next);
  };
  private flush() {
    if (!this.ready || this.sent || !this.resource || !this.active()) return;
    this.sent = true;
    this.frame.contentWindow?.postMessage(
      {
        jsonrpc: "2.0",
        method: RESOURCE_READY,
        params: this.resource.csp
          ? { html: this.resource.html, csp: this.resource.csp }
          : { html: this.resource.html },
      },
      this.origin,
    );
    for (const message of this.queue.splice(0))
      this.frame.contentWindow?.postMessage(message, this.origin);
  }
  async start() {
    if (this.closed) throw Error("App transport disposed");
    if (this.started) return;
    this.started = true;
    window.addEventListener("message", this.listener);
    this.frame.src = `${this.origin}/sandbox.html`;
  }
  async send(message: JSONRPCMessage) {
    if (!this.active()) throw Error("App is no longer active");
    if (!this.sent) {
      if (this.queue.length >= 32) throw Error("App is not ready");
      this.queue.push(message);
      return;
    }
    this.frame.contentWindow?.postMessage(message, this.origin);
  }
  /** The proxy origin is unique to this app and checked on every message; nothing more to prove. */
  async attest() {
    return this.active();
  }
  active() {
    return !this.closed && this.current() && this.frame.isConnected;
  }
  loadHtml(html: string, csp?: SandboxCsp) {
    this.resource = { html, csp };
    this.flush();
  }
  loadFile() {
    throw Error("Room app files load through the document host");
  }
  async close() {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener("message", this.listener);
    this.onclose?.();
  }
}
