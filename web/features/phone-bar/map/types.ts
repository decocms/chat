import type { ApplicationRoomPresentation } from "../../application/shellTypes";
import type { DocumentPane } from "../../documents/types";
import type { RoomLayoutController } from "../../room-layout/types";
import type { SidePanelItem } from "../../room-shell/sidePanel";
import type { ThreadHeaderProps } from "../../room-sidebar/types";
import type { PhonePlace } from "../place.svelte";

/** What the map needs from the room. */
export type PhoneRoomMapProps = {
  presentation: ApplicationRoomPresentation;
  header: ThreadHeaderProps;
  layout: RoomLayoutController;
  /** Where you are, and the names there. */
  at: PhonePlace;
  current(): boolean;
  back(expectedThread: string): void;
  panes: readonly SidePanelItem[];
  /** The smart Inbox. */
  solo: boolean;
  onPane(pane: DocumentPane): void;
  /** Your agents in this room. */
  onagents?: () => void;
  /** As the top bar's ⋮ (RoomHeader): only while the room has no call. */
  onstartcall?: () => void;
  onstartcallplain?: () => void;
};
