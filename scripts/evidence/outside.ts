// The one outside service that a scenario needs: the call service gives a session, and nothing more. The ring, the
// refusal and the call's line are the app's own. No sound or picture goes anywhere (docs/evidence.md, "Not covered").
const realFetch = globalThis.fetch;
let sessions = 0;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const address = new URL(input instanceof Request ? input.url : input);
  return address.hostname === "rtc.live.cloudflare.com" &&
    address.pathname.endsWith("/sessions/new")
    ? Promise.resolve(Response.json({ sessionId: `evidence-${++sessions}` }))
    : realFetch(input, init);
}) as typeof fetch;
