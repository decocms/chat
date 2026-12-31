import type { AvatarSize } from "../../lib/studio/avatar";
import type { HomeLanguage } from "../home/copy";

export type RoomAvatarProps = {
  title: string;
  /** The room's icon URL, if it has one. */
  icon?: string | null;
  lang: HomeLanguage;
  /** "md" when absent. */
  size?: AvatarSize;
  /** The color behind it; the sidebar's when absent. */
  surface?: "sidebar" | "background";
  /** Who wrote since you last looked: a person or only agents. The rail passes null: its RailPill draws it. */
  unread?: "human" | "agent" | null;
  /** An agent is working in the room. */
  busy?: boolean;
  /** The red number here (the state module's `badge`, shared/state/select.ts). */
  waiting?: number;
  /** A DM: the other person (you in "Você") drawn as a person's Avatar, not a room's tile. */
  person?: { email: string; version?: number | null } | null;
  /** A DM's person: their online dot, and what it says ("Name · Online"). */
  presence?: { online: boolean; label: string } | null;
  /** A call is on here: what the badge says ("Na call: Ana, Bia"). Null: no call. */
  call?: string | null;
  /** A rail tile: the red number bottom right and the speaker top right, both inside the corner. */
  rail?: boolean;
  class?: string;
};
