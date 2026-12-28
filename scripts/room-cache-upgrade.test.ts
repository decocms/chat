// The rooms saved before version 3 of the device's database go once (web/features/room-cache/store.ts), and nothing
// else does. scripts/room-cache-upgrade-browser.ts is the same with a real IndexedDB.
import { expect, test } from "bun:test";
import type { Room } from "../shared/room";
import { createRoomCache } from "../web/features/room-cache/store";
import { createAccountCache } from "../web/features/state/accountCache";

const ME = "ana@example.com";
const room = (id: string) =>
  ({ id, me: ME, messages: [], book: { title: id } }) as unknown as Room;
const settle = () => new Promise((done) => setTimeout(done, 10));
type Row = { id: string };
type Connection = { closed: boolean; onversionchange?: () => void };

/** The part of IndexedDB that the caches use, with its versions: an open with a higher version asks the other
 *  connections to close, is `blocked` while one stays, and goes on when the last one closes. */
function database(version = 0, names: string[] = []) {
  const stores = new Map(names.map((name) => [name, new Map<string, Row>()]));
  const connections = new Set<Connection>();
  const waiting: (() => void)[] = [];
  const state = { version };
  const later = (fn: () => void) => void setTimeout(fn, 0);
  const objectStore = (rows: Map<string, Row>, done?: () => void) => {
    const run = (fn: () => unknown) => {
      const request: { result?: unknown } = {};
      later(() => {
        request.result = fn();
        if (done) later(done);
      });
      return request;
    };
    return {
      get: (id: string) => run(() => rows.get(id)),
      put: (row: Row) => run(() => void rows.set(row.id, row)),
      delete: (id: string) => run(() => void rows.delete(id)),
      clear: () => run(() => rows.clear()),
    };
  };
  const connect = () => {
    const connection = {
      closed: false,
      objectStoreNames: { contains: (name: string) => stores.has(name) },
      createObjectStore: (name: string) => void stores.set(name, new Map()),
      transaction(name: string) {
        if (connection.closed) throw new Error("InvalidStateError");
        const tx: { oncomplete?: () => void; objectStore: () => unknown } = {
          objectStore: () =>
            objectStore(stores.get(name)!, () => tx.oncomplete?.()),
        };
        return tx;
      },
      close() {
        connection.closed = true;
        connections.delete(connection);
        if (!connections.size) for (const go of waiting.splice(0)) go();
      },
    };
    connections.add(connection);
    return connection;
  };
  const idb = {
    open(_name: string, wanted: number) {
      const request: Record<string, unknown> & {
        [on: `on${string}`]: ((event?: unknown) => void) | undefined;
      } = {};
      const finish = () => {
        const oldVersion = state.version;
        request.result = connect();
        if (oldVersion < wanted) {
          state.version = wanted;
          request.transaction = {
            objectStore: (name: string) => objectStore(stores.get(name)!),
          };
          request.onupgradeneeded?.({ oldVersion });
        }
        later(() => later(() => request.onsuccess?.()));
      };
      later(() => {
        if (wanted < state.version) return request.onerror?.();
        if (wanted > state.version) {
          for (const open of [...connections]) open.onversionchange?.();
          if (connections.size) {
            waiting.push(finish);
            return request.onblocked?.();
          }
        }
        finish();
      });
      return request;
    },
  } as unknown as IDBFactory;
  return {
    idb,
    state,
    connect,
    rows: (name: string) => stores.get(name)!,
  };
}
const now = Date.now();
const saved = (id: string) => ({
  id,
  account: ME,
  room: room(id),
  savedAt: now,
});
const account = {
  id: "account",
  key: "k",
  v: 1,
  savedAt: now,
  me: { email: ME, books: [] },
  inbox: null,
};
const caches = (idb: IDBFactory) => ({
  rooms: createRoomCache(idb, { schedule: (fn) => fn() }),
  account: createAccountCache(idb),
});

for (const version of [1, 2])
  test(`version ${version}: the saved rooms go, the account's copy stays, and the next save works`, async () => {
    const db = database(
      version,
      version === 1 ? ["rooms"] : ["rooms", "account"],
    );
    db.rows("rooms").set("old", saved("old"));
    if (version === 2) db.rows("account").set("account", account);
    const first = caches(db.idb);
    // As the page does: the account's copy is read first (web/main.ts).
    expect((await first.account.load("k"))?.me.email ?? null).toBe(
      version === 2 ? ME : null,
    );
    expect(await first.rooms.load(ME, "old")).toBeNull();
    expect(db.rows("rooms").size).toBe(0);
    first.rooms.save(ME, room("new"));
    await settle();

    const second = caches(db.idb);
    expect((await second.rooms.load(ME, "new"))?.id).toBe("new");
    if (version === 2)
      expect((await second.account.load("k"))?.me.email).toBe(ME);
  });

test("a tab with version 2 lets go, and does not write its rooms again", async () => {
  const db = database(2, ["rooms", "account"]);
  db.rows("rooms").set("old", saved("old"));
  const old = db.connect() as Connection & ReturnType<typeof db.connect>;
  old.onversionchange = () => old.close();
  const tab = caches(db.idb);
  expect(await tab.rooms.load(ME, "old")).toBeNull();
  expect(db.state.version).toBe(3);
  expect(() => old.transaction("rooms")).toThrow();
  // A page with the old app that starts now: the browser refuses its version.
  const refused = await new Promise((done) => {
    const request = db.idb.open("deco-room-cache", 2);
    request.onsuccess = () => done(false);
    request.onerror = () => done(true);
  });
  expect(refused).toBe(true);
  tab.rooms.save(ME, room("new"));
  await settle();
  expect([...db.rows("rooms").keys()]).toEqual(["new"]);
});

test("a tab that does not let go: memory only, and the saves work when it closes", async () => {
  const db = database(1, ["rooms"]);
  db.rows("rooms").set("old", saved("old"));
  const old = db.connect();
  const tab = caches(db.idb);
  expect(await tab.account.load("k")).toBeNull();
  expect(await tab.rooms.load(ME, "old")).toBeNull();
  tab.rooms.save(ME, room("early"));
  await settle();
  expect([...db.rows("rooms").keys()]).toEqual(["old"]);
  old.close();
  await settle();
  expect(db.rows("rooms").size).toBe(0);
  tab.rooms.save(ME, room("new"));
  await settle();
  expect((await tab.rooms.load(ME, "new"))?.id).toBe("new");
  expect([...db.rows("rooms").keys()]).toEqual(["new"]);
});
