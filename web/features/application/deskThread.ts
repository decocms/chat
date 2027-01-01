import type { MeResult } from "../../../shared/schemas";
import type { Facts } from "../../../shared/state/types";
import type { ApplicationRoute } from "../app-navigation/router";
import type { BrowserApplicationServices } from "./browser";
import type { ApplicationInbox, InboxBinding, InboxSnapshot } from "./inbox";
import type { ApplicationRoomList } from "./shellTypes";
import { inboxRows, inboxTarget } from "./threadInbox";

/** The thread open beside the list: the route's (`?inbox=1`), so Back and Forward follow what you opened. */
export const openThread = (route: ApplicationRoute) =>
  route.kind === "room" && route.target.inbox === true
    ? {
        key: `${route.target.roomId}/${route.target.thread || "main"}`,
        roomId: route.target.roomId,
        thread: route.target.thread || "main",
      }
    : null;
type OpenThread = NonNullable<ReturnType<typeof openThread>>;

/** What you do with the thread open beside the Inbox's list, for one account and opening of the Inbox. */
export function deskActions(
  owner: ApplicationInbox,
  opening: InboxBinding,
  services: BrowserApplicationServices,
  now: () => {
    open: OpenThread | null;
    facts: Facts;
    inbox: InboxSnapshot;
    me: MeResult | null | undefined;
  },
) {
  const current = () => owner.owns(opening);
  /** Closing the thread keeps the Inbox's list in the sidebar. */
  const close = () => {
    if (current() && now().open) services.actions.navigate("/?inbox");
  };
  /** Marked done here: its row leaves the list (ThreadInbox animates it out) and the next thread opens in its place,
   *  or the one above when it was the last (Gimenes: "avança para a próxima thread"; opening it reads it). None left:
   *  `/?inbox`, which opens the smart Inbox (AppShell). The done thread is not a step of Back. */
  const advance = (key: string) => {
    if (!current()) return;
    // The Inbox's rows, in the sidebar's order (one list, newest first): Done opens the next one.
    const { facts, inbox, me } = now();
    const rows = inboxRows(facts, inbox.threads, me),
      at = rows.findIndex((row) => row.key === key);
    const next = at < 0 ? undefined : (rows[at + 1] ?? rows[at - 1]);
    if (next)
      services.actions.navigate({ ...inboxTarget(next), inbox: true }, true);
    else services.actions.navigate("/?inbox", true);
    owner.markDone(opening, key);
  };
  return {
    current,
    close,
    /** The room's header beside the list: open it in full, close it, Done. */
    list: ({ roomId, thread }: OpenThread): ApplicationRoomList => ({
      onroom: () => {
        if (current())
          services.actions.navigate({ roomId, thread, inbox: false });
      },
      onclose: close,
      ondone: (done) => advance(`${roomId}/${done}`),
    }),
  };
}
