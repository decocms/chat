import type { RequestRoomCommand } from "./roomConnection";
import type { Message, Attachment, Room } from "../../shared/room";
import type {
  RichFileReference,
  RichNavigation,
} from "../features/rich-text/types";
import type { AppLink } from "../features/rich-text/appLinks";
import type { ForwardPort } from "../features/forward/types";
export type ChatMessage = Message & { runs?: number[]; group?: ChatMessage[] };
/** Formatting data only; all message presentation is done by components. */
export type ChatBridge = {
  t: (text: string, vars?: Record<string, string | number>) => string;
  name: (email: string) => string;
  knownNames?: Readonly<Record<string, string>>;
  /** email → the @names of that person's agents that the room knows (roomAgentNames): their `@reviewer` is a chip. */
  agentNames?: Readonly<Record<string, readonly string[]>>;
  pageUrl?: string;
  locale?: string;
  avatarVersion: (email: string) => number | null | undefined;
  ago: (ts: number) => string;
  hhmm: (ts: number) => string;
  dateTime?: (ts: number) => string;
  waiting: (id: number) => boolean;
  typingLabel?: (mode: string) => string;
  typingNote?: (id: number) => string | undefined;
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
  openApp?: (target: { connection: string; tool: string }) => void;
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
  reply: (id: number) => void;
  /** Opens a thread of this room (a new one made from a message, Gimenes #4123). */
  openThread?: (id: string) => void;
  navigate: (id: number, thread?: string) => void;
  openFile: (file: Attachment) => void;
  openSideFile?: (file: Attachment) => void;
  sideFileName?: string;
  /** "Encaminhar" (forward): none where messages cannot be forwarded. */
  forward?: ForwardPort;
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
};
