import { isSmartInboxId } from "../../../shared/dm";
import { isThreadWait, urgentThreadWait } from "../../../shared/threadWait";
import { claudeWait, type Wait } from "../home/model";
import type { homeText } from "../home/copy";

/** What you do with each kind of wait, in the approved mock's order (one button per row says it): reply to people
 *  (asks, answers to what you asked, unread conversations), approve what your agent asks, review tasks, do what a
 *  broadcast asks (c, shared/broadcast.ts), decide on a thread that is ready to close or stood still. */
const ACTIONS = [
  { label: "waitsReply", has: (wait) => /^[mru]/.test(wait.ref) },
  { label: "waitsApprove", has: claudeWait },
  { label: "waitsReview", has: (wait) => wait.ref.startsWith("t") },
  { label: "waitsDo", has: (wait) => wait.ref.startsWith("c") },
  { label: "waitsDecide", has: isThreadWait },
] as const satisfies readonly {
  label: Parameters<typeof homeText>[1];
  has: (wait: Wait) => boolean;
}[];

/** What waits for you in your other rooms, by what you do about it, the newest first. From /api/me's waits: no read
 *  of its own. An unread thread that already has a wait is listed once, under that wait.
 *  ponytail: /api/me sends at most 60 waits (the unread ones last), so this list stops there too. */
export function waitsByAction(waits: readonly Wait[]) {
  const here = waits.filter(
    (wait) =>
      !isSmartInboxId(wait.book_id) &&
      (!isThreadWait(wait) || urgentThreadWait(wait)),
  );
  const place = (wait: Wait) => `${wait.book_id}\n${wait.thread}`;
  const asked = new Set(
    here.filter((wait) => !wait.ref.startsWith("u")).map(place),
  );
  return ACTIONS.map(({ label, has }) => ({
    label,
    waits: here
      .filter(
        (wait) =>
          has(wait) && !(wait.ref.startsWith("u") && asked.has(place(wait))),
      )
      .sort((a, b) => b.ts - a.ts),
  })).filter((group) => group.waits.length);
}
