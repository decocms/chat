/** The event is from a control that is still in the page. */
export const fromPage = (event: MouseEvent) =>
  event.currentTarget instanceof HTMLElement && event.currentTarget.isConnected;
