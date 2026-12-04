import type { MeWait } from "../../../shared/schemas";
import type { z } from "zod";
import { sendRoomCommandOnceHttp } from "../../app/roomReact";
import { client } from "../../lib/client/api";
import { sentViaHere } from "../pwa/platform";
import { choicesOf } from "../chat-interactive/eligibility";
import { readablePermissionText } from "../chat-interactive/permissionInput";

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

/** The question without the opener and the markdown (an empty input goes, an object reads as "key: value"): what the
 *  row shows under its title. */
export const askLine = (wait: Wait) =>
  readablePermissionText(wait.text)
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
export function answerAsk(
  wait: Wait,
  value: string,
  fetcher?: (input: string, init?: RequestInit) => Promise<Response>,
) {
  const id = Number(wait.ref.slice(1));
  if (
    !/^a\d+$/.test(wait.ref) ||
    !Number.isSafeInteger(id) ||
    !askOptions(wait).includes(value)
  )
    return Promise.resolve(false);
  return sendRoomCommandOnceHttp(
    wait.book_id,
    wait.thread,
    {
      t: "msg",
      thread: wait.thread,
      text: value,
      files: [],
      reply_to: id,
      client_id: crypto.randomUUID(),
      sent_via: sentViaHere(),
    },
    fetcher ? { fetcher } : {},
  );
}

/**
 * "Aprovar tudo" (Gimenes, Dec 2026): from now on the server approves every permission question of all your agents
 * (src/agent.ts permission_wait), until you turn it off in Settings → Account; then this question is approved as
 * "Aprovar" does. True when both worked.
 */
export async function approveAllAsk(
  wait: Wait,
  fetcher?: Parameters<typeof client>[1],
) {
  const approve = askApprove(wait);
  if (!approve || !/^a\d+$/.test(wait.ref)) return false;
  const on = await client("/", fetcher)
    .api.me["auto-approve"].$post(
      { json: { on: true } },
      { init: { cache: "no-store" } },
    )
    .then((response) => response.ok)
    .catch(() => false);
  return on && (await answerAsk(wait, approve, fetcher));
}
