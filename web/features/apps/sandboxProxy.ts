import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { appMessage } from "./transport";

/**
 * MCP Apps sandbox proxy (spec "Rendering the MCP App", repo decocms/sandbox).
 * The app document lives on https://<label>.apps.decocms.com, a real origin, so sites
 * that allow only `frame-ancestors https://*.decocms.com` load inside the app.
 * Local development uses the same host: the sandbox accepts http://localhost:*.
 * Override with VITE_APPS_SANDBOX_HOST (for example a staging sandbox).
 */
export const APPS_SANDBOX_HOST: string =
  (typeof import.meta.env?.VITE_APPS_SANDBOX_HOST === "string" &&
    import.meta.env.VITE_APPS_SANDBOX_HOST) ||
  "apps.decocms.com";
export const SANDBOX_PROXY_ATTRS =
  "allow-scripts allow-same-origin allow-forms";
const PROXY_READY = "ui/notifications/sandbox-proxy-ready";
const RESOURCE_READY = "ui/notifications/sandbox-resource-ready";
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export type SandboxCsp = {
  resourceDomains: string[];
  connectDomains: string[];
  frameDomains: string[];
  baseUriDomains: string[];
};

/** The app's own `_meta.ui.domain` when it is one label under the sandbox host; else a stable hash of connection and tool. */
export async function sandboxOrigin(
  connection: string,
  tool: string,
  domain?: string,
  host = APPS_SANDBOX_HOST,
): Promise<string> {
  const suffix = `.${host}`;
  if (domain?.endsWith(suffix)) {
    const label = domain.slice(0, -suffix.length);
    if (LABEL.test(label)) return `https://${label}${suffix}`;
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${connection}\n${tool}`),
  );
  const hex = Array.from(new Uint8Array(digest).slice(0, 16), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  return `https://${hex}${suffix}`;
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
