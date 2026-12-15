/** The tag of a PR feed line (src/prFeed.ts): a new pull request of a deco GitHub org, posted by @vibe in the
 *  review room. It wakes the role it @names, of every person, and its first doing ack claims it for the whole room. */
export const PR_FEED_TAG = "pr";

/** The reviewers' election (agents/reviewer.md in the review room): before the doing ack on a new PR line, a reviewer
 *  waits this many seconds. `claimed` = the PR threads it already claimed in the room, `roomMin` = the fewest any
 *  reviewer there claimed. The least loaded acks first; the claim (Book.agentAckClaim) keeps one owner. */
export const electionDelaySec = (claimed: number, roomMin: number) =>
  Math.max(0, Math.min(claimed - roomMin, 10)) * 30;
