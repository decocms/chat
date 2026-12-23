// What the old thread prefetch saved on a device goes (web/features/room-cache/threadWindows.ts). TEMPORARY, as that file.
import { expect, test } from "bun:test";
import { dropThreadWindows } from "../web/features/room-cache/threadWindows";

function device(mark: string | null) {
  const deleted: string[] = [];
  let request: { onsuccess?: () => void } = {};
  const idb = {
    deleteDatabase: (name: string) => (deleted.push(name), (request = {})),
  } as unknown as IDBFactory;
  const storage = {
    getItem: () => mark,
    removeItem: () => void (mark = null),
  };
  return {
    deleted,
    drop: () => dropThreadWindows(idb, storage),
    done: () => request.onsuccess?.(),
    mark: () => mark,
    idb,
  };
}

test("a device that never had them: nothing is opened or deleted", () => {
  const one = device(null);
  one.drop();
  expect(one.deleted).toEqual([]);
});

test("the database goes, and the mark only when it is gone", () => {
  const one = device("1");
  one.drop();
  expect(one.deleted).toEqual(["deco-thread-windows"]);
  // The page closed before it was done: the next start deletes it again.
  expect(one.mark()).toBe("1");
  one.drop();
  one.done();
  expect(one.mark()).toBeNull();
  one.drop();
  expect(one.deleted).toHaveLength(2);
});

test("with no storage to say it, the database is deleted; with no database, nothing fails", () => {
  const one = device(null);
  dropThreadWindows(one.idb, null);
  dropThreadWindows(one.idb, {
    getItem() {
      throw new Error("blocked");
    },
    removeItem() {},
  });
  expect(one.deleted).toHaveLength(2);
  dropThreadWindows(undefined, null);
});
