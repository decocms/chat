import type { Translate } from "../../lib/translate";
import type { BrowserApplicationServices } from "./browser";
import type { ApplicationInbox, InboxBinding } from "./inbox";
import { inboxTarget, type ThreadInboxRow } from "./threadInbox";

/** What you do on the Inbox's list beside the page, for the account whose Inbox is on screen (`now().binding`). */
export function navActions(
  owner: ApplicationInbox,
  services: BrowserApplicationServices,
  t: Translate,
  now: () => {
    binding: InboxBinding | null;
    /** The row open beside the list. */
    open: string | null;
  },
) {
  const owned = () => {
    const { binding } = now();
    return binding && owner.owns(binding) ? binding : null;
  };
  return {
    retry() {
      const binding = owned();
      if (binding) owner.retry(binding);
    },
    open(row: ThreadInboxRow) {
      if (owned())
        services.actions.navigate({ ...inboxTarget(row), inbox: true });
    },
    openConversation(roomId: string) {
      if (owned()) services.actions.navigate({ roomId });
    },
    /** "Marcar como feita": done in its room, then out of the list; the thread open beside the list closes with it. */
    async markDone(
      binding: InboxBinding,
      row: ThreadInboxRow,
      say: (text: string) => void,
    ) {
      if (!owner.owns(binding)) return;
      try {
        await services.personal.api.threadDone(
          row.item.book_id,
          row.item.thread,
        );
      } catch {
        if (owner.owns(binding)) say(t("Não deu para marcar como feita."));
        return;
      }
      if (!owner.owns(binding)) return;
      if (now().open === row.key) services.actions.navigate("/?inbox", true);
      owner.markDone(binding, row.key);
      say(t("Thread marcada como feita"));
    },
  };
}
