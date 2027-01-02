import {
  createAnalytics,
  type AnalyticsHandle,
} from "@decocms/blocks/analytics/client";
import { errorSource } from "../../../shared/rum";
import { stackFrame } from "../rum/collector";
/**
 * Visits, page speed, errors and three uses of the app, sent to Deco Analytics (analytics.decocms.com). Rooms are
 * private, so what leaves is closed: routeTemplate's paths, the names of `Use` with no properties, and an error's
 * class and place in our code. No id, address, title, name or text. scripts/deco-analytics.test.ts reads the bytes.
 */

/** The site's public key: it names the site and may be in the page. Empty: nothing starts and nothing is sent. */
const PUBLIC_KEY = "";
/** The one address that sends. A preview or a local copy does not. */
const ORIGIN = "https://chat.decocms.com";
const MAX_ERRORS = 20;

export type Use = "message_sent" | "thread_opened" | "app_opened";
let analytics: AnalyticsHandle | undefined;

/** The path that is sent. A path that is not listed is "/other", so a new page cannot send its address. */
export function routeTemplate(path: string) {
  if (["/", "/settings", "/archived"].includes(path)) return path;
  if (path.startsWith("/b/")) return "/b/:room";
  if (path.startsWith("/u/")) return "/u/:person";
  return "/other";
}

/** Starts once for the document. Never throws. */
export function startAnalytics(
  win: Window & typeof globalThis = window,
  publicKey = PUBLIC_KEY,
) {
  try {
    if (analytics || !publicKey || win.location.origin !== ORIGIN) return;
    const nav: Navigator & { globalPrivacyControl?: boolean } = win.navigator;
    if (win.top !== win.self) return; // in another site's page
    if (nav.globalPrivacyControl || nav.doNotTrack === "1") return;
    // Not `errors`, `engagement`, `click` or `heatmap`: they send messages, stacks, link targets or the page's text.
    analytics = createAnalytics({
      publicKey,
      path: routeTemplate,
      modules: ["vitals"],
    });
    watchErrors(win);
  } catch {}
}

export function trackUse(name: Use) {
  try {
    analytics?.track(name);
  } catch {}
}

let open = "";
/** The chat of `roomId` and `thread` is on screen (Chat.svelte, after each change of its rows). The ids stay here. */
export function threadShown(roomId: string, thread: string) {
  const now = `${roomId}/${thread}`;
  if (now === open) return;
  open = now;
  if (thread !== "main") trackUse("thread_opened");
}
/** It left the screen. The next chat may be there already. */
export function threadGone(roomId: string, thread: string) {
  if (open === `${roomId}/${thread}`) open = "";
}

/** Where in our build an error came from, or null. In Chrome `stack` starts with the message, and a message can hold an
 *  address that looks like a frame: the message goes first, and a stack that does not start with a frame is not read. */
export function errorPlace(error: Error) {
  const { message, stack } = error;
  if (typeof stack !== "string") return null;
  const at = message ? stack.indexOf(message) : -1;
  const frames =
    at >= 0
      ? stack.slice(at + message.length)
      : /^(\w*Error\n\s+at |\S*@(https:|\[native code\]))/.test(stack)
        ? stack
        : "";
  const frame = stackFrame(frames);
  // The names that Vite gives: `name-hash.js`, right in /assets/.
  const file = frame?.file.startsWith(`${ORIGIN}/assets/`)
    ? frame.file.slice(ORIGIN.length + 8)
    : "";
  return frame && /^[\w.-]+-[\w-]{8}\.js$/.test(file)
    ? { file: errorSource(file), line: frame.line }
    : null;
}

/** The error's text can hold a message, so it is not sent: browser RUM has it, normalized, in our own database. */
function watchErrors(win: Window & typeof globalThis) {
  const seen = new Set<string>();
  const report = (error: unknown) => {
    try {
      if (!(error instanceof Error) || seen.size >= MAX_ERRORS) return;
      const props = {
        type: /^(Type|Range|Reference|Syntax|URI|Aggregate)Error$/.test(
          error.name,
        )
          ? error.name
          : "Error",
        ...(errorPlace(error) ?? { file: "other", line: 0 }),
      };
      const key = JSON.stringify(props);
      if (seen.has(key)) return;
      seen.add(key);
      analytics?.track("client_error", props);
    } catch {}
  };
  win.addEventListener("error", (event) => report(event.error));
  win.addEventListener("unhandledrejection", (event) => report(event.reason));
}
