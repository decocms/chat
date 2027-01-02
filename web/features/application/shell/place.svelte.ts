import type { MeResult } from "../../../../shared/schemas";
import { isSmartInboxId } from "../../../../shared/dm";
import { listRoom, type ApplicationRoute } from "../../app-navigation/router";
import { isConversationRoom } from "../../home/model";
import type { ApplicationState } from "../types";
import type { ShellAccount } from "./account.svelte";

const smart = (route: ApplicationRoute) =>
  route.kind === "room" && isSmartInboxId(route.target.roomId);
/** A DM, a group or the smart Inbox: a computer draws it in the home's frame, beside the sidebar's Conversas | DMs. */
export const inHomeFrame = (route: ApplicationRoute, me: MeResult | null) =>
  route.kind === "room" &&
  (smart(route) || isConversationRoom(me, route.target.roomId));

/**
 * Where you are, as the app's frame needs it. Each answer is a plain value, so what reads it runs again only when the
 * answer changes, not at each event of the app or of the account.
 */
export class ShellPlace {
  #app: () => ApplicationState;
  #account: ShellAccount;
  #phone: () => boolean;
  constructor(
    app: () => ApplicationState,
    account: ShellAccount,
    phone: () => boolean,
  ) {
    this.#app = app;
    this.#account = account;
    this.#phone = phone;
  }
  #route = $derived.by(() => this.#app().route);
  readonly denied = $derived.by(() => this.#app().sessionDenied);
  /** The same, asked again at each event of the app (a move, a pane): for what reads the server again then. */
  readonly deniedNow = () => this.#app().sessionDenied;
  /** The services run: before that, nothing can be asked. */
  readonly running = $derived.by(
    () => this.#app().lifecycle === "started" && !this.denied,
  );
  readonly kind = $derived.by(() => this.#route.kind);
  readonly roomId = $derived.by(() =>
    this.#route.kind === "room" ? this.#route.target.roomId : null,
  );
  /** `/?inbox`. */
  readonly askedInbox = $derived.by(
    () => this.#route.kind === "home" && !!this.#route.inbox,
  );
  /** A room the Inbox opened (`/b/:id?…&inbox=1`) on a computer: drawn at the Inbox's right, the list staying put
   *  (HomeDesk), as a DM is drawn beside the DM list. A phone shows the room alone, as before. */
  readonly listRoute = $derived.by(
    () => listRoom(this.#route) && !this.#phone(),
  );
  /** The rooms that are drawn as rooms (the room's own frame and sidebar), not inside the Home. */
  readonly roomPage = $derived.by(
    () => this.kind === "room" && !this.listRoute,
  );
  /** `/?inbox`, and `/` on a desktop: the home shows your Inbox for all rooms (HomeInbox; Gimenes #3967). On a desktop,
   *  only someone with no rooms yet keeps the Home, for its first-room and connect-agent steps. A phone keeps its list
   *  of conversations at `/`. */
  readonly homeInbox = $derived.by(
    () =>
      this.listRoute ||
      this.askedInbox ||
      (this.kind === "home" && !this.#phone() && this.#account.hasRooms),
  );
  /** A phone's `/`: the list of conversations with the Inbox's tabs as chips over it (HomePanel). The page holds the
   *  Inbox open for their counts, as the desktop Home does; no Inbox sheet opens over it. */
  readonly phoneHome = $derived.by(
    () => this.kind === "home" && this.#phone() && !this.homeInbox,
  );
  readonly settings = $derived.by(() => this.kind === "settings");
  /** Home and settings share one frame: the rail, a sidebar (your DMs, or the settings' sections) and the page. */
  readonly paged = $derived.by(
    () => this.kind === "home" || this.settings || this.listRoute,
  );
  #conversation = $derived.by(() => inHomeFrame(this.#route, this.#account.me));
  /** A DM is drawn in the home's layout on a computer: the same DM list (one instance) at its left, the conversation
   *  where the Inbox was. Inbox ↔ DM and DM ↔ DM swap only the right side (Gimenes: the avatars refreshed). A group
   *  conversation is drawn the same way (Thales, PR 1094 follow-up). */
  readonly dmRoute = $derived.by(() => this.roomPage && this.#conversation);
  readonly framed = $derived.by(() => this.paged || this.dmRoute);
  /** The page is one that lists the Inbox's threads on a computer: Conversas beside the smart Inbox and the DMs. */
  readonly smartFramed = $derived.by(
    () => !this.#phone() && this.#conversation,
  );
  /** The smart Inbox's room on a computer: the sidebar's list keeps its keys (HomeDesk's on the list page). */
  readonly smartDesk = $derived.by(() => !this.#phone() && smart(this.#route));
  /** The smart Inbox's room, its main thread: in one of its threads the foot bar is the thread's (RoomHeader, A, Gimenes
   *  df22340d msg 2985), not the tabs. */
  readonly smartMain = $derived.by(
    () =>
      this.#route.kind === "room" &&
      smart(this.#route) &&
      (this.#route.target.thread ?? "main") === "main",
  );
  /** A computer's `/` and `/?inbox` with no thread open. */
  readonly deskLanding = $derived.by(
    () => this.homeInbox && this.kind === "home" && !this.#phone(),
  );
  /** The list that opened this page stays Pra você when DMs was picked: a thread that it opened, and `/?inbox`. */
  readonly keepsList = $derived.by(() => this.listRoute || this.askedInbox);
  /** The room that the settings were opened from. */
  readonly settingsRoom = $derived.by(() =>
    this.settings ? new URL(this.#app().href).searchParams.get("room") : null,
  );
}
