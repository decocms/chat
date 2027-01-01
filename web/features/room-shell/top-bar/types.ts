import type { ComponentProps, Snippet } from "svelte";
import type { SidebarProps } from "../../../app/sidebar";
import type {
  ApplicationRoomList,
  ApplicationRoomPresentation,
} from "../../application/shellTypes";
import type { ComposerDrafts } from "../../composer/drafts";
import type DocumentToolbar from "../../documents/DocumentToolbar.svelte";
import type { DocumentPane } from "../../documents/types";
import type { RoomLayoutController } from "../../room-layout/types";
import type { ThreadHeaderProps } from "../../room-sidebar/types";
import type { SidePanelItem } from "../sidePanel";

export type RoomHeaderProps = {
  presentation: ApplicationRoomPresentation;
  header: ThreadHeaderProps;
  layout: RoomLayoutController;
  current(): boolean;
  /** Search and your settings: on a phone the rail is hidden, so the header carries them. */
  appNavigation?: SidebarProps["appNavigation"];
  drafts?: Pick<ComposerDrafts, "unsentChanges" | "unsent">;
  back(expectedThread: string): void;
  /** Desktop: the pane tabs live in this bar (one top bar, the split below it). */
  tabs?: ComponentProps<typeof DocumentToolbar>;
  onPane?(pane: DocumentPane): void;
  /** Desktop: the controls of the view in the middle, before the pane's tabs,
   * after a vertical divider. See docs/design.md (Top bar). */
  viewControls?: Snippet;
  /** Phone: the room's agents that listen now, for the main thread's subtitle. */
  agentsOnline?: number;
  /** "Iniciar chamada" in ⋮, while the room has no call (phone: Gimenes #6032; desktop: #6099). */
  onstartcall?: () => void;
  /** A call that is not recorded (a casual chat): only where the room's calls are recorded. */
  onstartcallplain?: () => void;
  /** Desktop, a room you are in: "Convidar pessoas" right after Pessoas opens the invite modal. */
  oninvite?: (trigger: HTMLElement) => void;
  /** Desktop, drawn beside the Home's list: the room's name before the thread (a link to it in the room), no ✕ (Esc closes
   *  the thread, HomeDesk; Gimenes msg 3100); the same buttons as the thread in the room but the star, only in a room (Gimenes msgs 3140, 3167); Done moves the list on. */
  list?: ApplicationRoomList;
  /** A room of one person (the smart Inbox, src/smartInbox.ts): no Pessoas pane (approved mock, item 5). */
  solo?: boolean;
  /** Desktop: the card beside the chat opens the panel where the room is wide enough (`@6xl` of the room layout), so ◫ hides there. */
  cardOpens?: boolean;
  /** Phone, a thread's bar: the room's panes, the same list as the desktop's card (Apps lists them but Doc). */
  panes?: readonly SidePanelItem[];
  /** The room's panel has items (the card's, the panel's list). */
  hasPanel?: boolean;
  /** ◫ where the card does not show: the panel opens on its list of items, as the card's home (Gimenes msg 3032). */
  onopenlist?: () => void;
  /** The phone's bottom bar (web/features/phone-bar) has the place, the buttons and the ⋮ of these bars: only the page's
   *  title, the icon's dot and the keys stay here. */
  bare?: boolean;
  /** Phone: drawn before the panes: your agents' marks in a room, the "Seus agents" button in the smart Inbox. */
  agents?: Snippet;
};
export type Translate = (
  text: string,
  vars?: Record<string, string | number>,
) => string;
