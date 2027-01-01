// The room socket URL inside the Book, built by the worker's /ws/:id route (src/index.ts). Pure, for its test.
/** The room socket's URL inside the Book. t = the thread the app opens on; rc = a reconnect's previous close code
 *  (ws_state); peek=1 = a look from the Home Inbox (not a read); lite=1 = send hello, not state (the app reads the room over HTTP); since, at, eh, rev = the room the app
 *  already has (Book.resumeOf). The worker used to drop since/at/eh, so
 *  no open ever resumed and every one sent the whole room (Nov 2026). It dropped rev too, so every socket resume went
 *  by the clocks, not the change log (225 ws_state via=clock in a week, 0 via=log; 29/11/2026). Numbers only, and eh is a short hash. */
export function bookSocketUrl(
  id: string,
  query: (name: string) => string | undefined,
) {
  const digits = (name: string, max: number) =>
    (query(name) ?? "").replace(/\D/g, "").slice(0, max);
  const rc = digits("rc", 4),
    since = digits("since", 15),
    at = digits("at", 15),
    rev = digits("rev", 15);
  const eh = (query("eh") ?? "").replace(/[^\w-]/g, "").slice(0, 64);
  let url = `https://book/ws?book=${id}&t=${encodeURIComponent(query("t") ?? "main")}`;
  if (query("lite") === "1") url += "&lite=1";
  if (rc) url += `&rc=${rc}`;
  // rev 0 is a real position (a room with no change yet): only an absent rev is left out.
  if (since && at) url += `&since=${since}&at=${at}${eh ? `&eh=${eh}` : ""}${rev ? `&rev=${rev}` : ""}`;
  // ed=1: the app merges a resume's epics by id (Book.epicsDelta).
  if (query("ed") === "1") url += "&ed=1";
  // fp=1: the app merges a resume's files patch (Book.filesSince).
  if (query("fp") === "1") url += "&fp=1";
  // The call's own socket (Book.isCallSocket): it opens no room, only the call.
  if (query("call") === "1") url += "&call=1";
  // The Home Inbox's look at one item (Book.isPeekSocket): the room, live, but opening it is not reading it.
  if (query("peek") === "1") url += "&peek=1";
  // A look that reads its thread (Book.isReadingPeek): the Inbox's open thread.
  if (query("peek") === "1" && query("reads") === "1") url += "&reads=1";
  // The room opens on its threads list, over the thread `t` (Book.isCovered): open and online, and nothing is read.
  if (query("covered") === "1") url += "&covered=1";
  return url;
}
