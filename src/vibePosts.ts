// @vibe (author "ai") is the room's housekeeper account. This switch says if it posts messages in rooms.
// Off (Dec 2026): the product owner asked to remove the bot, because it talks by itself in the room. Only the line
// that says somebody asked to join the room, and the trace of a moved message, still post (VIBE_POSTS_ALWAYS).
// User-scheduled reminders have their own switch. Stale thread nudges can run in rooms in the pilot.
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
  /** An agent's report_issue, echoed in the product room (Book.issuePost). */
  "issue",
  /** "I marked this thread as done" after the router guessed it (Jev markDone). */
  "done_guess",
  /** A loud line from @vibe (Book.vibePost). */
  "notice",
  /** "<agent> moved a message to <thread>" in the thread it left (Book move_message): stays on (VIBE_POSTS_ALWAYS). */
  "move",
] as const;
export type VibePost = (typeof VIBE_POST_KINDS)[number];

/** The kinds that post also while VIBE_POSTS is false. */
export const VIBE_POSTS_ALWAYS: ReadonlySet<VibePost> = new Set<VibePost>([
  "join_request",
  "move",
]);

/** Can @vibe post this kind now? The two switches are independent. */
export const vibeMayPost = (
  kind: VibePost,
  on: boolean = VIBE_POSTS,
  reminders: boolean = VIBE_REMINDERS,
  staleNudgePilot = false,
) =>
  kind === "reminder"
    ? reminders
    : on ||
      VIBE_POSTS_ALWAYS.has(kind) ||
      (kind === "stale_nudge" && staleNudgePilot);

/** The pilot accepts exact room IDs. An empty list selects no rooms. */
export const staleNudgeRoom = (
  rooms: string | undefined,
  roomId: string | null | undefined,
) =>
  !!roomId &&
  (rooms?.split(",").some((room) => room.trim() === roomId) ?? false);

/** What save_reminder and list_reminders tell the agent while reminders do not post. */
export const REMINDERS_PAUSED_NOTE =
  "Room reminders are paused: deco.chat saves them, but they do not post in the room or wake anyone until they are turned back on. Tell your human that this reminder will not run for now.";
