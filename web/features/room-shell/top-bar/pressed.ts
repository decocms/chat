/** The press is on a button that is still on the page, in the room that is open. */
export const pressed = (event: Event, current: () => boolean) =>
  current() &&
  event.currentTarget instanceof HTMLElement &&
  event.currentTarget.isConnected;
