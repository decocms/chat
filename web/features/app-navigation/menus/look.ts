import { cn } from "../../../lib/studio/cn";

/** A row of the rooms' and folders' menus. */
export const ITEM = "gap-2";
/** Archive, Leave and Delete: a solid red row under the pointer or the keyboard. */
export const RED_ITEM = cn(
  ITEM,
  "data-[variant=destructive]:focus:bg-destructive data-[variant=destructive]:focus:text-destructive-foreground dark:data-[variant=destructive]:focus:bg-destructive data-[variant=destructive]:focus:*:[svg]:!text-destructive-foreground",
);
