const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;
/** The two say the same: plain data by what is in it, a function by itself. */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        key in b &&
        sameData(
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key],
        ),
    )
  );
}
/** Gives the value of before while the next one says the same, so its readers are not drawn again. */
export function createKeeper<T>() {
  let kept: T | undefined;
  return (next: T): T =>
    kept !== undefined && sameData(kept, next) ? kept : (kept = next);
}
