/** A set of keys that is never changed: a new key gives a new set. */
export const NONE: ReadonlySet<string> = new Set();
export const withKey = (keys: ReadonlySet<string>, key: string) =>
  new Set([...keys, key]) as ReadonlySet<string>;
