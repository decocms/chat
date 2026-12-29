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
