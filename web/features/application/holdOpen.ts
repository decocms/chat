/**
 * The conversation open beside a list keeps its place while it is open (Gimenes #12846): a new message or the
 * "unread first" order moves the other rows, never the one you are reading. `anchor` is where it was when it opened;
 * once another one opens, it takes its normal place.
 */
export type OpenAnchor = { key: string; index: number } | null;

/** `sorted` with the open row put back at its anchored index (the others keep their order). */
export function holdOpen<T>(
  sorted: readonly T[],
  keyOf: (item: T) => string,
  anchor: OpenAnchor,
): T[] {
  if (!anchor) return [...sorted];
  const at = sorted.findIndex((item) => keyOf(item) === anchor.key);
  if (at < 0) return [...sorted];
  const out = [...sorted];
  const [open] = out.splice(at, 1);
  out.splice(Math.min(anchor.index, out.length), 0, open!);
  return out;
}

/** The anchor for `key` when it opens: its index in the list as drawn just before (else none). */
export function anchorOf<T>(
  drawn: readonly T[],
  keyOf: (item: T) => string,
  key: string | null,
): OpenAnchor {
  if (!key) return null;
  const index = drawn.findIndex((item) => keyOf(item) === key);
  return index < 0 ? null : { key, index };
}
