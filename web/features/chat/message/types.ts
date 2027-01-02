import type {
  ChatActions,
  ChatBridge,
  ChatMessage,
} from "../../../app/chatTypes";
import type { Room } from "../../../../shared/room";
import type { ChipMotion } from "../arrivals";
import type { MessageFooter } from "../model";

/** What every part of a message reads. */
export type MessageScene = {
  message: ChatMessage;
  room: Room;
  actions: ChatActions;
  vb: ChatBridge;
};
export type MessageProps = MessageScene & {
  previous?: ChatMessage;
  origin?: boolean;
  typing?: string;
  footer?: MessageFooter;
  /** It has the 24px line under it, also while nothing is on it (presenceLine.ts). */
  line?: boolean;
  /** The faces on it that came after the first draw (MessageFooter). */
  fresh?: (face: string) => boolean;
  /** Selection mode of "Encaminhar": a click (Shift for a range) or a tap on this message. */
  onpick?: (id: number, shift: boolean) => void;
  /** The reaction chips that pop in or whose count moves, by emoji (Chat.svelte, arrivals.ts). */
  chipMotion?: ReadonlyMap<string, ChipMotion>;
  /** An unsent message of yours that failed (m.outgoing): send it again with the same client_id, or remove it. */
  onretry?: (clientId: string) => void;
  ondiscard?: (clientId: string) => void;
  /** An unsent message right before another one that is sending: only the last says "enviando…". */
  quiet?: boolean;
  /** You reacted to it or wrote after it in its thread (model.ts answeredByReader): its purple mention and its
   *  orange wait go, at once and for good. */
  answered?: boolean;
  /** A message drawn outside a room (the welcome's guide, web/features/welcome): the same look, no actions. */
  still?: boolean;
  /** The chat's apps that open by themselves (messageApps.ts liveMessageApps); the others wait for a click. */
  liveApps?: ReadonlySet<string>;
};
