/** The event's button, when it is still in the page. One on its way out does nothing. */
export function connected(event: Event) {
  const element = event.currentTarget;
  return element instanceof HTMLElement && element.isConnected ? element : null;
}
/** A press that counts only while its button is in the page. */
export const whenConnected = (run: () => void) => (event: Event) => {
  if (connected(event)) run();
};
