import type { RefAgents } from "../../shared/refs";
import type { RequestRoomCommand } from "./roomConnection";
import type { Ack, Message, Attachment, Room } from "../../shared/room";
import type {
  RichFileReference,
  RichNavigation,
} from "../features/rich-text/types";
import type { AppLink } from "../../shared/inline/urls";
import type { ForwardPort } from "../features/forward/types";
import type { OutboxItem } from "../features/composer/outbox";
import type { ComposerAgent } from "../features/composer/types";
import type { Readable } from "svelte/store";
import type { Reading } from "../lib/cell.svelte";
import type { Reading } from "../lib/cell.svelte";
import type {
  ChatBelow,
  ChatUnread,
} from "../features/chat-viewport/controller";
export type ChatMessage = Message & {
  runs?: number[];
  group?: ChatMessage[];
  /** A run of two or more approved permissions of one agent (chat/model.ts foldMessages), the oldest first: this row
   *  is the first of them, drawn as one line that opens into each one's line. */
  approvals?: ChatMessage[];
  /** A run of one or more system lines in a row (presence lines and chat's reminders, chat/model.ts foldMessages),
   *  the oldest first: this row is the first of them, drawn as one small line whose popover lists each line. */
  system?: ChatMessage[];
  /** A message you sent that the room did not echo yet (composer/outbox.ts): only on this device. */
  outgoing?: {
    clientId: string;
    status: "sending" | "failed";
    error?: string;
    baseline: number;
    /** A voice message whose transcript is on its way. */
    transcribing?: boolean;
  };
};
/** The unsent messages of the chat's thread (composer/outbox.ts) and their actions. */
export type ChatOutbox = {
  items: Reading<readonly OutboxItem[]>;
  /** Sends it again with the same client_id (a new one only after "idempotency conflict": nothing was stored). */
  retry(clientId: string): void;
  /** Removes it from this device only (the room may still have it, when its send was unclear). */
  discard(clientId: string): void;
};
/** Formatting data only; all message presentation is done by components. */
export type ChatBridge = {
  t: (text: string, vars?: Record<string, string | number>) => string;
  name: (email: string) => string;
  knownNames?: Readonly<Record<string, string>>;
  /** The room's agents by id (its roster, refs plan item 10): a message's refs name them by this. */
  agentsById?: RefAgents;
  /** The same agents by full form (shared/refs/format.ts agentFullForms), once per roster. */
  agentsByFull?: Readonly<Record<string, string>>;
  /** The agents the composer's @ list offers (yours, then the roster's): the editor of a sent message offers them too. */
  mentionAgents?: readonly ComposerAgent[];
  pageUrl?: string;
  locale?: string;
  avatarVersion: (email: string) => number | null | undefined;
  ago: (ts: number) => string;
  hhmm: (ts: number) => string;
  dateTime?: (ts: number) => string;
  waiting: (id: number) => boolean;
  typingLabel?: (mode: string) => string;
  typingNote?: (id: number) => string | undefined;
  /** How many messages of a thread of this room the "N mensagens não lidas" line shows if it opens now (the chat
   *  viewport's `unreadIn`): a thread card's "N novas". None: the card shows no count. */
  unreadIn?: (thread: string) => number;
};
export type ChatEmbedControls = {
  revoked?(): void;
  ready: () => void;
  cancel?: () => void;
  deny?: () => void;
  fail?: () => void;
  thread: string;
  ask: (what: string, detail: string) => Promise<boolean>;
  resize: (height: number) => void;
};
export type ChatActions = {
  fireCard?: { id: number; hot: boolean };
  request: RequestRoomCommand;
  draftReply: (draft: {
    messageId: number;
    thread: string;
    text: string;
  }) => void;
  openApp?: (target: import("../features/apps/model").AppTarget) => void;
  /** The room's apps, for an app line in a message (chat/MessageApp). None: the line stays text. */
  apps?: import("../features/apps/types").AppsProps;
  /** The link button on a room app's card: who sees it (web/features/apps/share.ts). None: the card has no button. */
  appShare?: import("../features/apps/share").AppShare;
  /** Iframe geometry/consent/lifetime are component-owned. */
  mountEmbed?: (
    frame: HTMLIFrameElement,
    file: Attachment,
    controls: ChatEmbedControls,
  ) => () => void;
  navigateRich?: (target: RichNavigation) => void;
  openFileReference?: (file: RichFileReference) => void;
  /** A link to this app (a room, thread or message) in a message: go there in this tab. */
  openAppLink?: (link: AppLink) => void;
  ensureFileIndex?: () => void;
  /** Your DM with a person (the "Send a message" button of their card: profile/CardPopover). */
  openPerson?: (email: string) => void;
  reply: (id: number) => void;
  /** "Ligar <agent>" in place of "Pedir de novo" under your request that an agent stopped on (chat/MessageFooter):
   *  `off` says when that agent is one of yours and switched off here, `turnOn` is its switch in "Seus agents". None:
   *  only "Pedir de novo". */
  agentSwitch?: {
    off: (ack: Ack) => boolean;
    turnOn: (ack: Ack) => void;
  };
  /** Opens a thread of this room (a new one made from a message, Gimenes #4123). */
  openThread?: (id: string) => void;
  /** The menu of a thread's card under its message (ThreadMenu): copy its link, and "Deletar thread" for the people
   *  who can (shared/threadKill.ts). None: the card has no menu. */
  threadMenu?: {
    copy: (id: string) => void;
    dismiss: (id: string, seenId: number) => void;
    kill: (id: string) => void;
    /** The thread has something new for you (select.ts threadBold): its read item says "Marcar como lida". */
    unread?: (id: string) => boolean;
    /** "Marcar como lida" (true) / "Marcar como não lida" (false), for you only. */
    markRead?: (id: string, read: boolean) => void;
    /** "Renomear thread" saved in the rename dialog (ThreadRenameDialog): the new title. None: no rename item. */
    rename?: (id: string, title: string) => void;
  };
  /** A thread marked done from its card under its message (a broadcast's "Marcar como feito"): `done` is the room's
   *  threads done as drawn; `mark` answers false when it was refused. None: no such button. */
  threadDone?: {
    done: Reading<ReadonlySet<string>>;
    mark: (id: string) => Promise<boolean>;
  };
  navigate: (id: number, thread?: string) => void;
  openFile: (file: Attachment) => void;
  openSideFile?: (file: Attachment) => void;
  sideFileName?: string;
  /** "Encaminhar" (forward): none where messages cannot be forwarded. */
  forward?: ForwardPort;
  /** chat's summary of the day, only in your smart Inbox (web/features/smart-inbox/SmartBrief): what it does in your
   *  other rooms. None: the summary is drawn as its plain card. */
  inboxBrief?: import("../features/smart-inbox/brief").InboxBriefPort & {
    icon?: (book: string) => string | null;
  };
};

/** Real Chat props are also used by source-only tooling tests, which do not compile Svelte declarations. */
export type ChatProps = {
  room: Room;
  thread: string;
  list: ChatMessage[];
  previous?: ChatMessage;
  more?: boolean | number;
  origin?: ChatMessage | null;
  replyCount?: number;
  vb: ChatBridge;
  actions: ChatActions;
  onloadolder: () => void;
  /** The room is live (its socket's state), not the copy from IndexedDB: only then do new rows pop in. Default: true. */
  live?: boolean;
  /** The chat is at its end and follows new messages. False: the reader is further up, so an empty line under a message
   *  stays (chat/presenceLine.ts). Default: true. */
  following?: boolean;
  /** Your unsent messages of this thread, drawn at its end. None in a read-only chat. */
  outbox?: ChatOutbox;
  /** Browser RUM times this chat's switches (web/features/rum/nav.ts). Default: true. */
  rum?: boolean;
  /** The ↓ button over the composer: shown while you are away from the newest message, with the new ones' count. */
  below?: Readable<ChatBelow>;
  /** The ↓ button's press: to the newest message, and the chat follows it again. */
  onlatest?: () => void;
  /** The @ button's press: to your next unread mention, lit. */
  onmention?: () => void;
  /** The "N mensagens não lidas" line: over the first unread message of the thread when it opened. */
  unread?: ChatUnread | null;
};
