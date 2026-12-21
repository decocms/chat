// The end of a browser session on the person socket (/realtime): the Worker tells the Person DO when the session
// ends (src/auth.ts sessionUntil), the DO closes the socket then, and the app checks /api/me
// (web/features/application/signedOut.ts). Browser-safe.

/** The close code of an app socket whose browser session ended. */
export const SESSION_ENDED = 4401;
/** The app socket's tag for when its browser session ends (ms): `until:<ms>` (src/person.ts). */
export const UNTIL_TAG = "until:";
/** The session end that a socket's tags carry, or null (no tag: a native app's grant, or a socket from an older deploy). */
export const socketUntil = (tags: readonly string[]) => {
  const until = Number(
    tags.find((t) => t.startsWith(UNTIL_TAG))?.slice(UNTIL_TAG.length),
  );
  return Number.isFinite(until) && until > 0 ? until : null;
};
