// Is a thread "for you"? One rule for the room sidebar's "Pra você" chip (web/features/room-sidebar/inbox.ts) and the
// Inbox (src/book.ts forYouThreads): an open thread where you wrote, where you were mentioned, where your agent wrote (a
// reaction is not taking part, Gimenes #12773), or where something waits on you; in a room's main, a mention, a DM or
// your agent's message. Who a new message notifies (the u<thread> wait, src/book.ts unreadWaits) is a narrower rule:
// unreadWaitTargets. Browser-safe.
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

/** The participation that makes a thread followed, including after a dismissal. */
export function threadReason(
  line: ThreadLine & { mentions?: readonly string[] },
  me: string,
) {
  if (mine(line, me)) return "wrote";
  if (myAgents(line, me)) return "agentWrote";
  if (line.mentions?.includes(me)) return "mentioned";
  return null;
}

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
 *  my agent wrote there (not a reaction). One reading for the sidebar's rows, the room open's `forYou` list and the u wait.
 *  My own agent mentioning me is not a mention. */
export function threadReasons(
  lines: Iterable<ThreadLine & { mentions?: readonly string[] }>,
  me: string,
) {
  const reasons = { wrote: false, agentWrote: false, mentioned: false };
  for (const line of lines) {
    const reason = threadReason(line, me);
    if (reason) reasons[reason] = true;
  }
  return reasons;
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
 *  rows, 1 per conversation (shared/state/facts.ts). */
export const unreadWaitRef = (thread: string) => `u${thread}`;
export const isUnreadWait = (wait: { ref: string }) => wait.ref.startsWith("u");

/** Who gets the conversation's u wait for a new message: the red number, the push and the chime. Only the people
 *  it is addressed to (Viktor, 2026-12-16: "notify me only when I am @mentioned"):
 *  - who it @mentions (`mentions`, the emails its refs name: a mention link or an @handle), also when your own agent
 *    wrote it;
 *  - everyone, when it calls the room (`room`: @room, @sala, @todos; Viktor's exception, whoever wrote it);
 *  - the author of the message it replies to (`repliedTo`: a person's own message, not an agent's);
 *  - in a DM (`dm`), the other person, when a person wrote it.
 *  Taking part in a thread, an older mention there, or your agent's line is not a reason: such a conversation is
 *  still bold and still in the Inbox (forYou), with no number and no push. Never its author for their own message,
 *  nor who looks at the conversation now (`seen`), nor a done thread. A task or a question counts once, when it
 *  arrives (src/book.ts actionUnread), and a reminder goes to its for_who (src/book.ts unreadWaits). */
export function unreadWaitTargets(input: {
  done: boolean;
  /** The new message. */
  last: ThreadLine & { mentions?: readonly string[] };
  people: readonly string[];
  repliedTo?: string | null;
  /** It calls everyone (MessageRefs.room). */
  room?: boolean;
  seen?: Iterable<string>;
  dm?: boolean;
}): string[] {
  if (input.done) return [];
  const seen = new Set(input.seen ?? []);
  const { last } = input;
  const byAgent = isAgentLine(last);
  return input.people.filter(
    (me) =>
      !seen.has(me) &&
      !mine(last, me) &&
      (!!input.room ||
        !!last.mentions?.includes(me) ||
        input.repliedTo === me ||
        (!!input.dm && !byAgent)),
  );
}

/** Who a new message mentions, among the people it notifies (unreadWaitTargets): an @mention of you, by a person or
 *  an agent (your own too), or a reply to your message (Viktor, 2026-12-21: "a mention to me" is exactly these two).
 *  They get the message's m<id> wait, so the thread's row shows the @ (web waits/badge.ts). @room, a DM line and a
 *  reminder notify but are not a mention. */
export function mentionTargets(
  targets: readonly string[],
  input: { mentions?: readonly string[]; repliedTo?: string | null },
): string[] {
  return targets.filter(
    (me) => !!input.mentions?.includes(me) || input.repliedTo === me,
  );
}
