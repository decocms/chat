const ROWS = ":scope > [data-thread-inbox-wrap]";
/** The rows of the list, as drawn (ListRow). */
export const drawnRows = (list: HTMLElement | null): Iterable<HTMLElement> =>
  list ? list.querySelectorAll<HTMLElement>(ROWS) : [];
