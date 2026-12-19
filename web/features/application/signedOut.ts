// A session that ended (30 days after sign-in, src/auth.ts) must take the app to the sign-in page, whatever call sees
// it first. Before, only a 401 of /api/me did that: a tab in the background polls /api/rpc (room.here) and
// /api/org/rooms, never /api/me, so it kept getting 401s and showed a stale app.

/** How often a 401 elsewhere may ask /api/me again: one check covers a burst of failed calls. */
export const SESSION_CHECK_GAP_MS = 30_000;

/** True for a 401 of one of the app's own authenticated routes (same origin, /api/). /api/me is not one: its own 401
 *  already signs out (web/features/home/personal.ts). A call to another origin (the local runner) never counts. */
export function signedOutAnswer(
  input: RequestInfo | URL,
  status: number,
  origin: string,
): boolean {
  if (status !== 401) return false;
  let url: URL;
  try {
    url = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url,
      origin,
    );
  } catch {
    return false;
  }
  return (
    url.origin === origin &&
    url.pathname.startsWith("/api/") &&
    url.pathname !== "/api/me"
  );
}

type Fetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;
/** The app's fetch: a 401 of its own API calls `suspect`. The answer goes to the caller unchanged. */
export function watchSignedOut(
  fetcher: Fetch,
  origin: string,
  suspect: () => void,
): Fetch {
  return async (input, init) => {
    const response = await fetcher(input, init);
    if (signedOutAnswer(input, response.status, origin)) suspect();
    return response;
  };
}

/** One 401 is not enough to sign out (a deploy, a race with a sign-in in another tab): it asks /api/me, at most once
 *  per SESSION_CHECK_GAP_MS. A 401 there signs out through the usual path (denySession); a 200 changes nothing. */
export function createSessionCheck(options: {
  confirm: () => unknown;
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  let last = -Infinity;
  return () => {
    const at = now();
    if (at - last < SESSION_CHECK_GAP_MS) return;
    last = at;
    void options.confirm();
  };
}
