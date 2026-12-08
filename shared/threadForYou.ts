// Is a thread "for you"? One rule for the room sidebar's "Pra você" chip (web/features/room-sidebar/inbox.ts) and for
// the server's u<thread> wait (src/book.ts unreadWaits), "unread for you" (Gimenes): an open thread where you wrote,
// where you were mentioned, where your agent wrote or reacted, or where something waits on you; in a room's main, a
// mention, a DM or your agent's message. Browser-safe.
import { mentionTags } from "./refs";
import { mentionLinks } from "./inline/mention";
import { WEBHOOK_KIND } from "./webhookBot";

/** A thread's message as the rule reads it. */
export type ThreadLine = {
  author: string;
  kind?: string | null;
  reactions?: Readonly<Record<string, readonly string[]>> | null;
};

const isAgentLine = (line: ThreadLine) =>
  line.kind === "agent" || line.author === "ai";
/** I wrote it (a person's message). */
export const mine = (line: ThreadLine, me: string) =>
  line.author === me && !isAgentLine(line);
/** My agent wrote it. */
export const myAgents = (line: ThreadLine, me: string) =>
  line.author === me && isAgentLine(line);
/** My agent reacted to it. */
export const myAgentReacted = (line: ThreadLine, me: string) =>
  Object.values(line.reactions ?? {}).some((who) =>
    who.includes(`${me}#agent`),
  );

/** A message that makes its conversation unread (bold) for `me`: not your own words, not a quiet line, a card (a
 *  poll, an app's line; not a webhook's), an issue, call or presence line, a deleted one, a reminder for someone else or someone else's private
 *  line. An agent's line counts, your own Claude's too. The one rule of the room (src/book.ts unreadThreads) and the
 *  replica (shared/replica/reduce.ts). */
export function unreadLine(
  message: ThreadLine & {
    quiet?: boolean | null;
    for_who?: string | null;
    card?: string | null;
    agent_kind?: string | null;
    tag?: string | null;
    deleted?: number | null;
    private_to?: string | null;
  },
  me: string,
) {
  if (message.author === me && !message.kind) return false;
  return (
    !message.quiet &&
    // A webhook's card (a link to the order) is its news, unlike a poll; the hook's notify level is its gate.
    (!message.card || message.agent_kind === WEBHOOK_KIND) &&
    !message.deleted &&
    message.tag !== "issue" &&
    message.tag !== "call" &&
    message.tag !== "presence" &&
    (!message.for_who || message.for_who === me) &&
    (!message.private_to || message.private_to === me)
  );
}

/** Does this text @mention me (my @handle, or my email's local part)? Only for a message stored before refs. */
export function mentionsMe(text: string, me: string, handle?: string) {
  const names = new Set(
    [handle, me.split("@")[0]].filter(Boolean).map((x) => x!.toLowerCase()),
  );
  for (const tag of mentionTags(text))
    if (names.has(tag.toLowerCase())) return true;
  return false;
}
/** Does this message mention me? Who its refs name (as the server resolved them); with no refs stored (every message
 *  since mentions are links), a person link to my uid (`[@label](…/u/<uid>)`, whatever its label: Gimenes #9477), or
 *  an older message's @tags. */
export const mentionedIn = (
  message: {
    text?: string | null;
    refs?: { people: readonly { email: string }[] } | null;
  },
  me: string,
  handle?: string,
  uid?: string,
  origin?: string,
) => {
  if (message.refs)
    return message.refs.people.some((person) => person.email === me);
  const text = message.text ?? ""; // raw-text: only its mention links and @tags are read (stored text, as the room's)
  if (
    uid &&
    mentionLinks(text, origin).some(
      (link) => link.kind === "person" && link.id === uid,
    )
  )
    return true;
  return mentionsMe(text, me, handle);
};

/** Why a thread is for `me`, from its lines (each with the emails it mentions): I wrote there, I was mentioned there,
 *  my agent wrote or reacted there. One reading for the sidebar's rows, the room open's `forYou` list and the u wait.
 *  My own agent mentioning me is not a mention. */
export function threadReasons(
  lines: Iterable<ThreadLine & { mentions?: readonly string[] }>,
  me: string,
) {
  let wrote = false,
    agentWrote = false,
    mentioned = false;
  for (const line of lines) {
    if (mine(line, me)) wrote = true;
    else if (myAgents(line, me)) agentWrote = true;
    else if (line.mentions?.includes(me)) mentioned = true;
    if (myAgentReacted(line, me)) agentWrote = true;
  }
  return { wrote, mentioned, agentWrote };
}

/** The For-you rule. Done threads are never for you (they are only in Done). */
export function forYou(row: {
  done: boolean;
  wrote: boolean;
  mentioned: boolean;
  agentWrote: boolean;
  need: boolean;
}) {
  return (
    !row.done && (row.wrote || row.mentioned || row.agentWrote || row.need)
  );
}

/** The u<thread> wait's ref: one per conversation (a thread, or a room's main) and person, whatever the number of new
 *  messages. It is the one "unread for you" row (Gimenes, 04/12: notification = unread): the red number counts these
 *  rows, 1 per conversation (shared/needsYou.ts). */
export const unreadWaitRef = (thread: string) => `u${thread}`;
export const isUnreadWait = (wait: { ref: string }) => wait.ref.startsWith("u");

/** Who gets the conversation's u wait for a new message (the last of `lines`):
 *  - in a thread: the `people` the thread is for (forYou, from its messages and `mentions`, the emails each message's
 *    refs name), and the owner of the agent that wrote it;
 *  - in the room's main: who the message mentions, the owner of the agent that wrote it, and in a DM (`dm`) the other
 *    person, when a person wrote it. Other main messages are bold only, never a number.
 *  Never its author for their own message, nor who is looking at the conversation now (`seen`). `need` is not a reason
 *  here: a task or a question counts once, when it arrives (src/book.ts actionUnread). */
export function unreadWaitTargets(input: {
  thread: string;
  done: boolean;
  author: string;
  people: readonly string[];
  lines: readonly (ThreadLine & { mentions?: readonly string[] })[];
  seen?: Iterable<string>;
  dm?: boolean;
}): string[] {
  if (input.done) return [];
  const seen = new Set(input.seen ?? []);
  const last = input.lines.at(-1);
  if (!last) return [];
  const byAgent = isAgentLine(last);
  return input.people.filter((me) => {
    if (seen.has(me)) return false;
    // Your agent wrote it: for you, wherever it is.
    if (myAgents(last, me)) return true;
    if (me === input.author) return false;
    if (input.thread === "main")
      return (
        !!last.mentions?.includes(me) ||
        (!!input.dm && !byAgent && last.author !== "ai")
      );
    return forYou({
      ...threadReasons(input.lines, me),
      done: false,
      need: false,
    });
  });
}
