import type { Room } from "../../../../shared/room";
import { badge, readPoint, threadBold } from "../../../../shared/state/select";
import type { ChatActions, ChatBridge } from "../../../app/chatTypes";
import type { SidebarBridge } from "../../../app/sidebar";
import type { BrowserApplicationServices } from "../../application/browser";
import { INBOX_PAGE } from "../../application/inbox";
import { chatDateTime, chatTime } from "../../chat/time";
import { roomAvatarVersion, roomName } from "../../room-scope/model";
import { rowAgo } from "../../room-sidebar/inbox";

/** What the phone's pictures of a room (ThreadsPreview, KeptThread) know and do. They are to look at only: no socket,
 *  and a press does nothing. */
type Services = Pick<
  BrowserApplicationServices,
  "language" | "locale" | "personal" | "t"
>;
type Facts = Services["personal"]["facts"]["current"];
const none = () => {};
export const notConnected = () =>
  Promise.resolve({ ok: false as const, error: "disconnected" });

const people = (services: Services, room: () => Room) => {
  const me = () => services.personal.state.current.me ?? null;
  return {
    name: (email: string) => roomName(room(), me(), email),
    avatarVersion: (email: string) => roomAvatarVersion(room(), me(), email),
    ago: (ts: number) => rowAgo(ts, Date.now(), services.t("agora")),
  };
};
/** For the chat of a kept thread. */
export const chatBridge = (
  services: Services,
  room: () => Room,
): ChatBridge => {
  const { locale } = services;
  return {
    ...people(services, room),
    t: (text, vars) => services.t(text, vars),
    locale,
    hhmm: (ts) => chatTime(locale, ts),
    dateTime: (ts) => chatDateTime(locale, ts),
    waiting: () => false,
  };
};
export const CHAT_ACTIONS: ChatActions = {
  request: notConnected,
  draftReply: none,
  reply: none,
  navigate: none,
  openFile: none,
};
/** For the threads list. */
export const listBridge = (
  services: Services,
  room: () => Room,
): SidebarBridge => {
  const { facts, state } = services.personal;
  const me = () => state.current.me;
  return {
    ...people(services, room),
    t: services.t,
    epicBusy: () => null,
    waitsIn: (thread) =>
      (me()?.waits ?? []).filter(
        (wait) => wait.book_id === room().id && wait.thread === thread,
      ),
    readPoint: () => readPoint(facts.current, room().id, "main"),
    needsYouIn: (thread) => badge(facts.current, { room: room().id, thread }),
    boldIn: (thread) => {
      const one = facts.current.conversations.get(`${room().id}/${thread}`);
      return !!one && threadBold(one);
    },
    notificationLevel: () => me()?.notification_level ?? "mentions",
  };
};
/** "Pra você" as the room's list is before its first read (RoomScene). */
export const firstScope = (facts: Facts, room: string) => ({
  ids: new Set<string>(),
  complete: false,
  previewLimit: INBOX_PAGE,
  loading: true,
  paging: false,
  dismissed: new Set(
    [...facts.conversations.values()]
      .filter((one) => one.room === room && one.dismissed)
      .map((one) => one.thread),
  ),
});
