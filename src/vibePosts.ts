// @vibe (author "ai") is the room's housekeeper account. This switch says if it posts messages in rooms.
// Off (Dec 2026): the product owner asked to remove the bot, because it talks by itself in the room. Only the line
// that says somebody asked to join the room still posts (VIBE_POSTS_ALWAYS). Book.vibeSay is the one writer of @vibe
// messages; the sweeps that only post (reminders, stale and answer nudges, presence lines) do not run while it is off.
// Undo: set VIBE_POSTS to true (docs/agents_deliberate_decisions.md, "@vibe posts nothing in rooms").
export const VIBE_POSTS: boolean = false;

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
  /** A recorded call's summary and link (Book.callRecorded). */
  "call_summary",
  /** A live transcript line whose speaker is not one person of the call (Book.callTranscript). */
  "call_transcript",
  /** The recorder's "recording for N min" and "recording failed" lines. */
  "call_notice",
  /** A loud line from @vibe (Book.vibePost). */
  "notice",
] as const;
export type VibePost = (typeof VIBE_POST_KINDS)[number];

/** The kinds that post also while VIBE_POSTS is false. */
export const VIBE_POSTS_ALWAYS: ReadonlySet<VibePost> = new Set<VibePost>([
  "join_request",
]);

/** Can @vibe post this kind now? `on` is the switch (a test sets it on a Book). */
export const vibeMayPost = (kind: VibePost, on: boolean = VIBE_POSTS) =>
  on || VIBE_POSTS_ALWAYS.has(kind);

/** What save_reminder and list_reminders tell the agent while reminders do not post. */
export const REMINDERS_PAUSED_NOTE =
  "Room reminders are paused: deco.chat saves them, but they do not post in the room or wake anyone until they are turned back on. Tell your human that this reminder will not run for now.";
