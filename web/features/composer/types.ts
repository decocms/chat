import type { Ack, Room } from "../../../shared/room";
import type { TypingCommand } from "./typing";
import type { UploadFileResult, AgentsResult } from "../../../shared/schemas";
import type { ChatBridge } from "../../app/chatTypes";
import type { RequestRoomCommand } from "../../app/roomConnection";
import type { ComposerVoicePort } from "./voiceTypes";
import type { FireCaptureFactory } from "./fireAudio";
import type { SpeechFactory } from "./speech";
import type { ComposerDrafts } from "./drafts";
import type { Snippet } from "svelte";
import type { SlotCard, SlotNeedView } from "./slotRows";
import type { DoneWait } from "../waits/doneAction";
export type ComposerUpload = (
  input: { name: string; type: string; body: File },
  signal: AbortSignal,
) => Promise<UploadFileResult>;
/** One of your agents you can call with `@name`: a cloud sandbox, or a Claude/Codex listening here
 *  (its @name from src/agentNames.ts). */
export type ComposerAgent = Pick<
  AgentsResult["sandboxes"][number],
  "name" | "email"
> & {
  sandbox?: boolean;
  /** Its kind (claude, codex…): the mark the @ list shows. */
  kind?: string;
  /** Its `a_` id (refs plan, item 10); a sandbox has none. */
  agent_id?: string;
  /** The tag that names it, from the server's roster (RosterAgent.handle). */
  handle?: string;
};
/** Someone of your company email domain (/api/me people): `@` offers them with "Convidar" when not in the room. */
export type ComposerColleague = Readonly<{
  email: string;
  name: string | null;
  /** Their @handle (users.handle): the @ list finds them by it and inserts it. */
  handle?: string | null;
}>;
/** A room you can mention with `#` (your rooms from /api/me, not DMs). */
export type ComposerRoom = Readonly<{
  id: string;
  title: string;
  icon: number;
}>;
export type ComposerRest = {
  /** At rest: the field and its controls are not on screen. */
  on: boolean;
  /** The field of a conversation: it is always there, so nothing closes it, and it has no motion of its own. */
  docked?: boolean;
  /** The room's tabs sit inside the docked field's surface on its main chat. */
  tabs?: Snippet;
  /** Something asks for the field (a reply, a prompt, a file): the composer opens. */
  wake(): void;
  /** Back to the bar (the button that only a screen reader and a keyboard find). The draft stays. */
  close(): void;
  /** A recording waits in the composer. */
  onvoice?(waiting: boolean): void;
  /** Something here waits for you: the questions and the waits that the slot has. */
  onwaiting?(waiting: boolean): void;
  /** A dialog of the open composer has its own history entry (phone-bar/layers.ts): Back closes the dialog first. */
  dialog?: boolean;
  ondialog?(open: boolean): void;
};
export type ComposerProps = {
  room: Room;
  thread: string;
  vb: ChatBridge;
  drafts: ComposerDrafts;
  request: RequestRoomCommand;
  upload: ComposerUpload;
  navigate: (id: number, thread?: string) => void;
  agents?: readonly ComposerAgent[];
  /** The room's agents by full form (shared/refs agentFullForms, from the roster): `@<handle>-<agent>` and the old
   *  order are tinted as the chat's chips are. */
  agentsByFull?: Readonly<Record<string, string>>;
  /** The rooms `#` suggests. */
  rooms?: readonly ComposerRoom[];
  /** People of your company domain: `@` offers the ones not in the room after its members. */
  colleagues?: readonly ComposerColleague[];
  hidden?: boolean;
  /** The box's hint when empty, in place of "Mensagem…" (the Inbox, "chat": "Fale com @claude…"). */
  placeholder?: string;
  /** The names of the others who type in this thread now (typingStart, root-room/typers.ts): the line over the box. */
  typing?: readonly string[];
  /** Sends typing.start / typing.end (fire and forget, never through `request`). None: this composer sends neither. */
  sendTyping?: (command: TypingCommand) => void;
  speechFactory?: SpeechFactory | null;
  mediaFactory?: FireCaptureFactory | null;
  voice?: ComposerVoicePort;
  /** false: the mic records no voice message here (a composer whose send takes only text). */
  voiceMessages?: boolean;
  /** For a composer with no chat over it to show an unsent message: a line says that the voice message is going, and
   *  one that fails comes back to the box; this hears it. */
  onvoiceback?: () => void;
  /** Where the @, # and : suggestions open. "field" (the room's): over what is above the field. "panel": over what
   *  is above the composer's positioned host (Nova thread's dialog: above the dialog, so its header stays in sight).
   *  "below": in the composer's flow under the field (Nova thread's phone drawer, or a dialog with no room above). */
  suggestions?: "field" | "panel" | "below";
  /** Called in the send gesture, before the send. The room uses it to ask for notifications on the first send. */
  onsend?: () => void;
  /** This thread's waits on you (MeWait: b, m, t), for the composer's slot (waits/doneAction.ts). */
  waits?: readonly (DoneWait & { ts?: number; author_name?: string | null })[];
  /** ✓ Feito / ✓ Ciente on one of them: resolves the wait on the server (/api/waits/resolve); false = refused. */
  resolveWait?: (ref: string) => Promise<boolean | undefined> | undefined;
  /** Hides one of them in every list at once, before it is sent (✓ Feito's Desfazer time): `settle("refused")` brings
   *  it back, `resolveWait` takes its place. */
  hideWait?: (ref: string) => {
    settle(outcome: "ok" | "refused" | "lost"): void;
  };
  /** An agent of yours that stopped (chat/stopped.ts): its machine's name, when it is known, and "Tentar de novo" (off
   *  and on again), when its machine's runner opens it. */
  stoppedAgent?: (ack: Ack) => { machine?: string; retry?: () => void };
  /** What waits for you here, for the slot over the field (Composer.svelte makes it), and the open request. */
  needs?: readonly SlotNeedView[];
  card?: Snippet<[SlotCard]>;
  /** "Programar envio" (features/schedule): the room's own composer has it. */
  scheduling?: boolean;
  /** Composer.svelte makes it from `scheduling`: how many wait in this thread, and what opens over the box. */
  schedule?: {
    count: number;
    openList: () => void;
    openPicker: () => void;
    /** Hears how to schedule what is in the box: null when it is done, else why not (already translated). */
    attach: (send: (at: number) => Promise<string | null>) => () => void;
    scheduled: (at: number) => void;
  };
  /** The draft answers your Claude's request: the slot's row says so, in place of the reply's quote. */
  answering?: boolean;
  /** A phone's sheet is over the composer: its results show at the foot of the screen. */
  covered?: boolean;
  /** The phone's bottom bar (web/features/phone-bar): the composer opens from it and stays mounted while it rests, with
   *  only its slot and the typing line on screen. None: the composer is always open. */
  rest?: ComposerRest;
};
/** A passage that an app put next to the draft (the content-os reader, for example). It shows as a chip above
 *  the field, and its `text` goes before the typed text when the message is sent. */
export type ComposerQuote = Readonly<{ label: string; text: string }>;
export type ComposerScope = Readonly<{
  account: string;
  roomId: string;
  thread: string;
}>;
