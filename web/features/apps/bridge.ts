import {
  AppBridge,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps/app-bridge";
import {
  CallToolResultSchema,
  ToolSchema,
  ListToolsRequestSchema,
  type Tool,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { OpaqueAppTransport } from "./transport";
import { SandboxProxyTransport, type SandboxCsp } from "./sandboxProxy";
import { APP_COMPOSE, appDraft, safeOpenLink, type AppDraft } from "./model";
import { toolError, type AppAsk } from "./tools";
import { asError, createLogger } from "../../lib/logger";

const log = createLogger("apps");
export type RoomAppBridgeOptions = {
  frame: HTMLIFrameElement;
  current(): boolean;
  context(): McpUiHostContext;
  tools: Tool[];
  call(name: string, args: Record<string, unknown>): Promise<CallToolResult>;
  message(text: string): Promise<CallToolResult>;
  /** Put text in the composer of the thread. It does not post: the person reads it, adds to it and sends it. */
  compose?(draft: AppDraft): void;
  ask: AppAsk;
  open(url: string): void;
  first?: Promise<CallToolResult>;
  /** The arguments of the first call (the default args of a marker, pin or app_open), sent as ui/notifications/tool-input. */
  input?: Record<string, unknown>;
  contextText?: (text: string) => Promise<void>;
  resize?: (height: number) => void;
  embed?: boolean;
  t(text: string, vars?: Record<string, string | number>): string;
  revoked?(): void;
  /** Origin of the sandbox proxy (https://<label>.apps.decocms.com). Without it the app loads in the opaque document host (room apps). */
  sandboxOrigin?: string;
};
/** The installed SDK owns negotiation, request schemas and protocol lifecycle. Host policy owns capabilities and scope. */
export function createRoomAppBridge(options: RoomAppBridgeOptions) {
  let active = true,
    initialized = false,
    inflight = 0,
    pendingAsks = 0;
  const createdAt = Date.now();
  const ownerCurrent = () =>
    active && options.current() && options.frame.isConnected;
  const current = () => ownerCurrent() && transport.active();
  const attest = async () =>
    ownerCurrent() && (await transport.attest()) && current();
  const ask: AppAsk = async (what, detail) => {
    if (!current() || pendingAsks >= 16) return false;
    pendingAsks++;
    try {
      return (await options.ask(what, detail)) && (await attest());
    } finally {
      pendingAsks--;
    }
  };
  const message = async (text: string) => {
    if (!(await attest())) return toolError("App is no longer active");
    if (inflight >= 16)
      return toolError("This app already has too many pending requests");
    inflight++;
    try {
      const result = await options.message(text.trim().slice(0, 4000));
      return current() ? result : toolError("App is no longer active");
    } finally {
      inflight--;
    }
  };
  const context = (): McpUiHostContext =>
    options.compose
      ? { ...options.context(), [APP_COMPOSE]: true }
      : options.context();
  class HostContextAppBridge extends AppBridge {
    override sendHostContextChange(
      params: Parameters<AppBridge["sendHostContextChange"]>[0],
    ) {
      const sent = super.sendHostContextChange(params);
      // The SDK's setHostContext does not await the notification.
      void sent?.catch((error: unknown) => {
        // The app was closed, or its document left while this was on its way (`revoked` tells the person): nobody is
        // there to read it. The same refusal while the app is open is a real failure.
        if (
          !current() &&
          error instanceof Error &&
          (error.message === "App is no longer active" ||
            error.message === "App document authorization expired")
        ) {
          return;
        }
        if (typeof globalThis.reportError === "function")
          globalThis.reportError(error);
        else log.error("host context not sent", { error: asError(error) });
      });
      return sent;
    }
  }
  const bridge = new HostContextAppBridge(
    null,
    { name: "deco-chat", version: "1" },
    {
      openLinks: {},
      serverTools: {},
      logging: {},
      message: { text: {} },
      updateModelContext: { text: {}, structuredContent: {} },
    },
    { hostContext: context() },
  );
  const legacy = (value: { height: number } | { text: string }) => {
    if ("height" in value) {
      if (Number.isFinite(value.height)) options.resize?.(value.height);
    } else void message(value.text).catch(() => {});
  };
  const transport = options.sandboxOrigin
    ? new SandboxProxyTransport(
        options.frame,
        options.sandboxOrigin,
        ownerCurrent,
        legacy,
      )
    : new OpaqueAppTransport(
        options.frame,
        ownerCurrent,
        legacy,
        options.revoked,
      );
  bridge.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: current() ? options.tools : [],
  }));
  bridge.oncalltool = async (params) => {
    if (!(await attest())) return toolError("App is no longer active");
    if (inflight >= 16)
      return toolError("This app already has too many pending requests");
    inflight++;
    try {
      const result = await options.call(params.name, params.arguments || {});
      return current()
        ? CallToolResultSchema.parse(result)
        : toolError("App is no longer active");
    } finally {
      inflight--;
    }
  };
  bridge.onmessage = async (params) => {
    const compose = options.compose,
      draft = compose ? appDraft(params.content) : null;
    if (compose && draft !== null) {
      // No question: nothing is posted until the person sends it from the composer.
      if ((!draft.text && !draft.quotes.length) || !(await attest()))
        return { isError: true };
      compose(draft);
      return {};
    }
    const text = params.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("\n");
    if (!text.trim()) return {};
    const result = await message(text);
    return result.isError ? { isError: true } : {};
  };
  bridge.onopenlink = async ({ url }) => {
    const safe = safeOpenLink(url);
    // A click inside the app frame activates this page too (HTML user activation
    // reaches ancestors): the person just clicked, so the link opens like any link.
    // An app opening a link by itself (no click) still asks, and so does one in its
    // first 5s, when the activation may still be the click that opened the app.
    const clicked =
      Date.now() - createdAt > 5000 &&
      navigator.userActivation?.isActive === true;
    if (
      !safe ||
      !(clicked ? await attest() : await ask(options.t("abrir um link"), safe))
    )
      return { isError: true };
    options.open(safe);
    return {};
  };
  bridge.onupdatemodelcontext = async (params) => {
    if (!(await attest())) return {};
    const text =
      params.content
        ?.filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n") ||
      (params.structuredContent
        ? JSON.stringify(params.structuredContent)
        : "");
    if (text && options.contextText) {
      if (inflight >= 16)
        throw Error("This app already has too many pending requests");
      inflight++;
      try {
        await options.contextText(text.slice(0, 4000));
        if (!current()) return {};
      } finally {
        inflight--;
      }
    }
    return {};
  };
  bridge.onrequestdisplaymode = async () => ({
    mode: options.embed ? "inline" : "fullscreen",
  });
  bridge.onsizechange = ({ height }) => {
    if (current() && typeof height === "number" && Number.isFinite(height))
      options.resize?.(height);
  };
  bridge.oninitialized = () => {
    if (initialized || !current()) return;
    initialized = true;
    const first = options.first;
    if (!first) return;
    void (async () => {
      await bridge.sendToolInput({ arguments: options.input ?? {} });
      const result = await first;
      if (current()) await bridge.sendToolResult(result);
    })().catch(() => {});
  };
  // Prevent a rejected initial tool operation becoming unhandled before the view initializes.
  void options.first?.catch(() => {});
  const ready = bridge.connect(transport);
  return {
    ready,
    attest,
    active: current,
    loadHtml: (html: string, csp?: SandboxCsp) => transport.loadHtml(html, csp),
    loadFile: (url: string) => transport.loadFile(url),
    update() {
      if (current()) bridge.setHostContext(context());
    },
    dispose() {
      if (!active) return;
      active = false;
      void transport.close();
      void bridge.close().catch(() => {});
    },
  };
}
export type RoomAppBridge = ReturnType<typeof createRoomAppBridge>;

export const remoteToolResult = (value: unknown) =>
  CallToolResultSchema.parse(value);
export function appToolInfo(raw: unknown, fallback: Tool): Tool {
  const parsed = ToolSchema.safeParse(raw);
  return parsed.success ? parsed.data : fallback;
}
