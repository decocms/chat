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
import { APP_COMPOSE, appDraft, safeOpenLink, type AppDraft } from "./model";
import { LEGACY_MCP_NAME, OLD_APP_COMPOSE, usesOldAppKeys } from "./legacy";
import type { LegacyClientKind } from "../../../shared/legacy";
import { toolError, type AppAsk } from "./tools";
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
  contextText?: (text: string) => Promise<void>;
  resize?: (height: number) => void;
  embed?: boolean;
  t(text: string, vars?: Record<string, string | number>): string;
  revoked?(): void;
  /** The app used an old name (shared/legacy.ts). */
  legacy?(kind: LegacyClientKind): void;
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
      ? { ...options.context(), [APP_COMPOSE]: true, [OLD_APP_COMPOSE]: true }
      : options.context();
  const bridge = new AppBridge(
    null,
    { name: LEGACY_MCP_NAME, version: "1" },
    {
      openLinks: {},
      serverTools: {},
      logging: {},
      message: { text: {} },
      updateModelContext: { text: {}, structuredContent: {} },
    },
    { hostContext: context() },
  );
  const transport = new OpaqueAppTransport(
    options.frame,
    ownerCurrent,
    (value) => {
      if ("height" in value) {
        if (Number.isFinite(value.height)) options.resize?.(value.height);
      } else void message(value.text).catch(() => {});
    },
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
    if (usesOldAppKeys(params.content)) options.legacy?.("app_key");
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
  // The embed bridge (src/embed.ts) logs the first read of the old global (./legacy.ts).
  bridge.onloggingmessage = ({ logger, data }) => {
    if (logger === "deco-chat" && data === "legacy:embed_global")
      options.legacy?.("embed_global");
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
      await bridge.sendToolInput({ arguments: {} });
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
    loadHtml: (html: string) => transport.loadHtml(html),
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
