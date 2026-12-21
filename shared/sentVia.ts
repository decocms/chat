// "Sent via" (like "Twitter for iPhone"): the app a message was sent from, shown next to its time ("14:21 · via
// Decochat for iOS"). A person's client supplies the app; for an agent the server picks it (agentSentVia).
// A message without a known source has no label. Browser-safe: no imports.

export const SENT_VIA = [
  "web",
  "ios",
  "android",
  "android-auto",
  "carplay",
  "mac",
  "windows",
  "linux",
  "cli",
  "mcp",
  "studio",
  "pager",
] as const;
export type SentVia = (typeof SENT_VIA)[number];

/** What each app reads as after "via": product names, the same in Portuguese and English. */
export const SENT_VIA_LABELS: Record<SentVia, string> = {
  web: "Decochat Web",
  ios: "Decochat for iOS",
  android: "Decochat for Android",
  "android-auto": "Decochat for Android Auto",
  carplay: "Decochat for CarPlay",
  mac: "Decochat for Mac",
  windows: "Decochat for Windows",
  linux: "Decochat for Linux",
  cli: "Decochat CLI",
  mcp: "Decochat MCP",
  studio: "Decochat Studio",
  pager: "Decochat Pager",
};

/** Read the old installed-web value as web. Unknown values are ignored. */
export function sentViaOf(value: unknown): SentVia | null {
  if (value === "pwa") return "web";
  return typeof value === "string" &&
    (SENT_VIA as readonly string[]).includes(value)
    ? (value as SentVia)
    : null;
}

/** A person's send: its `sent_via`, else the older `via: "car"` of the Android Auto app. */
export const humanSentVia = (sentVia: unknown, via?: unknown): SentVia | null =>
  sentViaOf(sentVia) ?? (via === "car" ? "android-auto" : null);

/** An agent's post: a cloud sandbox's login (its grant has `sandbox`), else the deco-chat CLI (it sends
 *  x-deco-chat-cli), else another MCP client. */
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
