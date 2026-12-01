// The words of a notification (the app's own, its toast and the web push). Each one says where (the room and the
// thread) and who wrote what, so a sound is never without its source (a team member, Dec 2026: "I can't tell where
// the sound comes from"). Browser-safe, no backend imports.

export type NotificationFrom = "person" | "agent" | "vibe";

/** Who wrote, short: the person's name, "Agente" for an agent (its full name is too long for a notification), "@vibe". */
export function notificationSender(o: {
  from: NotificationFrom;
  name: string;
  en: boolean;
}) {
  return o.from === "agent"
    ? o.en
      ? "Agent"
      : "Agente"
    : o.from === "vibe"
      ? "@vibe"
      : o.name;
}

/** Title "<room> · <thread>" (a DM: who wrote, then the thread; the main thread adds nothing), body "<sender>: <snippet>". */
export function notificationText(o: {
  room: string | null;
  thread: string | null;
  sender: string;
  text: string;
}) {
  const snippet = o.text.replace(/\s+/g, " ").trim().slice(0, 180) || "📎";
  return {
    title: [o.room ?? o.sender, o.thread].filter(Boolean).join(" · "),
    body: o.sender ? `${o.sender}: ${snippet}` : snippet,
  };
}

/** Who a message is from, for its notification. */
export const notificationFrom = (message: {
  author: string;
  kind?: string | null;
}): NotificationFrom =>
  message.author === "ai"
    ? "vibe"
    : message.kind === "agent"
      ? "agent"
      : "person";

/** Where a click on a notification goes: the message in its room and thread. */
export const messagePath = (room: string, thread: string, id: number) =>
  `/b/${room}${thread && thread !== "main" ? `?t=${encodeURIComponent(thread)}` : ""}#m${id}`;
