import { MOBILE_QUERY } from "../../lib/breakpoints";
import { macKeys } from "../app-navigation/shortcut";
import { digitRow } from "./inbox";

/** ⌘1 to ⌘8 (inbox.ts `digitRow`) in a list of threads, a room's or the Inbox's: the id at that place in `ids`, with
 *  the key taken. Null: another key, no row there, a phone, or a dialog over the list. */
export function digitTarget(
  event: KeyboardEvent,
  ids: readonly string[],
): string | null {
  const index = digitRow(event, macKeys);
  const id = index === null ? undefined : ids[index];
  if (
    !id ||
    event.defaultPrevented ||
    event.repeat ||
    matchMedia(MOBILE_QUERY).matches ||
    document.querySelector(
      "dialog[open], [data-dialog-content], [data-alert-dialog-content]",
    )
  )
    return null;
  event.preventDefault();
  return id;
}
