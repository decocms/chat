// The two outside services that a scenario needs. The check of an HTML file finds nothing bad (`DECISION_API` of the
// scenario, src/decision-provider.ts). The call service gives a session, and nothing more. The ring, the
// refusal and the call's line are the app's own. No sound or picture goes anywhere (docs/evidence.md, "Not covered").
const realFetch = globalThis.fetch;
let sessions = 0;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const address = new URL(input instanceof Request ? input.url : input);
  if (address.href === "http://127.0.0.1:9/api/alpha/decisions") {
    const { questions } = JSON.parse(String(init?.body)) as {
      questions: Record<string, unknown>;
    };
    return Promise.resolve(
      Response.json({
        answers: Object.fromEntries(
          Object.keys(questions).map((question) => [question, { noul: 0 }]),
        ),
      }),
    );
  }
  return address.hostname === "rtc.live.cloudflare.com" &&
    address.pathname.endsWith("/sessions/new")
    ? Promise.resolve(Response.json({ sessionId: `evidence-${++sessions}` }))
    : realFetch(input, init);
}) as typeof fetch;
