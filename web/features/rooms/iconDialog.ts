import type { createApplicationCopy } from "../application/copy";
import type { HomeLanguage } from "../home/copy";

export type IconCopy = ReturnType<typeof createApplicationCopy>;

/** The images that a room's icon can come from. */
export const ICON_FILES =
  "image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico";

export type RoomIconDialogProps = {
  open: boolean;
  lang: HomeLanguage;
  /** The room's name (in "Nova sala", what the person wrote). */
  title: string;
  /** The room's color: the first idea's initials use it. */
  tint?: string | null;
  /** The icon now (its URL); in "Nova sala", the image already picked. */
  icon?: string | null;
  /** "Nova sala": no room yet, so no agent and no "Tirar ícone". */
  draft?: boolean;
  /** Your agent in this room: "on" asks it, "off" offers to switch it on. Absent: no agent row. */
  agent?: "on" | "off";
  /** The request or the switch is on its way. */
  agentBusy?: boolean;
  /** The switch did not find an agent of yours to turn on. */
  agentMissing?: boolean;
  saving?: boolean;
  removing?: boolean;
  /** A failure to show under the buttons, already in the person's language. */
  issue?: string;
  onagent?: () => void;
  onagenton?: () => void;
  /** Saves the picked image; true when it is saved (the dialog then closes). */
  onsave: (image: Blob) => Promise<boolean> | boolean;
  onremove?: () => void;
  onclose: () => void;
  returnFocus?: () => HTMLElement | null;
};
