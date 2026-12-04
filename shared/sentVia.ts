// "Sent via" (like "Twitter for iPhone"): the app a message was sent from, shown next to its time ("14:21 · via
// Decochat for iOS"). It is on by default; each person can turn it off in Settings › Account (users.show_message_via).
// The room stores it (messages.sent_via) only when its author has it on: with it off, and on every older message,
// there is none. A person's clients send it (`sent_via` on the `msg` command and on POST /api/books/:id/post); for an
// agent the server picks it (agentSentVia), with its person's setting. Browser-safe: no imports.

export const SENT_VIA = [
  "web",
  "pwa",
  "ios",
  "android",
  "android-auto",
  "mac",
  "windows",
  "linux",
  "cli",
  "mcp",
  "studio",
] as const;
export type SentVia = (typeof SENT_VIA)[number];

/** What each app reads as after "via": product names, the same in Portuguese and English. */
export const SENT_VIA_LABELS: Record<SentVia, string> = {
  web: "Decochat for Web",
  pwa: "Decochat Web App",
  ios: "Decochat for iOS",
  android: "Decochat for Android",
  "android-auto": "Decochat for Android Auto",
  mac: "Decochat for Mac",
  windows: "Decochat for Windows",
  linux: "Decochat for Linux",
  cli: "Decochat CLI",
  mcp: "Decochat MCP",
  studio: "Decochat Studio",
};

/** One of SENT_VIA, else null: another value is dropped, never refused. */
export const sentViaOf = (value: unknown): SentVia | null =>
  typeof value === "string" && (SENT_VIA as readonly string[]).includes(value)
    ? (value as SentVia)
    : null;

/** A person's send: its `sent_via`, else the older `via: "car"` of the Android Auto app. */
export const humanSentVia = (sentVia: unknown, via?: unknown): SentVia | null =>
  sentViaOf(sentVia) ?? (via === "car" ? "android-auto" : null);

/** An agent's post: a sandbox's login (Studio and cloud sandboxes, its grant has `sandbox`), else the deco-chat CLI (it
 *  sends x-deco-chat-cli), else another MCP client. */
export const agentSentVia = (me: {
  sandbox?: string | null;
  cli?: string | null;
}): SentVia => (me.sandbox ? "studio" : me.cli ? "cli" : "mcp");

/** The words after "via": the app, and an agent's model when the caller gives it ("Decochat CLI · Claude Opus 5.5").
 *  A part of the model that already names deco.chat (`deco-chat CLI`) is left out, so the app is not said twice; a
 *  host app's prefix that the CLI added ("Antigravity · Gemini 3.8 Flash", cli/deco-chat.ts) stays. Null: no app
 *  stored, or one that this version does not know. */
export function sentViaText(
  sentVia: unknown,
  model?: string | null,
): string | null {
  const app = sentViaOf(sentVia);
  if (!app) return null;
  const rest = (model ?? "")
    .split(" · ")
    .map((part) => part.trim())
    .filter((part) => part && !/deco[\s.-]?chat/i.test(part));
  return [SENT_VIA_LABELS[app], ...rest].join(" · ");
}
