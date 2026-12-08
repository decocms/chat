// The emojis you picked last, per account, first in the picker (Recentes). Kept in localStorage; a blocked storage
// only loses the row.
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

/** How many recent emojis the picker keeps: two rows of the grid. */
export const RECENT_EMOJIS = 16;
const key = (account: string) => `vb.emoji.recent.${account}`;

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function recentEmojis(
  account: string | undefined,
  storage: Storage | null = browserStorage(),
): string[] {
  if (!account || !storage) return [];
  try {
    const value: unknown = JSON.parse(storage.getItem(key(account)) ?? "[]");
    return Array.isArray(value)
      ? value
          .filter((emoji): emoji is string => typeof emoji === "string")
          .slice(0, RECENT_EMOJIS)
      : [];
  } catch {
    return [];
  }
}

/** Puts the emoji first; returns the new list. */
export function rememberEmoji(
  account: string | undefined,
  emoji: string,
  storage: Storage | null = browserStorage(),
): string[] {
  if (!account || !storage) return [];
  const next = [
    emoji,
    ...recentEmojis(account, storage).filter((e) => e !== emoji),
  ].slice(0, RECENT_EMOJIS);
  try {
    storage.setItem(key(account), JSON.stringify(next));
  } catch {
    // Full or blocked storage: the pick still goes through.
  }
  return next;
}
