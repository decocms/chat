import type { Snippet } from "svelte";
import type { PeopleRequest } from "./api";
import type { PeopleRoom } from "./model";

export type Translate = (
  text: string,
  vars?: Record<string, string | number>,
) => string;

export type InviteDialogProps = {
  open?: boolean;
  room: PeopleRoom;
  /** People you already share rooms with (`/api/me` people): the suggestions. */
  friends?: readonly string[];
  vb: {
    t: Translate;
    name: (email: string) => string;
    avatarVersion: (email: string) => number | null | undefined;
    /** The room's notice at the foot of the screen, for "Convite enviado". */
    notice?: (text: string) => void;
  };
  request?: PeopleRequest;
  returnFocus?: () => HTMLElement | null;
};

export type PeoplePanelProps = {
  room: PeopleRoom;
  friends?: string[];
  vb: {
    t: Translate;
    name: (email: string) => string;
    ago: (ts: number) => string;
    avatarVersion: (email: string) => number | null | undefined;
    /** The room's notice at the foot of the screen ("Convite enviado"). */
    notice?: (text: string) => void;
  };
  /** Under a person's row (the sidebar: their agents; Equipe: "Adicionar agent" under yours). */
  agents?: Snippet<[string]>;
  /** On the right of a person's row (Equipe): their agents' chip (AgentMarks). */
  marks?: Snippet<[string]>;
  /** The word after your own name in the members pane ("você"). */
  you?: string;
  /** The members pane: a click or tap on your own row opens your agents with their switches (`anchor`: the row). */
  onself?: (anchor: HTMLElement) => void;
  /** The short hint on your row's hover ("Seus agents"). */
  selfHint?: string;
  request?: PeopleRequest;
  /** Desktop sidebar: you sit at its foot, not in the list. */
  hideSelf?: boolean;
  /** Opens your DM with this person (the app's `connect`): their name is a link to it. */
  onopen?: (email: string) => Promise<unknown>;
  /** The pane beside the chat, like Discord's member list: Online / Offline / Invited with counts, bigger
   * faces, offline people dimmed. */
  members?: boolean;
  /** A phone (members pane): ⋮ on each row with "Abrir conversa" and "Remover da sala". */
  phone?: boolean;
};

/** A person that the panel asks about before it takes them out, or refuses them. */
export type PersonToRemove = { email: string; action: "remove" | "deny" };
