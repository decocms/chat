import type { Snippet } from "svelte";
import type { HTMLButtonAttributes } from "svelte/elements";
import type { RoomRow } from "../../../shared/state/select";
import type { Facts } from "../../../shared/state/types";
import type { IconName } from "../../lib/studio/icons";
import type { HomeLanguage } from "../home/copy";
import type { RoomSummary, RoomTarget } from "../home/model";
import type { RailFolder } from "./railFolders";
import type { MenuPoint } from "./roomMenuTrigger";

/**
 * A rail action: a ghost round icon button, or (with `children`) a 36px
 * tile like a room's, such as the home mark. `current` draws the bar a
 * selected room gets. `badge` draws over the icon button, e.g. a dot.
 * `name`: the rail with names (railNames.ts): the whole row is the button, the tile or icon with this name beside it.
 */
export type RailButtonProps = Omit<
  HTMLButtonAttributes,
  "style" | "class" | "children"
> & {
  label: string;
  icon?: IconName;
  /** Shown after the label in the tooltip, e.g. a keyboard shortcut. */
  hint?: string;
  current?: boolean;
  ref?: HTMLButtonElement | null;
  children?: Snippet;
  /** Drawn inside the button after the icon (positioned absolutely by the caller). */
  badge?: Snippet;
  /** The rail with names: the row's words (no tooltip when they are the label and there is no hint). */
  name?: string;
  /** The name in the muted colour (a block's title, as "Salas fixadas"). */
  muted?: boolean;
  /** Where the tooltip opens: right of the icons' column, above the named rail's foot row. */
  side?: "right" | "top";
  /** A switch (◧): its state, drawn as a pressed button. */
  pressed?: boolean;
};

export type RailRoomProps = {
  room: RoomSummary;
  lang: HomeLanguage;
  now: number;
  /** Who wrote since you read it (the state module's `roomRow`). */
  news?: RoomRow["news"];
  /** The red number here (the state module's `badge`, shared/state/select.ts). */
  waiting?: number;
  selected?: boolean;
  /** false: a hover opens something else beside it (the pinned rooms' list, PinnedRooms). */
  tip?: boolean;
  /** The rail with names (railNames.ts): the whole row is the link, the room's name beside its tile. */
  named?: boolean;
  /** On an open folder's block (or the pinned rooms'): the row's hover is the rail's colour, not the block's. */
  onBlock?: boolean;
  onnavigate: (target: RoomTarget) => void;
  /** Opens the room's menu (a right-click, a long press, Shift+F10). */
  onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
};

export type RailFolderProps = {
  folder: RailFolder;
  rooms: readonly RoomSummary[];
  open: boolean;
  lang: HomeLanguage;
  /** The state module's facts: the closed folder's red number is the `badge` of its rooms, its mark their news. */
  facts: Facts;
  /** The open room is in this folder: a closed folder shows the current bar. */
  selected?: boolean;
  /** A dragged room is over it: let go to put it in. */
  target?: boolean;
  ontoggle: () => void;
  onmenu?: (trigger: HTMLElement, point?: MenuPoint) => void;
  /** Its name field is open: `made` for a folder just made. */
  naming?: { made: boolean } | null;
  /** A double click or F2: open the name field. */
  onrename?: () => void;
  /** Enter or a click outside, with what was typed. */
  onname?: (typed: string) => void;
  /** Esc. */
  oncancelname?: () => void;
  /** The rail with names (railNames.ts): the head is a row with the folder's name, the block the rail's width. */
  named?: boolean;
  /** The rooms, each a rail tile (AppNavigation sorts them). */
  children: Snippet;
};
