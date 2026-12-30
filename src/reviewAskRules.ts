// "Pedido de ok" (Pamela, deco.chat thread 3bf05c29, m7324–m7334): a task of a person in review waits on them only
// while an agent's message asks for their ok about it (its ask: a post with choices, or the delivery with done: true).
// The room keeps that message on the task (tasks.review_msg). The chip over the composer, the Inbox, the brief and the
// digest go to it. Each task has its own ask; a newer ask about the same task replaces the older one. A message of the
// owner in the thread answers an ask: the task leaves review. Pure rules here; src/book.ts reads and writes the rows.

/** An agent's posts in a thread up to this long after it put a task there in review are its handoff (the line that
 *  says what to review), never a sign that the next step is its own again (Book.reviewTakenBack). A task that an agent
 *  put in review and that has no ask after this time goes back to doing (reviewGhost). */
export const REVIEW_HANDOFF_MS = 3 * 60_000;

/** A task in review with an owner, as the rules read it. */
export type ReviewRow = {
  id: string;
  title: string;
  /** The email of the agent's human that put it in review; null = a person chose review (or an older row). */
  review_by: string | null;
  review_ts: number | null;
  /** The message that asks for the ok; null = none yet. */
  review_msg: number | null;
  /** The text of that message, when it has one (to find the same task in a newer ask). */
  ask_text?: string | null;
};

/** A post that asks for an ok: choices (not the hook's own ⏸/❓ question to its human), or a delivery. */
export const isReviewAsk = (post: {
  choices: boolean;
  done: boolean;
  hookAsk: boolean;
}) => (post.choices && !post.hookAsk) || post.done;

const URL_RE = /https?:\/\/[^\s<>()[\]"'`]+[^\s<>()[\]"'`.,;:!?]/g;
const urls = (text: string | null | undefined) =>
  new Set((text ?? "").match(URL_RE) ?? []);
const norm = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The task a new ask of an agent is about, among that agent's tasks in review in the thread:
 *  1. the task the post names (post's task_id);
 *  2. else a task with no ask yet (the newest that went into review): the ask that follows a review;
 *  3. else the only one;
 *  4. else the one whose title the text says, or whose current ask has a link that the text repeats (the same pull
 *     request);
 *  else none: the ask is about something else, and every task keeps its own ask. */
export function askTarget(
  tasks: readonly ReviewRow[],
  post: { text: string; task?: string | null },
): string | null {
  if (post.task) return tasks.find((t) => t.id === post.task)?.id ?? null;
  const unbound = tasks
    .filter((t) => t.review_msg === null)
    .sort((a, b) => (b.review_ts ?? 0) - (a.review_ts ?? 0));
  if (unbound[0]) return unbound[0].id;
  if (tasks.length === 1) return tasks[0]!.id;
  const text = norm(post.text); // raw-text: a task title said in the post, compared as words
  const titled = tasks.filter(
    (t) => t.title.trim().length >= 4 && text.includes(norm(t.title.trim())),
  );
  if (titled.length === 1) return titled[0]!.id;
  const links = urls(post.text); // raw-text: the links of the post, the same pull request
  const linked = tasks.filter((t) =>
    [...urls(t.ask_text)].some((url) => links.has(url)),
  );
  return linked.length === 1 ? linked[0]!.id : null;
}

/** The ask a task gets when an agent puts it in review: the message it names (set_task_status message_id), else the
 *  agent's newest ask in the thread that no other task in review holds, that the owner did not answer with a reply,
 *  and that is newer than the owner's last message there. None: the next ask of the agent is the one. */
export function askOnReview(input: {
  named?: number | null;
  /** The agent's asks in the thread, any order. */
  asks: readonly { id: number; replied: boolean }[];
  /** Asks that other tasks in review hold. */
  held: ReadonlySet<number>;
  /** The owner's newest message in the thread (0: none). */
  ownerLast: number;
}): number | null {
  if (input.named) return input.named;
  const open = input.asks
    .filter(
      (a) => !a.replied && !input.held.has(a.id) && a.id > input.ownerLast,
    )
    .sort((a, b) => b.id - a.id);
  return open[0]?.id ?? null;
}

/** The tasks a message of their owner in the thread answers, without guessing (Pamela, m7341). A reply to an ask
 *  answers that ask's tasks (a choice is a reply too). A loose message (no reply, or a reply to a post of the agent
 *  that asks) answers the ask only when it is the one waiting in the thread. With two or more waiting, the room
 *  answers none: one message can settle several, and the agent that reads it moves the tasks it settled
 *  (shared/agentRules.ts). Until then each ask keeps showing in the chip, so nothing is lost. A reply to anything else
 *  (another person) answers none. Only asks older than the message count. */
export function answeredBy(
  pending: readonly Pick<ReviewRow, "id" | "review_msg" | "review_by">[],
  reply: {
    id: number;
    reply_to?: number | null;
    replyToAuthor?: string | null;
  },
): string[] {
  const asked = pending.filter(
    (t): t is typeof t & { review_msg: number } =>
      t.review_msg !== null && t.review_msg < reply.id,
  );
  if (!asked.length) return [];
  if (reply.reply_to) {
    const direct = asked.filter((t) => t.review_msg === reply.reply_to);
    if (direct.length) return direct.map((t) => t.id);
  }
  const asks = new Set(asked.map((t) => t.review_msg));
  if (asks.size !== 1) return [];
  if (
    reply.reply_to &&
    !asked.some(
      (t) =>
        !!t.review_by &&
        t.review_by.toLowerCase() === reply.replyToAuthor?.toLowerCase(),
    )
  )
    return [];
  return asked.map((t) => t.id);
}

/** The words of an approving choice ("Aprovar", "Pode mergear", "Ok", "Approve", "LGTM"…). */
const APPROVE =
  /^(aprov|pode\b|ok\b|okay\b|sim\b|manda\b|segue\b|lgtm\b|approve|yes\b|go ahead|ship\b|merge)/i;

/** The owner picked the approving choice of the ask (a reply to it whose text is that choice): the task is done, as
 *  "Aprovar" did on the task before. Any other answer gives the next step back to the agent (doing). */
export function approves(
  choices: readonly string[] | null,
  reply: { text: string; reply_to?: number | null },
  askId: number,
): boolean {
  if (reply.reply_to !== askId || !choices?.length) return false;
  const text = reply.text.trim(); // raw-text: a choice click posts the choice as it is
  return choices.some((c) => c.trim() === text) && APPROVE.test(text);
}

/** The options of a stored message's choices (messages.choices, JSON {options, multi}); null when none. */
export function choiceOptions(raw: string | null | undefined): string[] | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    const options =
      v && typeof v === "object" && "options" in v
        ? (v as { options: unknown }).options
        : null;
    return Array.isArray(options)
      ? options.filter((o): o is string => typeof o === "string")
      : null;
  } catch {
    return null;
  }
}

/** An agent put the task in review and no ask came within the handoff: nobody has a decision to make. */
export const reviewGhost = (
  t: Pick<ReviewRow, "review_by" | "review_ts" | "review_msg">,
  now: number,
) =>
  !!t.review_by &&
  t.review_msg === null &&
  t.review_ts !== null &&
  t.review_ts < now - REVIEW_HANDOFF_MS;

/** A task in review waits on its owner (a t wait) only with an ask, or when a person chose review (no agent). */
export const reviewAsking = (t: Pick<ReviewRow, "review_by" | "review_msg">) =>
  !t.review_by || t.review_msg !== null;
