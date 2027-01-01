import type { Room } from "../../../shared/room";
import type { LinkTarget, RichActions } from "./types";

/** Opens what the link says with the page's own navigation. A link the page does not open, and a press that asks for a
 *  new tab, stay the browser's. */
export function openLink(
  event: MouseEvent | KeyboardEvent,
  target: LinkTarget,
  actions: RichActions,
  room: Room | null,
) {
  if (
    !(event.currentTarget instanceof Element) ||
    !event.currentTarget.isConnected
  ) {
    event.preventDefault();
    return;
  }
  if (
    ("button" in event && event.button !== 0) ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  if (target.kind === "message") {
    event.preventDefault();
    event.stopPropagation();
    actions.navigate(target.id);
  } else if (target.kind === "thread" || target.kind === "document") {
    if (actions.navigateRich) {
      event.preventDefault();
      event.stopPropagation();
      actions.navigateRich({ kind: target.kind, id: target.id });
    }
  } else if (target.kind === "app") {
    if (actions.openAppLink) {
      event.preventDefault();
      event.stopPropagation();
      actions.openAppLink(target.link);
    } else if (
      actions.navigateRich &&
      target.link.room === room?.id &&
      target.link.thread !== undefined &&
      target.link.message === undefined
    ) {
      // A thread of the open room (an `#e<id>` chip) where only thread navigation is wired.
      event.preventDefault();
      event.stopPropagation();
      actions.navigateRich({ kind: "thread", id: target.link.thread });
    }
  } else if (target.kind === "file") {
    if (target.attachment) {
      event.preventDefault();
      event.stopPropagation();
      actions.openFile(target.attachment);
    } else if (actions.openFileReference) {
      event.preventDefault();
      event.stopPropagation();
      actions.openFileReference(target.file);
    }
  }
}
