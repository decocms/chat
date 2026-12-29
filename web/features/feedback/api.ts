// POST /api/feedback (src/feedback.ts): the guide menu's "Mandar feedback".
import { client } from "../../lib/client/api";
import type { FetchLike } from "../../app/transport";
import type { FeedbackBody } from "../../../shared/schemas";

export type FeedbackKind = FeedbackBody["kind"];

/** Where it was sent from, for the team: the desktop app or the browser. */
export const feedbackVia = () =>
  typeof navigator !== "undefined" &&
  /Electron|Tauri|deco-chat/i.test(navigator.userAgent)
    ? "app do computador"
    : "web";

/** Sends it. `inbox`: your Inbox's room, where your copy went ("Ver no chat"). Throws with the status on failure. */
export async function sendFeedback(
  body: FeedbackBody,
  fetcher?: FetchLike,
): Promise<{ inbox?: string }> {
  const response = await client("/", fetcher).api.feedback.$post({
    json: body,
  });
  if (!response.ok) throw new Error(String(response.status));
  const value = (await response.json()) as { inbox?: string };
  return { inbox: value.inbox };
}

/** "Incluir versão e sistema": where it runs and on what, from the browser (the web has no app version of its own;
 *  the desktop app's user agent carries its version). */
export function feedbackSystem() {
  if (typeof navigator === "undefined") return "web";
  const ua = navigator.userAgent;
  const app = /deco-chat\/([\d.]+)/i.exec(ua)?.[1];
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "";
  return [app ? `app ${app}` : `web${browser ? ` ${browser}` : ""}`, os]
    .filter(Boolean)
    .join(" · ");
}

/** Sends a print or a video before the feedback (POST /api/feedback/files), as the room's uploads do: the body is
 *  the file. Answers its id; throws with the status on failure. */
export async function uploadFeedbackFile(
  file: File,
  fetcher?: FetchLike,
): Promise<string> {
  // The file is the raw body (hc's init.body), its type and name go in the validated headers (web/app/transport.ts).
  const response = await client("/", fetcher).api.feedback.files.$post(
    {
      header: {
        "content-type": file.type || "application/octet-stream",
        "x-filename": encodeURIComponent(file.name.slice(0, 120)),
      },
    },
    { init: { body: file } },
  );
  if (!response.ok) throw new Error(String(response.status));
  const value = (await response.json()) as { id?: string };
  if (!value.id) throw new Error("no id");
  return value.id;
}
