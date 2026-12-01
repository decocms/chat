import type { MeWait } from "../../../shared/schemas";
import type { z } from "zod";
import { sendRoomCommandOnce } from "../../app/roomReact";
import { choicesOf } from "../chat-interactive/eligibility";
import { client } from "../../lib/client/api";

type Wait = z.infer<typeof MeWait>;

/**
 * Your agents waiting on you (Gimenes #6602, #6617): the a<msg> waits of every room, the oldest first. Each is a
 * question that the plugin's hooks or the runner posted ("⏸ Seu Claude pede permissão", "❓ Seu Claude pergunta").
 * They are about you, not about a room, so they are a row of the user center (docs/design.md, "The user center").
 */
export const agentAsks = (waits: readonly Wait[] | undefined) =>
  (waits ?? [])
    .filter((wait) => /^a\d+$/.test(wait.ref))
    .slice()
    .sort((a, b) => a.ts - b.ts);

/** The question's options (its message's choices JSON, in the wait's `about`), else none. */
export const askOptions = (wait: Wait) => choicesOf(wait.about)?.options ?? [];

/** The option that approves a permission ("Aprovar", from permission.sh), else none: then the row only opens it. */
export const askApprove = (wait: Wait) =>
  askOptions(wait).find((option) => /^(aprovar|approve)$/i.test(option.trim()));

/** The option that denies it ("Negar"), only next to an approve: a permission's. */
export const askDeny = (wait: Wait) =>
  askApprove(wait)
    ? askOptions(wait).find((option) => /^(negar|deny)$/i.test(option.trim()))
    : undefined;

/** The question without the opener and the markdown: what the row shows under its title. */
export const askLine = (wait: Wait) =>
  wait.text
    .replace(/^(⏸|❓)\s*Seu Claude\s*/, "")
    .replace(/\s*Só vale a resposta da sua conta logada aqui\.?\s*$/, "")
    .replace(/[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);

/**
 * Answer the question from the user center, as its buttons in the room do: a reply in its thread with the option.
 * The room clears the wait (src/book.ts addMessage). True when the room took it.
 */
export function answerAsk(wait: Wait, value: string) {
  const id = Number(wait.ref.slice(1));
  if (
    !/^a\d+$/.test(wait.ref) ||
    !Number.isSafeInteger(id) ||
    !askOptions(wait).includes(value)
  )
    return Promise.resolve(false);
  const path = `/ws/${encodeURIComponent(wait.book_id)}?t=${encodeURIComponent(wait.thread)}&peek=1&lite=1`;
  const url = new URL(path, globalThis.location?.href ?? "http://localhost/");
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return sendRoomCommandOnce(url.href, {
    t: "msg",
    thread: wait.thread,
    text: value,
    files: [],
    reply_to: id,
    client_id: crypto.randomUUID(),
  });
}

/**
 * "Aprovar tudo" (src/autoApprove.ts): approves this permission and every later one of the same agent. The server
 * turns it on for the agent that posted the ask and approves its asks still open. True when it took it.
 */
export async function approveAll(
  wait: Wait,
  fetcher?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
) {
  const id = Number(wait.ref.slice(1));
  if (
    !/^a\d+$/.test(wait.ref) ||
    !Number.isSafeInteger(id) ||
    !askApprove(wait)
  )
    return false;
  try {
    const response = await client("/", fetcher).api.books[":id"][
      "auto-approve"
    ].$post(
      {
        param: { id: encodeURIComponent(wait.book_id) },
        json: { on: true, message: id },
      },
      { init: { cache: "no-store" } },
    );
    return response.ok;
  } catch {
    return false;
  }
}
