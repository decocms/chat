/** A plain click on a link that is still on the page: the app opens it in place, and the browser does not follow the
 *  link. False: the browser has it (a new tab, a download, a menu). */
export function opensInPlace(
  event: MouseEvent & { currentTarget: HTMLElement },
) {
  if (
    !event.currentTarget.isConnected ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0
  )
    return false;
  event.preventDefault();
  return true;
}
