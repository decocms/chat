import type { SendRoomCommand } from "../../../shared/commands";
import type { Room } from "../../../shared/room";
import type { HoldMusic } from "./holdMusic";
import type { CallSession } from "./session";

export type CallStageProps = {
  room: Room;
  call: CallSession;
  send: SendRoomCommand;
  open(url: string): void;
  /** The version of a person's picture. */
  avatar(email: string): number | null | undefined;
  /** Where the call is: the thread's name, or the room's. */
  title?: string;
  /** Desktop: the stage takes all the height beside the chat. */
  fill?: boolean;
  /** Desktop: is the chat column beside the stage hidden? Missing = there is no column to hide (phones). */
  chatHidden?: boolean;
  onchat?(): void;
  /** Desktop: closes the stage, back to the room's chat; the call goes on. */
  onclose?(): void;
  /** In the call with the stage closed (the person reads the room): only the toasts and the camera's dialog. */
  staged?: boolean;
  /** The camera's dialog is open (the sidebar's call panel opens it too). */
  cameraOpen?: boolean;
  /** The hold music (tests and the gallery give their own; the app's is holdMusic()). */
  music?: HoldMusic;
  t(text: string, vars?: Record<string, string | number>): string;
};
