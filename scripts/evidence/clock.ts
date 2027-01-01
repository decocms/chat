// The Worker's clock in an evidence run (imported first by the wrapper that scripts/evidence/prepare.ts writes).
// It runs at the normal speed from the moment that the run sets, so two builds write the same minute. The moment is in
// the future, so no Durable Object alarm fires in a run, except with the variable EVIDENCE_ALARMS (`withAlarms`).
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

type Alarms = {
  getAlarm(): Promise<number | null>;
  setAlarm(at: number | Date): Promise<void>;
};
/** A Durable Object whose alarms fire in this run: what it sets on the run's clock goes to workerd on the real one. */
export function withAlarms<Base extends new (ctx: never, env: never) => object>(
  base: Base,
): Base {
  return new Proxy(base, {
    construct(target, [ctx, env], self) {
      if ((env as { EVIDENCE_ALARMS?: string }).EVIDENCE_ALARMS === "on") {
        const storage = (ctx as { storage: Alarms }).storage,
          get = storage.getAlarm.bind(storage),
          set = storage.setAlarm.bind(storage);
        Object.defineProperties(storage, {
          getAlarm: {
            value: async () => {
              const at = await get();
              // The seed's alarms are in the run's future for workerd too: a new one goes before them.
              return at === null ? null : at + offset;
            },
          },
          setAlarm: {
            value: (at: number | Date) => set(Number(at) - offset),
          },
        });
      }
      return Reflect.construct(target, [ctx, env], self) as object;
    },
  });
}
