import type { SendRoomCommand } from "../../../shared/commands";
import type { Attachment, Pin, Room } from "../../../shared/room";
import type { RequestRoomCommand } from "../../app/roomConnection";
import type { Reading } from "../../lib/cell.svelte";
import type { Translate } from "../../lib/translate";
import type { PinAppTarget, PinTarget } from "./model";
import type { RowMenu } from "./rowMenu.svelte";
import type { PinsSession, PinsState } from "./session";

export type PinnedItemsProps = {
  room: Room;
  session: PinsSession;
  send: SendRoomCommand;
  request: RequestRoomCommand;
  onopenfile: (file: Attachment) => void;
  onopenapp: (app: PinAppTarget) => void;
  /** A live pin opens in a window of the owner's, which stays when this list goes (the phone's drawer). Without it the
   *  list has the window. */
  onopenlive?: (id: string) => void;
  /** The app open in the right pane, if any; its pinned row is shown selected. */
  activeApp?: Reading<{ connection: string; tool: string } | null>;
  t: Translate;
};

/** A pin and what it points at now. */
export type PinRowItem = { pin: Pin; target: PinTarget };

/** What a row and its menu ask of the list. */
export type PinActions = {
  /** False once the list is gone, or its session is closed or of another room: nothing may act then. */
  interactive: () => boolean;
  activate: (id: string) => void;
  openInNewTab: (href: string) => void;
  copyLink: (href: string) => void;
  remove: (id: string) => void;
};

export type PinRowProps = PinRowItem & {
  roomId: string;
  /** The id of the line that names the menu's keys. */
  hintId: string;
  view: PinsState;
  live: boolean;
  /** The right pane shows this pin's app. */
  selected: boolean;
  /** The floating window shows this pin. */
  pressed: boolean;
  menu: RowMenu;
  actions: PinActions;
  t: Translate;
};
