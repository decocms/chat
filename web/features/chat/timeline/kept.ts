/**
 * Gives the last value again while each of its fields (or items) is the same one, so what reads it does not run: a room
 * event gives a new room, and nearly every row stays as it was. For values that are never changed in place.
 */
export function kept<T extends object>(make: () => T): () => T {
  let last: T | undefined;
  return () => {
    const next = make();
    if (!last || !sameParts(last, next)) last = next;
    return last;
  };
}

function sameParts<T extends object>(a: T, b: T) {
  const keys = Object.keys(a) as (keyof T)[];
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.is(a[key], b[key]))
  );
}
