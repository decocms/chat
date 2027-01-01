import { INBOX_PILLS, type InboxPill } from "../list-pills/model";

/** The side that a list comes in from: from the right going to a pill on the right, else the left. */
const sideOf = (from: InboxPill, to: InboxPill) =>
  INBOX_PILLS.indexOf(to) > INBOX_PILLS.indexOf(from) ? "right" : "left";

/** Where the list comes in from when the pill changes; null on the first draw. */
export class PaneSide {
  enter = $state<"left" | "right" | null>(null);
  constructor(mode: () => InboxPill) {
    let shown: InboxPill | null = null;
    $effect.pre(() => {
      const next = mode();
      if (shown && shown !== next) this.enter = sideOf(shown, next);
      shown = next;
    });
  }
}
