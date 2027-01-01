import { studioType } from "../../../lib/components/type";
import {
  HEADER_COMPACT_BUTTON,
  HEADER_COMPACT_LABEL,
  HEADER_PHONE_ICON,
  HEADER_PHONE_TOUCH,
} from "../shape";

/** A computer's icon buttons at the right. */
export const WIDE_ICON = "shrink-0 text-muted-foreground hover:text-foreground";
export const TABLET_MORE =
  "shrink-0 text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground [@media(hover:hover)]:hidden";
export const TOGGLE =
  "relative -ml-2 hidden shrink-0 text-muted-foreground md:inline-flex";
export const CALL = [
  "text-muted-foreground hover:text-foreground",
  HEADER_COMPACT_BUTTON,
].join(" ");
export const CALL_MENU = [
  "text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground",
  HEADER_COMPACT_BUTTON,
].join(" ");
export const CALL_CHEVRON = ["size-3.5 opacity-70", HEADER_COMPACT_LABEL].join(
  " ",
);
export const MENU = [studioType, "w-56"].join(" ");

export const PHONE_BUTTON = [
  HEADER_PHONE_ICON,
  HEADER_PHONE_TOUCH,
  "md:hidden",
].join(" ");
export const PHONE_PANE = [
  HEADER_PHONE_ICON,
  "aria-pressed:bg-accent md:hidden",
].join(" ");
export const PHONE_MORE = [
  HEADER_PHONE_ICON,
  "data-[state=open]:bg-accent md:hidden",
].join(" ");
