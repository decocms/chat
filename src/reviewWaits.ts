/** A task in review waits on its owner (a t<task> wait). A ✓ on it in the Inbox, or marking the room read, deletes the
 *  wait, but the room writes the waits of every task in review again on each board change (Book.epicsChanged), so a
 *  cleared review came back, as new, whenever an agent moved a task (Valls, 2/12). The room keeps the ✓s
 *  (`${task}|${email}`) while the task is still in review; once it leaves review the ✓ is forgotten, so a later round
 *  of review waits again. */
export const reviewKey = (task: string, email: string) => `${task}|${email}`;

export function reviewWaits<R extends { task: string; owner: string }>(
  review: readonly R[],
  dismissed: readonly string[],
) {
  const now = new Set(review.map((row) => reviewKey(row.task, row.owner)));
  const kept = [...new Set(dismissed)].filter((key) => now.has(key));
  const cleared = new Set(kept);
  return {
    /** The tasks in review that get a wait row. */
    rows: review.filter((row) => !cleared.has(reviewKey(row.task, row.owner))),
    /** The ✓s still worth keeping (their task is still in review). */
    dismissed: kept,
  };
}

/** The ✓s after a person cleared some of their tasks in review (`tasks` null: all of theirs in the room). */
export function dismissReviews<R extends { task: string; owner: string }>(
  review: readonly R[],
  dismissed: readonly string[],
  email: string,
  tasks: readonly string[] | null,
) {
  const picked = review
    .filter((row) => row.owner === email && (!tasks || tasks.includes(row.task)))
    .map((row) => reviewKey(row.task, row.owner));
  return reviewWaits(review, [...dismissed, ...picked]).dismissed;
}
