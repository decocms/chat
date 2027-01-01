import type { RichActions } from "../rich-text/types";
import type { FileViewer } from "./session";

/** The actions of the links in a file's text. They work only while this read (`ticket`) is the one on screen, and one
 *  that goes to another place closes the file first. */
export function ownedActions(
  controller: FileViewer,
  ticket: number,
  actions: RichActions,
  close: () => void,
): RichActions {
  const owned = () => controller.current(ticket);
  const leave = (callback: () => void) => {
    if (!owned()) return;
    close();
    if (!controller.deferNavigation(callback)) callback();
  };
  return {
    navigate: (id, thread) => leave(() => actions.navigate(id, thread)),
    openFile: (file) => {
      if (owned()) actions.openFile(file);
    },
    navigateRich: (target) => leave(() => actions.navigateRich?.(target)),
    openFileReference: (file) => {
      if (owned()) actions.openFileReference?.(file);
    },
    openAppLink: (link) => leave(() => actions.openAppLink?.(link)),
  };
}
