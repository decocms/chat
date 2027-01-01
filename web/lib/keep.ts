/**
 * `next` with each part that says the same as in `was` taken from `was`: the same object when all of it is equal. For
 * JSON that is read again and again (`/api/me`): a reader of a part that did not change does not run again.
 *
 * An item of a list is compared with the one that has the same `keyOf`, so a list in another order keeps its items; an
 * item without a key is compared by its place. The key only finds the pair: what is kept is always equal. Neither
 * value is changed.
 */
export function keepEqual<T>(
  was: unknown,
  next: T,
  keyOf: (item: unknown) => string | undefined = () => undefined,
): T {
  if (Object.is(was, next) || !isParts(was) || !isParts(next)) return next;
  if (Array.isArray(was) !== Array.isArray(next)) return next;
  let out: Parts | unknown[], same: boolean;
  if (Array.isArray(was) && Array.isArray(next)) {
    const before = new Map<string, unknown>();
    for (const item of was) {
      const key = keyOf(item);
      if (key !== undefined) before.set(key, item);
    }
    const list = was;
    out = next.map((item, index) => {
      const key = keyOf(item);
      return keepEqual(
        key === undefined ? list[index] : before.get(key),
        item,
        keyOf,
      );
    });
    same =
      out.length === list.length &&
      (out as unknown[]).every((item, index) => Object.is(item, list[index]));
  } else {
    const old = was as Parts,
      keys = Object.keys(next);
    const parts: Parts = {};
    for (const key of keys)
      parts[key] = keepEqual(old[key], (next as Parts)[key], keyOf);
    out = parts;
    same =
      keys.length === Object.keys(old).length &&
      keys.every((key) => key in old && Object.is(parts[key], old[key]));
  }
  return (same ? was : out) as T;
}
type Parts = Record<string, unknown>;
const isParts = (value: unknown): value is Parts =>
  typeof value === "object" && value !== null;
