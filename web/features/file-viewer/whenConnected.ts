/** A press counts only while its button is in the page: one on its way out does nothing. */
export const whenConnected = (run: () => void) => (event: Event) => {
  const { currentTarget } = event;
  if (currentTarget instanceof Element && currentTarget.isConnected) run();
};
