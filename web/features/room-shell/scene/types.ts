import type { RoomResources } from "../../application/roomResources";
import type { ApplicationRoomPresentation } from "../../application/shellTypes";
import type {
  ApplicationRoomScope,
  ApplicationState,
} from "../../application/types";
import type { PhoneLayer } from "../../phone-bar/layers";
import type {
  RoomLayoutBrowser,
  RoomLayoutState,
} from "../../room-layout/types";
import type {
  RoomScopeBrowser,
  RoomScopePresentation,
} from "../../room-scope/types";

export type RoomSceneProps = {
  presentation: ApplicationRoomPresentation;
  resources: RoomResources;
  scope: ApplicationRoomScope;
  browser?: RoomScopeBrowser;
  layoutBrowser?: RoomLayoutBrowser;
};
/** What the room reads from the app's stores and from its own. */
export type SceneRead = {
  /** Where the app is: its page and the pane that its address names. */
  readonly app: ApplicationState;
  /** The person has the phone's one bar (src/flags.ts `phoneBarOn`). */
  readonly phoneBar: boolean;
  /** The room's data, for every part of the page; null until it is up. */
  readonly view: RoomScopePresentation | null;
  readonly layout: RoomLayoutState;
  /** What the phone's bar opened over the room. */
  readonly layer: PhoneLayer | null;
};
/** The room's data, once it is up. */
export type SceneView = RoomScopePresentation;
