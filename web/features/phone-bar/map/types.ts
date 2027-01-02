import type { Snippet } from "svelte";
import type { ApplicationRoomPresentation } from "../../application/shellTypes";
import type { DocumentPane } from "../../documents/types";
import type { RoomLayoutController } from "../../room-layout/types";
import type { SidePanelItem } from "../../room-shell/sidePanel";
import type { ThreadHeaderProps } from "../../room-sidebar/types";
import type { PillsHere } from "../../list-pills/place.svelte";
import type { PhonePlace } from "../place.svelte";

/** What the map needs from the room. */
export type PhoneRoomMapProps = {
  presentation: ApplicationRoomPresentation;
  header: ThreadHeaderProps;
  layout: RoomLayoutController;
  /** The bar, at the foot of the drawer. */
  foot: Snippet;
  /** Where you are, and the names there. */
  at: PhonePlace;
  current(): boolean;
  back(expectedThread: string): void;
  panes: readonly SidePanelItem[];
  /** The smart Inbox. */
  solo: boolean;
  onPane(pane: DocumentPane): void;
  onnewthread?: () => void;
  /** The filters of the threads list, while it is on screen. */
  filters?: PillsHere | null;
  /** The room's pinned things (PinnedItems). */
  pinned?: Snippet;
  /** Your agents in this room. */
  onagents?: () => void;
  /** As the top bar's ⋮ (RoomHeader): only while the room has no call. */
  onstartcall?: () => void;
  onstartcallplain?: () => void;
};
