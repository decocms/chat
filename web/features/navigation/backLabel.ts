import { applicationRoute } from "../app-navigation/router";
import { isSmartInboxId } from "../../../shared/dm";

/** The home's lists of a phone's foot bar (PhoneTabs), and the label of each: the threads list is the bar's Inbox. */
const HOME_TABS = { threads: "Inbox", rooms: "Salas", dms: "DMs" } as const;

/** The name on the phone bar's back slot (Escada, Gui 2026-12-27): where back goes. That is the page before when it
 *  is in the app (`from`, navigation/back.ts), else the parent: a thread's room, the home from a room. */
export function backLabel(input: {
  /** The address of the page before, when it is in the app. */
  from: string | null;
  roomId: string;
  thread: string;
  roomTitle: string;
  /** The home's list that `/` shows on a phone. */
  homeTab: keyof typeof HOME_TABS;
  /** Another room's title, if you have it. */
  title(roomId: string): string | undefined;
  /** A thread's title in this room. */
  threadTitle(thread: string): string | undefined;
  t(pt: string): string;
}): string {
  const { roomId, thread, t } = input;
  const home = () => t(HOME_TABS[input.homeTab]);
  if (!input.from)
    return thread !== "main"
      ? isSmartInboxId(roomId)
        ? t("Inbox")
        : input.roomTitle
      : home();
  const route = applicationRoute(new URL(input.from, "http://x").href);
  if (route.kind === "home") return home();
  if (route.kind !== "room") return t("Voltar");
  const there = route.target.roomId,
    from = route.target.thread || "main";
  if (isSmartInboxId(there)) return t("Inbox");
  if (there !== roomId) return input.title(there) || t("Voltar");
  if (from === "main") return input.roomTitle;
  return input.threadTitle(from) || t("Voltar");
}
