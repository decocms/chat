import type { MeWait } from "../../../shared/schemas";
import type { z } from "zod";
import { sendRoomCommandOnceHttp } from "../../app/roomReact";
import { sentViaHere } from "../pwa/platform";
import { choicesOf } from "../chat-interactive/eligibility";
import {
  permissionInput,
  permissionInputLine,
  readablePermissionText,
  type PermissionInput,
} from "../chat-interactive/permissionInput";
import { permissionTool } from "../composer/asks";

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

/** The option that denies a permission ("Negar", from permission.sh), else none. permission_wait (src/agent.ts) reads
 *  any answer that is not an approval as a deny, so this is the hook's own deny. */
export const askDeny = (wait: Wait) =>
  askOptions(wait).find((option) => /^(negar|deny)$/i.test(option.trim()));

export type AskRequest =
  | {
      kind: "permission";
      /** The tool, without the `mcp__<server>__` of an MCP tool. */
      tool: string;
      server: string;
      /** What Claude says it does (the hook's verb and the tool's description), plain text. */
      about: string;
      input: PermissionInput;
      /** The input on one line, for the closed card and the tooltip. */
      line: string;
      /** The stored wait lost the end of the input: the room has all of it. */
      cut: boolean;
    }
  | { kind: "plan" }
  | { kind: "question"; text: string };

const PERMISSION = /^⏸\s*Seu Claude pede permissão:?\s*/;

/**
 * What the card shows, from the wait's text. src/book.ts askWait keeps the question's first two lines on one line
 * (older rows: 300 characters, then 600): for a permission of permission.sh that is
 * "⏸ Seu Claude pede permissão: **Bash** · **verb** · description `command`". The input is the last code span; its
 * closing backtick is missing when the stored text was cut.
 */
export function askRequest(wait: Wait): AskRequest {
  const text = wait.text
    .replace(/\s*Só vale a resposta da sua conta logada aqui\.?\s*$/, "")
    .trim();
  if (/^⏸\s*Seu Claude quer seguir/.test(text)) return { kind: "plan" };
  if (!PERMISSION.test(text))
    return {
      kind: "question",
      text: readablePermissionText(text)
        .replace(/^❓\s*Seu Claude pergunta\s*(·\s*)?/, "")
        .replace(/[*`]/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    };
  const head = text.replace(PERMISSION, "");
  const header = head.match(/^\*\*([^*]+)\*\*/)?.[1] ?? "";
  let rest = head.slice(header ? header.length + 4 : 0);
  const closed = rest.length > 1 && rest.endsWith("`");
  const start = closed
    ? rest.lastIndexOf("`", rest.length - 2)
    : rest.lastIndexOf("`");
  let code = "";
  if (start >= 0) {
    code = rest.slice(start + 1, closed ? -1 : undefined);
    rest = rest.slice(0, start);
  }
  const { tool, server } = permissionTool(header);
  const input = permissionInput(code, header);
  return {
    kind: "permission",
    tool,
    server,
    about: rest
      .replace(/\*\*/g, "")
      .replace(/\s+/g, " ")
      .replace(/^\s*·\s*|\s*·\s*$/g, "")
      .trim(),
    input,
    line: permissionInputLine(input),
    cut: start >= 0 && !closed,
  };
}

/** What "Aprovar os N pedidos" approves: the permissions with an Aprovar option, not a plan (read it in the room
 *  first) and not a question. */
export const bulkAsks = (asks: readonly Wait[]) =>
  asks.filter(
    (wait) => !!askApprove(wait) && askRequest(wait).kind === "permission",
  );

/**
 * "Aprovar os N pedidos": answers each request with its Aprovar, one after the other, as the card's Aprovar does
 * for one. It sets nothing for later requests (the account's "Aprovar tudo" is in Settings → Account). The refs
 * that the room did not take.
 */
export async function approveAsks(
  waits: readonly Wait[],
  fetcher?: (input: string, init?: RequestInit) => Promise<Response>,
) {
  const failed: string[] = [];
  for (const wait of waits) {
    const approve = askApprove(wait);
    if (!approve || !(await answerAsk(wait, approve, fetcher)))
      failed.push(wait.ref);
  }
  return failed;
}
