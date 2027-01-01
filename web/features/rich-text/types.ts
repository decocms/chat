import type { Snippet } from "svelte";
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
  /** A legacy message (no refs and no mention links: from before the refs plan) only: the room's agents by the full
   *  form its text names. A message with refs or links is read only by them (PR 3: no guessing from text). */
  fullForms?: Readonly<
    Record<
      string,
      { agent: string; email: string; ownerName: string; short?: string }
    >
  >;
  refs?: Readonly<
    Record<
      string,
      | { agent: string; email: string; ownerName: string; short?: string }
      | { email: string }
    >
  >;
  /** Its @tags are read only by refs or links (a message with either): a plain @tag is text, never a guessed chip. */
  exact?: true;
  /** The agents its mention links name, by id (mentions-as-links): `agent` is the current full form. */
  agents?: Readonly<
    Record<
      string,
      { agent: string; email: string; ownerName: string; short?: string }
    >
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
  /** A mention link (`/a/:id`, `/u/:uid`) whose agent or person no one here knows: the @mention chip, opening its page. */
  | { kind: "entity"; href: string }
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
      /** Its @name in the room (claude), when the room's roster says it: its card's key. */
      short?: string;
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
      /** A GFM table from Markdown (see `markdownTree`): a doc can show it as cards. */
      markdownTable?: true;
    };
/** What a doc draws inside its text (DocumentPreview.svelte). */
export type RichDocument = {
  taskSlot: Snippet;
  appSlot: Snippet<[number]>;
  appKey(slot: number): string;
  cardSource(node: RichNode): string | null;
  cardSlot: Snippet<[string, RichNode]>;
  /** In read mode, narrow (under 600 px): a GFM table of 3+ columns shows as cards (`DocTableCards`). */
  tableCards: boolean;
  /** The language of the cards' toggle and fallback titles. */
  lang: string;
};
