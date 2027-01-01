import type { createApplicationCopy } from "../application/copy";

export type IconCopy = ReturnType<typeof createApplicationCopy>;

/** The images that a room's icon can come from. */
export const ICON_FILES =
  "image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico";
