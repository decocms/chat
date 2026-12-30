/** TEMPORARY, remove from 2027-01-15. The thread prefetch, a trial that is gone, saved messages on the device in a
 *  database of its own. This deletes that database, once: the mark that the trial left says that there is one, and the
 *  mark goes only when the database is gone. An open tab with an older app can write both again, so it also runs at a
 *  sign-out, at the end of a session and for another account. */
const WINDOWS_DB = "deco-thread-windows";
const MARK = "deco-thread-prefetch";

export function dropThreadWindows(
  idb: IDBFactory | undefined,
  storage: Pick<Storage, "getItem" | "removeItem"> | null,
) {
  try {
    if (storage && storage.getItem(MARK) === null) return;
  } catch {
    /* No storage: nothing says that there is no database, so it is deleted. */
  }
  try {
    const request = idb?.deleteDatabase(WINDOWS_DB);
    if (request)
      request.onsuccess = () => {
        try {
          storage?.removeItem(MARK);
        } catch {
          /* The next start deletes it again. */
        }
      };
  } catch {
    /* No database. */
  }
}
