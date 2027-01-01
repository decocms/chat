import { untrack } from "svelte";
import { MOBILE_QUERY } from "../../../lib/breakpoints";
import type { ApplicationRoute } from "../../app-navigation/router";
import { createApplicationInbox } from "../../application/inbox";
import { callHub } from "../../call/hub";
import { isConversationRoom } from "../../home/model";
import { createRoomLayoutBrowser } from "../../room-layout/browser";
import { createRoomLayout } from "../../room-layout/controller";
import { createRoomScopeBrowser } from "../../room-scope/browser";
import { createRoomScope } from "../../room-scope/controller";
import type { RoomScope } from "../../room-scope/types";
import { isSmartInboxId } from "../../../../shared/dm";
import type { RoomSceneProps, SceneRead } from "./types";
import { createRoomViews } from "./views";

/** Opened from the Home's list (`?inbox=1`) on a computer: drawn beside the list as a DM is (no room sidebar; its doc
 *  and bar as in the room, Gimenes #12622), with the list's header (the room, the thread as a link to it in the room, ✕)
 *  and its Done moving the list on. */
export const fromList = (route: ApplicationRoute) =>
  route.kind === "room" && route.target.inbox === true;

/**
 * Opens a room for as long as its page is up: its layout, its data, its own "Pra você" list, its call and the code of
 * its panes. `close` ends them all.
 */
export function openRoom(props: RoomSceneProps, read: SceneRead) {
  const { services } = props.presentation,
    scope = props.scope,
    id = scope.roomId;
  let active = true,
    opened: RoomScope | undefined;
  const current = () => active && services.ownsRoom(scope);
  const browser = props.browser ?? createRoomScopeBrowser(window, document);
  const layout = createRoomLayout({
    scopeKey: JSON.stringify([
      id,
      scope.account,
      scope.identityRevision,
      scope.roomGeneration,
    ]),
    current,
    documentHidden:
      isConversationRoom(services.personal.state.peek().me, id) ||
      fromList(read.app.route),
    onDocumentClosed: () => opened?.actions.closeDocument(),
    phoneBar: () => untrack(() => read.phoneBar) && !isSmartInboxId(id),
    leaving: () => untrack(() => read.phoneBar) && services.leavingPage(),
    onPane: (pane) => {
      if (current() && untrack(() => read.app.pane) !== pane)
        services.actions.selectPane(pane);
    },
    browser: props.layoutBrowser ?? createRoomLayoutBrowser(window),
  });
  const owner = createRoomScope({
    services,
    resources: props.resources,
    layout,
    browser,
  });
  // A phone draws no computer layout first. After the room's own start, which read the link that opened it.
  if (window.matchMedia(MOBILE_QUERY).matches) layout.startAsPhone();
  opened = owner;
  const inbox = createApplicationInbox(services, undefined, id);
  // The room's call session is the app's (callHub): in the call, it goes on when this view closes (another room,
  // Home), and the sidebar's call panel shows it everywhere. Leaving is a hang-up.
  const hub = callHub();
  const header = () => untrack(() => read.view)?.header;
  const call = hub.session(id, {
    thread: () => header()?.thread ?? "main",
    title: () => header()?.room.book.title ?? "",
  });
  const views = createRoomViews(current);
  return {
    id,
    services,
    browser,
    layout,
    owner,
    inbox,
    hub,
    call,
    views,
    /** This page is still the room's. */
    current,
    /** The page is on screen, also when the account changed under it. */
    get active() {
      return active;
    },
    close() {
      active = false;
      hub.release(id, call);
      views.dispose();
      inbox.dispose();
      owner.dispose();
      layout.dispose();
      opened = undefined;
    },
  };
}
export type OpenedRoom = ReturnType<typeof openRoom>;
