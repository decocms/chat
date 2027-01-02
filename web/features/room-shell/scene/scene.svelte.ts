import type { SidebarProps } from "../../../app/sidebar";
import type { InboxSnapshot } from "../../application/inbox";
import type { DocumentPane } from "../../documents/types";
import { PillsPlace } from "../../list-pills/place.svelte";
import { RowGuard } from "../../phone-bar/rowGuard.svelte";
import type { RoomLayoutCells } from "../../room-layout/types";
import { RoomArchive } from "./archive.svelte";
import { RoomCall, type CallRead } from "./call.svelte";
import { RoomDialogs } from "./dialogs.svelte";
import { RoomKind } from "./kind.svelte";
import { layoutLabels } from "./labels";
import type { OpenedRoom } from "./openRoom";
import { RoomPanel } from "./panel.svelte";
import { loadPanes } from "./panes.svelte";
import { reportChat } from "./rendered.svelte";
import { RoomThreads } from "./threads.svelte";
import type { RoomSceneProps, SceneRead } from "./types";
import { RoomWay } from "./way";
import { RoomWriting, type ForwardRead } from "./writing.svelte";

/** What the page reads besides the room's own data. */
export type PageRead = {
  readonly call: CallRead;
  readonly forward: ForwardRead;
  readonly inbox: { readonly now: InboxSnapshot };
  readonly doc: { readonly decisions: boolean };
};
/** The cells go to where you write (its focus, its ways out) and to the edge swipe. */
export function attachScene(
  { writing, way }: Pick<Scene, "writing" | "way">,
  cells: RoomLayoutCells,
) {
  writing.cells = cells;
  return way.edge(cells);
}
/** An open room's page: one controller for each of its subjects, and no state of its own. */
export class Scene {
  readonly props: RoomSceneProps;
  readonly room: OpenedRoom;
  readonly read: SceneRead;
  readonly kind: RoomKind;
  readonly archive: RoomArchive;
  readonly threads: RoomThreads;
  readonly call: RoomCall;
  readonly labels: ReturnType<typeof layoutLabels>;
  readonly dialogs = new RoomDialogs();
  readonly writing: RoomWriting;
  readonly panel: RoomPanel;
  readonly way: RoomWay;
  /** The filters of the threads list are in the drawer of the phone's bar. */
  readonly pills = new PillsPlace(() => this.writing.bar);
  /** The phone's bar stays at the same place from page to page. */
  readonly rowGuard: RowGuard;
  constructor(
    props: RoomSceneProps,
    room: OpenedRoom,
    read: SceneRead,
    page: PageRead,
  ) {
    this.props = props;
    this.room = room;
    this.read = read;
    this.labels = layoutLabels(room);
    this.kind = new RoomKind(props, room, read);
    this.archive = new RoomArchive(room, this.kind, read);
    this.threads = new RoomThreads(room, this.kind, read, page.inbox);
    this.call = new RoomCall(room, this.kind, read, page.call);
    this.writing = new RoomWriting(
      room,
      this.kind,
      this.archive,
      read,
      page.forward,
    );
    this.way = new RoomWay(room, read);
    loadPanes(room, read, page.doc);
    reportChat(room, read);
    this.panel = new RoomPanel(room, this.kind, read);
    this.rowGuard = new RowGuard(() => {
      const { pane, sheet } = read.layout;
      return `${sheet === "doc" ? pane : (sheet ?? "chat")} ${read.layer ?? ""}`;
    }, room.current);
  }
  /** The layout is up. What it returns runs when the layout goes. */
  attach = (cells: RoomLayoutCells) => attachScene(this, cells);
  get services() {
    return this.room.services;
  }
  get phone() {
    return this.read.layout.mobile;
  }
  /** The room's agents that listen now. */
  get agentsOnline() {
    return (
      this.read.view?.sidebar.presence?.agents.filter(
        (agent) => agent.listening,
      ).length ?? 0
    );
  }
  showPane = (pane: DocumentPane) => {
    if (this.room.current())
      this.room.owner.actions.setPane(pane, { open: true });
  };
  /** Phone: the open pane's own button closes it, back to the chat (Gui #11950), as the header does on desktop. */
  togglePane = (pane: DocumentPane) => {
    if (this.room.current())
      this.room.owner.actions.setPane(pane, { open: true, toggle: true });
  };
  /** Equipe, with your agents open. */
  showSelf = () => {
    this.room.owner.actions.setPane("people", { open: true });
    this.dialogs.self = true;
  };
  search: NonNullable<SidebarProps["search"]> = (filter, signal) =>
    this.services.personal.api.roomSearch(
      this.read.view!.sidebar.room.id,
      filter,
      signal,
    );
  /** To a message that the search found. */
  jump = (id: number, thread: string) =>
    this.read.view?.chat?.actions.navigate(id, thread);
}
