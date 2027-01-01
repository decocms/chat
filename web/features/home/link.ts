/** The click asks the browser for a new tab or window: the link does it, not the app. */
export const opensElsewhere = (event: MouseEvent) =>
  event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
