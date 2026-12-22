// Only for the tests: the part of IndexedDB that the preview uses, in memory. Values are copied in and out, writers
// wait for each other, and an aborted transaction writes nothing. A real browser is still a different thing.
type Data = Map<string, Map<string, unknown>>;
type Req = {
  result: unknown;
  error: unknown;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  onblocked?: (() => void) | null;
  onupgradeneeded?: (() => void) | null;
};
const request = (): Req => ({
  result: undefined,
  error: null,
  onsuccess: null,
  onerror: null,
});
const soon = (fn: () => void) => void setImmediate(fn);

export function memoryIndexedDb() {
  const dbs = new Map<
    string,
    { data: Data; queue: (() => void)[]; busy: boolean }
  >();
  const control = {
    /** Aborts the next transactions that write. */
    abortWrites: 0,
  };
  const connect = (
    name: string,
    db: { data: Data; queue: (() => void)[]; busy: boolean },
  ) => {
    let closed = false;
    const next = () => {
      if (db.busy) return;
      const run = db.queue.shift();
      if (run) ((db.busy = true), run());
    };
    return {
      name,
      onversionchange: null,
      close: () => void (closed = true),
      createObjectStore: (store: string) => void db.data.set(store, new Map()),
      transaction(_stores: string | string[], mode = "readonly") {
        if (closed) throw new Error("InvalidStateError");
        const asked: { req: Req; run: () => unknown }[] = [];
        let work: Data | null = null;
        const tx = {
          oncomplete: null as (() => void) | null,
          onabort: null as (() => void) | null,
          objectStore(store: string) {
            const ask = (run: (rows: Map<string, unknown>) => unknown) => {
              const req = request();
              asked.push({ req, run: () => run(work!.get(store)!) });
              return req;
            };
            const sorted = (rows: Map<string, unknown>) =>
              [...rows].sort(([a], [b]) => (a < b ? -1 : 1));
            const write = (run: (rows: Map<string, unknown>) => void) => {
              if (mode !== "readwrite") throw new Error("ReadOnlyError");
              return ask(run);
            };
            return {
              get: (key: string) =>
                ask((rows) => structuredClone(rows.get(key))),
              getAll: () =>
                ask((rows) => sorted(rows).map(([, v]) => structuredClone(v))),
              getAllKeys: () => ask((rows) => sorted(rows).map(([k]) => k)),
              put(value: unknown, key: string) {
                const copy = structuredClone(value);
                return write((rows) => void rows.set(key, copy));
              },
              delete: (key: string) => write((rows) => void rows.delete(key)),
              clear: () => write((rows) => rows.clear()),
            };
          },
        };
        const step = () => {
          const one = asked.shift();
          if (one) {
            one.req.result = one.run();
            one.req.onsuccess?.();
            // What a promise of this answer asks comes before the end.
            return soon(step);
          }
          const abort =
            mode === "readwrite" &&
            control.abortWrites > 0 &&
            control.abortWrites--;
          if (!abort && mode === "readwrite") db.data = work!;
          db.busy = false;
          if (abort) tx.onabort?.();
          else tx.oncomplete?.();
          next();
        };
        db.queue.push(() => {
          work = new Map(
            [...db.data].map(([name, rows]) => [name, new Map(rows)]),
          );
          soon(step);
        });
        soon(next);
        return tx;
      },
    };
  };
  const factory = {
    open(name: string) {
      const req = request();
      soon(() => {
        const fresh = !dbs.has(name);
        const db = dbs.get(name) ?? { data: new Map(), queue: [], busy: false };
        dbs.set(name, db);
        req.result = connect(name, db);
        if (fresh) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
    deleteDatabase(name: string) {
      const req = request();
      soon(() => {
        dbs.delete(name);
        req.onsuccess?.();
      });
      return req;
    },
    databases: async () =>
      [...dbs.keys()].map((name) => ({ name, version: 1 })),
  };
  return {
    factory: factory as unknown as IDBFactory,
    control,
    raw: () =>
      JSON.stringify(
        [...dbs].map(([n, d]) => [n, [...d.data].map(([s, r]) => [s, [...r]])]),
      ),
  };
}
