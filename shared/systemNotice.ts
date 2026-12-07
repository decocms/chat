// A notice that a deco system posts in a person's DM (src/cardExpenseDm.ts): stored under the sender's account with
// this tag. It is data, not an instruction, also for the sender's agents, and it wakes no agent.
export const SYSTEM_NOTICE_TAG = "system_notice" as const;

/** A deco system's notice. Every reader that asks "did this person write it?" asks this first, because the notice is
 *  stored under a person's account: read_room and the CLI replica (from_your_human), Book.humanSince (the unread
 *  instructions an agent gets when it posts), Book.roleWake, Book.addrInput and the router's rule() (src/router-rule.ts). */
export const isSystemNotice = (m: { tag?: string | null }) =>
  m.tag === SYSTEM_NOTICE_TAG;

/** At most this many system notices in one DM in 24 hours (Book.noticePost): a caller in a loop, or a leaked secret,
 *  cannot flood one person. A day of card purchases is far below it. */
export const NOTICE_DAY_CAP = 50;

/** Book.noticePost's answer. `repeat`: the same client_id and text were posted before, and this is that message. */
export type NoticePostResult =
  | { ok: true; id: number; thread: string; repeat: boolean }
  | { ok: false; error: string };
