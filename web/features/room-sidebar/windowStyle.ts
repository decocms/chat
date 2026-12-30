/** The room sidebar's windowed thread list (InboxList): the space of the rows that are not drawn, above and below the
 *  drawn ones. Only the custom properties in scripts/style-policy.ts INBOX_WINDOW_PROPERTIES are written; the list's
 *  Tailwind padding classes read them. A Svelte action. */
export function windowStyle(
  list: HTMLElement,
  value: { before: number; after: number },
) {
  const apply = ({ before, after }: { before: number; after: number }) => {
    list.style.setProperty("--inbox-before", `${before.toFixed(2)}px`);
    list.style.setProperty("--inbox-after", `${after.toFixed(2)}px`);
  };
  apply(value);
  return { update: apply };
}
