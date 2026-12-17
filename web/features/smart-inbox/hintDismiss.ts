// The banner "Ligue seu agent aqui" over the smart Inbox's composer (SmartReviewHint), closed with its ×. Kept per
// account and room on this device (localStorage "vb.smart.agent-hint.<email>"), as the deploy card's × (prodDismiss);
// never on the server.
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

const key = (account: string) => `vb.smart.agent-hint.${account}`;
/** How many rooms are kept (the oldest go first). A person has one smart Inbox; this only bounds old data. */
const KEPT = 20;

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function read(account: string, storage: Storage): string[] {
  try {
    const list: unknown = JSON.parse(storage.getItem(key(account)) ?? "[]");
    return Array.isArray(list)
      ? list.filter((k): k is string => typeof k === "string").slice(-KEPT)
      : [];
  } catch {
    return [];
  }
}

export function hintDismissed(
  account: string | undefined,
  room: string,
  storage: Storage | null = browserStorage(),
): boolean {
  return !!account && !!storage && read(account, storage).includes(room);
}

export function dismissHint(
  account: string | undefined,
  room: string,
  storage: Storage | null = browserStorage(),
) {
  if (!account || !storage) return;
  const next = [...read(account, storage).filter((r) => r !== room), room];
  try {
    storage.setItem(key(account), JSON.stringify(next.slice(-KEPT)));
  } catch {
    // A full or blocked storage: the banner comes back on the next load.
  }
}
