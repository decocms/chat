import type { Attachment, Room } from "../../../shared/room";
import type { ChatActions } from "../../app/chatTypes";
import type { RichFileReader } from "./roomFiles";
import type { AppLink } from "../../../shared/inline/urls";
export type RichPolicy = "document" | "file-preview";
export type RichMode = "human" | "markdown" | "inline";
export type RichContext = {
  policy?: RichPolicy;
  room: Room;
  pageUrl: string;
  idPrefix: string;
  names?: Readonly<Record<string, string>>;
  fileLabel?: string;
  fileIndex?: RichFileReader;
  /** The person who wrote the message: its refs, and the agents its text names by full form. */
  author?: RichAuthor;
};
export type RichAuthor = {
  email: string;
  /** How the app names them ("Gimenes"), for "Gimenes's claude". */
  name: string;
  /** What its @tags named when it was posted, by folded tag (refs plan, item 10): an agent under its current name
   *  and person, or a person. The chips read this first and fall back to the text. */
  /** The room's agents by full form (shared/refs/format.ts agentFullForms): a text with no refs still names another
   *  person's agent as `@<handle>-<agent>`. */
  fullForms?: Readonly<
    Record<string, { agent: string; email: string; ownerName: string }>
  >;
  refs?: Readonly<
    Record<
      string,
      { agent: string; email: string; ownerName: string } | { email: string }
    >
  >;
  /** The agents its mention links name, by id (mentions-as-links): `agent` is the current full form. */
  agents?: Readonly<
    Record<string, { agent: string; email: string; ownerName: string }>
  >;
};
export type RichFileReference = {
  roomId: string;
  id: string;
  name: string;
  type?: string;
};
export type RichNavigation = { kind: "thread" | "document"; id?: string };
export type RichActions = Pick<
  ChatActions,
  "navigate" | "openFile" | "ensureFileIndex" | "openAppLink"
> & {
  navigateRich?: (target: RichNavigation) => void;
  openFileReference?: (file: RichFileReference) => void;
  /** A click on an @mention: the DM with that person (Gimenes #5298). */
  openPerson?: (email: string) => void;
};
export type LinkTarget =
  | { kind: "url"; href: string; external: boolean }
  | { kind: "message"; id: number; href: string }
  | { kind: "thread" | "document"; id?: string; href: string }
  | {
      kind: "file";
      href: string;
      file: RichFileReference;
      attachment?: Attachment;
      version?: number;
    }
  | { kind: "github"; href: string; label: string }
  /** A room, thread or message of this app; chip = the link's text is the bare URL, so a chip takes its place. */
  | { kind: "app"; href: string; link: AppLink; chip: boolean };
export type RichNamespace =
  | "http://www.w3.org/1999/xhtml"
  | "http://www.w3.org/2000/svg"
  | "http://www.w3.org/1998/Math/MathML";
export type SafeAttributes = Readonly<
  Record<string, string | number | boolean>
>;
/** Only the namespace/tag allowlist projection creates a renderable dynamic tag. */
export type SafeTag = string & { readonly safeRichTag: unique symbol };
export type RichNode =
  | { kind: "text"; text: string }
  | { kind: "mention"; text: string; who: string; mine: boolean }
  /** `@claude` in a person's message: that person's agent. The chip reads "@claude" to its owner and "Gimenes's
   *  claude" to everyone else; the text stays `@claude`. */
  | {
      kind: "agent-mention";
      text: string;
      name: string;
      owner: string;
      ownerName: string;
      yours: boolean;
    }
  | {
      kind: "link";
      target: LinkTarget;
      children: RichNode[];
      title?: string;
      namespace: RichNamespace;
    }
  | {
      kind: "element";
      tag: SafeTag;
      namespace: RichNamespace;
      attrs: SafeAttributes;
      children: RichNode[];
      task?: boolean;
      documentTaskSlot?: true;
      documentAppSlot?: number;
      sourceStart?: number;
      sourceEnd?: number;
      language?: string;
    };
