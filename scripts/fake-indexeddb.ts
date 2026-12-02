// A small in-memory IndexedDB for tests (the part the room cache uses: one database, one store by keyPath "id",
// async callbacks). Test code only: fake-indexeddb was not added (docs/agents_deliberate_decisions.md).
/** The part of IndexedDB the store uses: one database, one store by keyPath "id", async callbacks. */
export function fakeIndexedDb() {
  const rows = new Map<string, unknown>();
  const later = (fn: () => void) => queueMicrotask(fn);
  // One transaction: it completes after its last request (a cursor counts until it ends).
  const store = (done: () => void) => {
    let open = 0;
    const settle = () => {
      if (--open === 0) later(done);
    };
    const track = <T>(fn: () => T) => {
      open++;
      const r: { result?: T } = {};
      later(() => {
        r.result = fn();
        settle();
      });
      return r;
    };
    return {
      get: (id: string) => track(() => rows.get(id)),
      put: (row: { id: string }) =>
        track(() => void rows.set(row.id, structuredClone(row))),
      delete: (id: string) => track(() => void rows.delete(id)),
      clear: () => track(() => rows.clear()),
      openCursor: () => {
        const ids = [...rows.keys()];
        let i = 0;
        const cursor: { result: unknown; onsuccess?: () => void } = {
          result: null,
        };
        open++;
        const step = () =>
          later(() => {
            const id = ids[i++];
            cursor.result =
              id === undefined
                ? null
                : {
                    value: rows.get(id),
                    delete: () => rows.delete(id),
                    continue: step,
                  };
            cursor.onsuccess?.();
            if (id === undefined) settle();
          });
        step();
        return cursor;
      },
    };
  };
  const db = {
    createObjectStore: () => ({}),
    transaction: () => {
      const tx: {
        oncomplete?: () => void;
        onerror?: () => void;
        onabort?: () => void;
        objectStore: () => unknown;
      } = {
        objectStore: () => objectStore,
      };
      const objectStore = store(() => tx.oncomplete?.());
      return tx;
    },
  };
  return {
    rows,
    idb: {
      open: () => {
        const r: {
          result: unknown;
          onupgradeneeded?: () => void;
          onsuccess?: () => void;
        } = { result: db };
        later(() => {
          r.onupgradeneeded?.();
          r.onsuccess?.();
        });
        return r;
      },
    } as unknown as IDBFactory,
  };
}
