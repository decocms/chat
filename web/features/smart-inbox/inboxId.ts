/**
 * Your smart Inbox's room id, asked from the server once per account (POST /api/smart-inbox). The id is derived on the
 * server with its secret (src/smartInbox.ts) and is not in /api/me, so the client asks for it. It never changes for an
 * account, so it is kept in this browser and the first answer is shared: the landing, the sidebar's search and their
 * remounts make one request together, not one each (#1429 made one per remount, and aborted it on unmount).
 */
const pending = new Map<string, Promise<string>>();
const key = (account: string) => `vb:smart-inbox:${account}`;

function stored(account: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key(account)) ?? null;
  } catch {
    return null;
  }
}

/** Keeps an id you already know (a smart Inbox room you are in). */
export function rememberSmartInboxId(account: string, id: string) {
  if (!pending.has(account)) pending.set(account, Promise.resolve(id));
  try {
    globalThis.localStorage?.setItem(key(account), id);
  } catch {
    /* No storage: kept for this page only. */
  }
}

/** The id: kept, or the one request in flight, or a new request. A failed request is asked again next time. The
 *  request has its own timeout and is never cancelled by the caller: a remount must not cancel it. */
export function smartInboxId(
  account: string,
  ask: (signal: AbortSignal) => Promise<{ id: string }>,
): Promise<string> {
  const kept = stored(account);
  if (kept) return Promise.resolve(kept);
  let request = pending.get(account);
  if (!request) {
    request = ask(AbortSignal.timeout(15_000)).then(
      ({ id }) => {
        rememberSmartInboxId(account, id);
        return id;
      },
      (error: unknown) => {
        pending.delete(account);
        throw error;
      },
    );
    pending.set(account, request);
  }
  return request;
}
