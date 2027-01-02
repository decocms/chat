// @vibe (author "ai") is the room's housekeeper account. This switch says if it posts messages in rooms.
// Off (Dec 2026): the product owner asked to remove the bot, because it talks by itself in the room. Only the line
// that says somebody asked to join the room, the trace of a moved message, an agent's report_issue in the product
// room, the summary of the day in a person's own smart Inbox, and the line that says who archived or restored the
// room for everyone (Gui, thread a84eeb49), still post (VIBE_POSTS_ALWAYS). An explicit dismissal also records the
// person's choice.
// User-scheduled reminders have their own switch. Stale thread nudges require the thread owner to opt in.
// Book.vibeSay is the one writer of @vibe messages.
// The call's own lines (summary, recorder notices, unattributed transcript lines) are not @vibe's: Book.callNote
// writes them with tag "recorder" (shared/call.ts CALL_NOTE_TAG), and this switch does not apply to them.
// Undo: set VIBE_POSTS to true (docs/agents_deliberate_decisions.md, "@vibe posts nothing in rooms").
export const VIBE_POSTS: boolean = false;

/** User-scheduled reminders run independently of automatic housekeeper posts. */
export const VIBE_REMINDERS: boolean = true;

/** Each kind of message that @vibe writes (Book.vibeSay). */
export const VIBE_POST_KINDS = [
  /** "<person> asked to join this room": stays on (VIBE_POSTS_ALWAYS). */
  "join_request",
  /** Who joined the room, whose agent started or stopped listening (shared/presenceLine.ts). */
  "presence",
  /** "@<owner> this thread has been stalled for 3 days" (Book.nudgeStale). */
  "stale_nudge",
  /** An answer epic whose doc is still empty after 10 minutes (Book.nudgeUnanswered). */
  "answer_nudge",
  /** A reminder file's text at its time (Book.fireReminders). */
  "reminder",
  /** An agent's report_issue, echoed in the product room (Book.issuePost): stays on (VIBE_POSTS_ALWAYS). It is a
   *  card (src/reportCard.ts): unread for people, but no push and no agent wakes for it. */
  "issue",
  /** "I marked this thread as done" after the router guessed it (Jev markDone). */
  "done_guess",
  /** A loud line from @vibe (Book.vibePost). */
  "notice",
  /** "<agent> moved a message to <thread>" in the thread it left (Book move_message): stays on (VIBE_POSTS_ALWAYS). */
  "move",
  /** The summary of the day in a person's own smart Inbox (Book.inboxBrief), when they open it: stays on
   *  (VIBE_POSTS_ALWAYS). Only its owner reads that room (Pamela, 2026-12-17). */
  "inbox_brief",
  /** "<person> arquivou a sala" / "restaurou a sala" (Book.roomArchived): stays on (VIBE_POSTS_ALWAYS). */
  "archive",
  /** A person made a choice to stop following a thread (Book.dismissThread). */
  "thread_dismiss",
  /** A broadcast's own thread in its sender's smart Inbox and its grouped replies (Book.broadcastKick,
   *  Book.broadcastReplied): stays on (VIBE_POSTS_ALWAYS). Only its owner reads that room. */
  "broadcast",
  /** "Liberar conversa": a debate of agents opened or ended in a thread (Book.debateOpen, Book.debateEnded): stays on
   *  (VIBE_POSTS_ALWAYS). A person's choice, as a dismissal. */
  "debate",
] as const;
export type VibePost = (typeof VIBE_POST_KINDS)[number];

/** The kinds that post also while VIBE_POSTS is false. */
export const VIBE_POSTS_ALWAYS: ReadonlySet<VibePost> = new Set<VibePost>([
  "join_request",
  "move",
  "inbox_brief",
  "archive",
  "thread_dismiss",
  "broadcast",
  "issue",
  "debate",
]);

/** Can @vibe post this kind now? The two switches are independent. */
export const vibeMayPost = (
  kind: VibePost,
  on: boolean = VIBE_POSTS,
  reminders: boolean = VIBE_REMINDERS,
  staleNudgeOptIn = false,
  verboseCloseOptIn = false,
) =>
  kind === "reminder"
    ? reminders
    : kind === "stale_nudge"
      ? staleNudgeOptIn
      : on ||
        (kind === "done_guess" && verboseCloseOptIn) ||
        VIBE_POSTS_ALWAYS.has(kind);

/** What save_reminder and list_reminders tell the agent while reminders do not post. */
export const REMINDERS_PAUSED_NOTE =
  "Room reminders are paused: deco.chat saves them, but they do not post in the room or wake anyone until they are turned back on. Tell your human that this reminder will not run for now.";
