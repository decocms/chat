import type { InboxSnapshot } from "../../application/inbox";
import type { BrowserApplicationServices } from "../../application/browser";

type Facts = BrowserApplicationServices["personal"]["facts"]["current"];

/** The threads that the list's pages have. */
export const listedThreads = (list: InboxSnapshot): ReadonlySet<string> =>
  new Set(list.threads.map((row) => row.thread));
/** The threads of a room dismissed as drawn: a dismissal a moment ago, from any list, too. */
export const dismissedThreads = (
  facts: Facts,
  roomId: string,
): ReadonlySet<string> =>
  new Set(
    [...facts.conversations.values()]
      .filter((one) => one.room === roomId && one.dismissed)
      .map((one) => one.thread),
  );
