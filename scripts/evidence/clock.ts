// The Worker's clock in an evidence run (imported first by the wrapper that scripts/evidence/prepare.ts writes).
// It runs at the normal speed from the moment that the run sets, so two builds write the same minute. The moment is in
// the future, so no Durable Object alarm fires in a run (docs/evidence.md, "Not covered").
const RealDate = Date;
let offset = 0;

class EvidenceDate extends RealDate {
  constructor(...args: [] | [number | string | Date]) {
    if (args.length === 0) super(EvidenceDate.now());
    else super(...(args as [number]));
  }
  static override now() {
    return RealDate.now() + offset;
  }
}
globalThis.Date = EvidenceDate as DateConstructor;

/** `GET /__evidence/clock?at=<ms>`: from now on, the Worker's time counts from `at`. */
export function clockRoute(request: Request): Response | null {
  const url = new URL(request.url);
  if (url.pathname !== "/__evidence/clock") return null;
  const at = Number(url.searchParams.get("at"));
  if (at) offset = at - RealDate.now();
  return Response.json({ now: Date.now() });
}
