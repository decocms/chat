// The adversarial cases of the design document, one by one, plus the private edit. `bun test scripts/thread-sync`.
import { expect, test } from "bun:test";
import { createDb } from "./sim/db";
import { createTab, newDb, testConfig, type Tab } from "./sim/manual";
import { createServer, type Msg, type ServerOptions } from "./sim/server";
import type { Key, Notice } from "./core/types";
import { MUTANTS, runSequence } from "./stress/world";

function start(
  rooms: Record<string, string[]>,
  options: Partial<ServerOptions> = {},
) {
  const server = createServer({ people: ["ana", "bia"], ...options });
  const notices: Record<string, Notice[]> = { ana: [], bia: [] };
  server.onNotice((person, notice) => notices[person]!.push(notice));
  for (const [room, threads] of Object.entries(rooms)) {
    server.allow(room, "ana");
    server.allow(room, "bia");
    for (const thread of threads) server.makeThread(room, thread);
  }
  const post = (key: Key, text: string, to?: string) =>
    server.change({
      t: "post",
      key,
      author: "bia",
      text,
      ...(to ? { to } : {}),
    })!;
  const take = (person = "ana") => notices[person]!.splice(0);
  return { server, post, take, notices };
}
const signIn = (tab: Tab, account = "ana") => {
  tab.send({ t: "login", account });
  tab.settle();
  return tab;
};
const texts = (tab: Tab) => tab.view().messages.map((m) => (m as Msg).text);

test("an edit out of order: one message, the last edit and reaction, and the version never goes back", () => {
  const { server, post, take } = start({ r: ["t"] }, { deltas: false });
  const id = post("r/t", "one");
  const db = newDb();
  const tab = signIn(createTab(server, db));
  tab.open("r/t");
  tab.settle();
  const v = db.windows.get("r/t")!.version;
  take();
  server.change({ t: "edit", key: "r/t", id, text: "two" });
  const [edited] = take();
  tab.notice(edited!);
  const old = tab.inFlight("demand")[0]!;
  tab.serve(old);
  server.change({ t: "react", key: "r/t", id, by: "bia" });
  const [reacted] = take();
  tab.notice(reacted!);
  tab.notice(edited!);
  // A second tab asks at v+2 and saves first; then the older answer lands.
  const other = signIn(createTab(server, db));
  other.open("r/t");
  other.settle();
  expect(db.windows.get("r/t")!.version).toBe(v + 2);
  tab.land(old);
  tab.commitAll();
  expect(db.windows.get("r/t")!.version).toBe(v + 2);
  tab.settle();
  expect(tab.view().version).toBe(v + 2);
  expect(tab.view().messages).toEqual([
    expect.objectContaining({ id, text: "two", reactions: { "+1": ["bia"] } }),
  ]);
});

test("an answer behind the notice: saved as what it is, the newer version stays missing, no second queue", () => {
  const { server, post, take } = start({ r: ["t"] });
  post("r/t", "one");
  const db = newDb();
  const tab = signIn(createTab(server, db));
  tab.open("r/t");
  tab.settle();
  const v = tab.view().version;
  take();
  post("r/t", "two");
  const [first] = take();
  tab.notice(first!);
  const asked = tab.inFlight("demand")[0]!;
  tab.serve(asked);
  post("r/t", "three");
  const [second] = take();
  tab.notice(second!);
  tab.notice(second!);
  expect(tab.inFlight()).toHaveLength(1);
  tab.land(asked);
  tab.commitAll();
  expect(db.windows.get("r/t")!.version).toBe(v + 1);
  expect(tab.core.inspect().rows.get("r/t")).toMatchObject({
    have: v + 1,
    version: v + 2,
  });
  const before = tab.windows("r/t").length;
  tab.settle();
  expect(tab.windows("r/t")).toHaveLength(before + 1);
  expect(texts(tab)).toEqual(["one", "two", "three"]);
});

test("a removed message leaves the window, the saved history and the snippet; a late old page does not bring it back", () => {
  const { server, post } = start({ r: ["t"] });
  const config = testConfig({ window: 2 });
  post("r/t", "a");
  const b = post("r/t", "b");
  post("r/t", "c");
  const db = createDb<Msg>(config);
  const tab = signIn(createTab(server, db, config));
  tab.open("r/t");
  tab.settle();
  tab.send({ t: "older" });
  tab.settle();
  expect(texts(tab)).toEqual(["a", "b", "c"]);
  // A second reader has only b,c and asks for the page under them. It is read before the change and lands after it.
  const db2 = createDb<Msg>(config);
  const late = signIn(createTab(server, db2, config));
  late.open("r/t");
  late.settle();
  late.send({ t: "older" });
  const page = late.inFlight("demand")[0]!;
  late.serve(page);
  // The page that contains b: as if the reader had only c.
  const withB = {
    ...(page.answer as Extract<typeof page.answer, { t: "page" }>),
    messages: server.messages("r/t", "ana").slice(0, 2),
  };
  server.change({ t: "delete", key: "r/t", id: b });
  post("r/t", "d");
  for (const t of [tab, late]) {
    t.send({ t: "resume" });
    while (t.txs.length || t.inFlight().some((r) => r !== page))
      if (t.txs.length) t.commit();
      else t.land(t.inFlight().find((r) => r !== page)!);
  }
  expect(texts(tab)).toEqual(["a", "c", "d"]);
  late.land(page, withB);
  late.settle();
  for (const store of [db, db2]) {
    const saved = JSON.stringify([...store.windows, ...store.rows]);
    expect(saved).not.toContain('"text":"b"');
  }
  expect(db.rows.get("r/t")!.snippet!.text).toBe("d");
  expect(texts(late)).not.toContain("b");
  // The history that is still there stays reachable.
  late.send({ t: "older" });
  late.settle();
  expect(texts(late)).toEqual(["a", "c", "d"]);
});

test("the snippet of the last message goes when that message is removed", () => {
  const { server, post } = start({ r: ["t"] });
  post("r/t", "a");
  const b = post("r/t", "b");
  const db = newDb();
  const tab = signIn(createTab(server, db));
  tab.open("r/t");
  tab.settle();
  server.change({ t: "delete", key: "r/t", id: b });
  tab.send({ t: "resume" });
  tab.settle();
  expect(db.rows.get("r/t")!.snippet!.text).toBe("a");
  expect(tab.core.inspect().rows.get("r/t")!.snippet!.text).toBe("a");
});

test("access lost and given back: no late answer returns to the screen or the store", () => {
  const { server, post, take } = start({ r: ["main", "t"] });
  post("r/main", "secret main");
  post("r/t", "secret t");
  const db = newDb();
  const one = createTab(server, db),
    two = createTab(server, db);
  for (const tab of [one, two]) {
    tab.send({ t: "login", account: "ana" });
    tab.commitAll();
    tab.land(tab.inFlight("list")[0]!);
    tab.commitAll();
  }
  one.open("r/main");
  two.open("r/t");
  const slow = one.inFlight("demand")[0]!;
  one.serve(slow);
  two.settle();
  expect(texts(two)).toEqual(["secret t"]);
  take();
  server.deny("r", "ana");
  const [lost] = take();
  // Tab two sleeps and never gets the notice.
  one.notice(lost!);
  expect(one.view().status).toBe("unavailable");
  one.commitAll();
  one.land(slow);
  one.commitAll();
  expect(db.windows.size).toBe(0);
  expect(one.view().messages).toEqual([]);
  // Tab two wakes up: it hides its copy until the store answers.
  two.send({ t: "resume" });
  expect(two.view()).toMatchObject({ status: "loading", messages: [] });
  two.commit();
  expect(two.view().messages).toEqual([]);
  two.settle();
  expect(two.view().status).toBe("unavailable");
  // Back in, with other content. The answer of the old access lands last.
  server.allow("r", "ana");
  server.change({ t: "edit", key: "r/main", id: 1, text: "new main" });
  one.send({ t: "resume" });
  one.settle();
  one.land(slow);
  one.settle();
  expect(texts(one)).toEqual(["new main"]);
  expect(JSON.stringify([...db.windows])).not.toContain("secret main");
});

test("another account: a late write of the first one is refused", () => {
  const { server, post } = start({ r: ["t"] });
  post("r/t", "for ana", "ana");
  const db = newDb();
  const tab = createTab(server, db);
  tab.send({ t: "login", account: "ana" });
  tab.commitAll();
  tab.land(tab.inFlight("list")[0]!);
  tab.commitAll();
  tab.open("r/t");
  tab.land(tab.inFlight("demand")[0]!);
  // The transaction is queued, and it runs after another tab changed the account.
  const write = tab.txs.find((t) => t.op.op === "window")!;
  const other = createTab(server, db);
  other.send({ t: "login", account: "bia" });
  other.settle();
  expect(db.run(write.op).status).toBe("denied");
  expect(JSON.stringify([...db.windows, ...db.rows])).not.toContain("for ana");
  // The first tab finds out and shows nothing.
  tab.commitAll();
  expect(tab.view()).toMatchObject({ status: "none", messages: [] });
});

test("two tabs: a stuck background download does not hold another open; a late commit does not overwrite", () => {
  const { server, post } = start({ r: ["x", "y"] });
  post("r/x", "x1");
  post("r/y", "y1");
  const db = newDb();
  const leader = createTab(server, db),
    other = createTab(server, db);
  for (const tab of [leader, other]) {
    tab.send({ t: "login", account: "ana" });
    tab.commitAll();
    tab.land(tab.inFlight("list")[0]!);
    tab.commitAll();
  }
  leader.send({ t: "leader", on: true });
  const stuck = leader.inFlight("background")[0]!;
  const key = (stuck.call as { key: Key }).key;
  leader.serve(stuck);
  // One search in the background for all tabs: the other tab does none.
  expect(other.inFlight("background")).toHaveLength(0);
  other.open(key);
  other.settle();
  expect(other.view().status).toBe("ready");
  post(key, "newer");
  other.send({ t: "resume" });
  other.settle();
  const version = db.windows.get(key)!.version;
  // The leader was suspended; its answer is saved late. The commit messages between the tabs were lost.
  leader.land(stuck);
  leader.commitAll();
  expect(db.windows.get(key)!.version).toBe(version);
  expect(texts(other)).toEqual([key.at(-1) + "1", "newer"]);
});

test("two tabs open the same unread thread at the same time: two searches (accepted), one saved copy", () => {
  const { server, post } = start({ r: ["x"] });
  post("r/x", "x1");
  const db = newDb();
  const tabs = [createTab(server, db), createTab(server, db)];
  for (const tab of tabs) signIn(tab);
  for (const tab of tabs) tab.open("r/x");
  expect(tabs.flatMap((t) => t.windows("r/x"))).toHaveLength(2);
  for (const tab of tabs) tab.settle();
  expect(db.windows.size).toBe(1);
});

test("a write that is aborted leaves the version missing; a write with no message to the other tabs is found", () => {
  const { server, post } = start({ r: ["t"] });
  post("r/t", "one");
  const db = newDb();
  const tab = signIn(createTab(server, db));
  tab.open("r/t");
  tab.commit();
  tab.land(tab.inFlight("demand")[0]!);
  tab.commit("abort");
  expect(db.windows.size).toBe(0);
  // It is on screen from the answer; what is saved is still nothing.
  expect(texts(tab)).toEqual(["one"]);
  expect(tab.core.inspect().rows.get("r/t")!.have).toBe(0);
  const again = signIn(createTab(server, db));
  again.open("r/t");
  again.settle();
  expect(db.windows.get("r/t")!.version).toBe(again.view().version);
  const third = createTab(server, db);
  third.send({ t: "login", account: "ana" });
  third.open("r/t");
  third.commitAll();
  expect(texts(third)).toEqual(["one"]);
  expect(third.windows("r/t")).toHaveLength(0);
});

test("two rooms with a main, a list in pages that changes on the way, and a removed thread", () => {
  const { server, post } = start({
    a: ["main", "t1", "t2", "t3"],
    b: ["main", "t1", "old"],
  });
  const config = testConfig({ listPage: 2 });
  post("a/main", "main of a");
  post("b/main", "main of b");
  server.mark("b/old", "ana", { waiting: true });
  const db = createDb<Msg>(config);
  const tab = createTab(server, db, config);
  tab.send({ t: "login", account: "ana" });
  tab.commitAll();
  let pages = 0;
  while (tab.inFlight("list").length) {
    tab.land(tab.inFlight("list")[0]!);
    tab.commitAll();
    if (++pages === 1) post("b/t1", "it moves to the top between two pages");
    if (pages === 2) server.removeThread("a/t2");
  }
  expect(
    [...db.rows.values()]
      .filter((r) => !r.removed)
      .map((r) => r.key)
      .sort(),
  ).toEqual(["a/main", "a/t1", "a/t3", "b/main", "b/old", "b/t1"]);
  expect(db.rows.get("a/main")!.snippet!.text).toBe("main of a");
  expect(db.rows.get("b/main")!.snippet!.text).toBe("main of b");
  expect(db.rows.get("b/old")!.waiting).toBe(true);
  expect(db.rows.get("b/t1")!.unread).toBe(true);
});

test("a gap of 500 notices with 300 posts in a cold thread: one list, one search; the open goes first", () => {
  const { server, post, take } = start({ r: ["cold", "hot", "x"] });
  const db = newDb();
  const tab = signIn(createTab(server, db));
  tab.send({ t: "leader", on: true });
  tab.settle();
  take();
  for (let i = 0; i < 300; i++) post("r/cold", `c${i}`);
  for (let i = 0; i < 200; i++) post("r/x", `x${i}`);
  post("r/hot", "h");
  const from = tab.requests.length;
  tab.send({ t: "resume" });
  tab.commitAll();
  while (tab.inFlight("list").length) {
    tab.land(tab.inFlight("list")[0]!);
    tab.commitAll();
  }
  tab.open("r/hot");
  // The open has its own request at once, whatever the background does.
  expect(
    tab.inFlight().some((r) => r.call.t === "window" && r.call.key === "r/hot"),
  ).toBe(true);
  tab.settle();
  const made = tab.requests.slice(from);
  expect(made.filter((r) => r.call.t === "list")).toHaveLength(1);
  expect(
    made.filter((r) => r.call.t === "window" && r.call.key === "r/cold"),
  ).toHaveLength(1);
  expect(db.windows.get("r/cold")!.messages.map((m) => m.text)).toEqual([
    "c297",
    "c298",
    "c299",
  ]);
});

test("a private edit for Ana: Bia's version, list, notices and next version number do not move", () => {
  const { server, post, take, notices } = start({ r: ["t"] });
  post("r/t", "for all");
  const secret = post("r/t", "only ana", "ana");
  take("ana");
  take("bia");
  const look = (person: string) => ({
    version: server.versionFor("r/t", person),
    truth: [...server.truth(person).rows],
    seq: server.truth(person).seq,
    list: server.answer(person, {
      t: "list",
      after: 0,
      before: null,
      whole: [],
      limit: 10,
    }),
    window: server.answer(person, {
      t: "window",
      key: "r/t",
      since: 0,
      limit: 10,
    }),
    delta: server.answer(person, {
      t: "window",
      key: "r/t",
      since: 1,
      limit: 10,
    }),
  });
  const bia = look("bia"),
    ana = look("ana");
  const db = newDb();
  const tab = signIn(createTab(server, db), "bia");
  tab.open("r/t");
  tab.settle();
  const asked = tab.requests.length;
  for (const change of [
    () =>
      server.change({
        t: "edit",
        key: "r/t",
        id: secret,
        text: "only ana, again",
      }),
    () => server.change({ t: "react", key: "r/t", id: secret, by: "ana" }),
    () => post("r/t", "one more for ana", "ana"),
    () => server.change({ t: "delete", key: "r/t", id: secret }),
  ]) {
    change();
    expect(notices.bia).toEqual([]);
    expect(look("bia")).toEqual(bia);
  }
  expect(server.versionFor("r/t", "ana")).toBe(ana.version + 4);
  expect(take("ana")).toHaveLength(4);
  // No hole in the numbers either: Bia's next version is one more.
  post("r/t", "for all again");
  expect(server.versionFor("r/t", "bia")).toBe(bia.version + 1);
  expect(tab.requests).toHaveLength(asked);
  expect(JSON.stringify([...db.windows, ...db.rows])).not.toContain("only ana");
});

test("a downloaded thread opens with no request", () => {
  const { server, post } = start({ r: ["a", "b"] });
  post("r/a", "one");
  const db = newDb();
  const tab = signIn(createTab(server, db));
  tab.send({ t: "leader", on: true });
  tab.settle();
  const before = tab.requests.length;
  tab.open("r/a");
  tab.commitAll();
  expect(texts(tab)).toEqual(["one"]);
  expect(tab.requests).toHaveLength(before);
});

test("with a confirmation: the saved copy waits for the server's yes, and each no has its own screen", () => {
  const { server, post } = start({ r: ["a"], q: ["a"] });
  post("r/a", "one");
  post("q/a", "two");
  const config = testConfig({ confirmMs: 60_000 });
  const db = newDb(config);
  const first = signIn(createTab(server, db, config));
  first.send({ t: "leader", on: true });
  first.settle();
  // The page opens again: everything is saved, and nothing shows before an answer.
  const tab = createTab(server, db, config);
  tab.send({ t: "login", account: "ana" });
  tab.commitAll();
  tab.open("r/a");
  tab.commitAll();
  expect(tab.view()).toMatchObject({ status: "loading", messages: [] });
  tab.land(tab.inFlight("list")[0]!, { t: "fail", reason: "network" });
  expect(tab.view()).toMatchObject({ status: "offline", messages: [] });
  tab.wait(2000);
  tab.land(tab.inFlight("list")[0]!);
  expect(texts(tab)).toEqual(["one"]);
  tab.settle();
  // Confirmed a moment ago: the other room opens with no request.
  const before = tab.requests.length;
  tab.open("q/a");
  tab.commitAll();
  expect(texts(tab)).toEqual(["two"]);
  expect(tab.requests).toHaveLength(before);
  // Too long ago: it asks first.
  tab.wait(61_000);
  tab.open("r/a");
  tab.commitAll();
  expect(tab.view()).toMatchObject({ status: "loading", messages: [] });
  tab.settle();
  expect(texts(tab)).toEqual(["one"]);
  // The tab sleeps, the room is lost, and no notice comes. An answer asked before the wake-up is not a yes.
  tab.notice({ t: "access", room: "q", allowed: true });
  const old = tab.inFlight("list")[0]!;
  tab.serve(old);
  server.deny("r", "ana");
  tab.send({ t: "resume" });
  expect(tab.view()).toMatchObject({ status: "loading", messages: [] });
  tab.land(old);
  tab.commitAll();
  expect(tab.view().messages).toEqual([]);
  tab.settle();
  expect(tab.view()).toMatchObject({ status: "unavailable", messages: [] });
  expect([...db.windows.keys()]).toEqual(["q/a"]);
  // The sign-in ended: hidden, not deleted, and nothing more goes out.
  tab.open("q/a");
  tab.settle();
  expect(texts(tab)).toEqual(["two"]);
  tab.send({ t: "resume" });
  tab.land(tab.inFlight("list")[0]!, { t: "fail", reason: "credential" });
  tab.commitAll();
  tab.wait(100_000);
  expect(tab.view()).toMatchObject({ status: "credential", messages: [] });
  expect(tab.inFlight()).toEqual([]);
  expect([...db.windows.keys()]).toEqual(["q/a"]);
  tab.send({ t: "resume" });
  tab.settle();
  expect(texts(tab)).toEqual(["two"]);
});

test("random sequences end with the server's copy, and each planted bug is found", () => {
  for (let seed = 1; seed <= 1500; seed++)
    expect(runSequence(seed).failure).toBeUndefined();
  for (const mutant of MUTANTS) {
    let found = 0;
    for (let seed = 1; seed <= 1500 && !found; seed++)
      if (runSequence(seed, mutant).failure) found = seed;
    expect({ mutant, found: found > 0 }).toEqual({ mutant, found: true });
  }
}, 60_000);

test("an open with nothing saved asks for its messages at once, and does not wait for the list", () => {
  const { server, post } = start({ r: ["a"], q: ["a"] });
  post("r/a", "one");
  post("q/a", "two");
  const config = testConfig({ confirmMs: 60_000 });
  const fresh = () => {
    const db = newDb(config);
    const tab = createTab(server, db, config);
    tab.send({ t: "login", account: "ana" });
    tab.open("r/a");
    tab.commitAll();
    return { db, tab };
  };
  {
    const { db, tab } = fresh();
    // The messages come first: the server let this person read them, so they show. They are saved after the list.
    tab.land(tab.inFlight("demand")[0]!);
    expect(texts(tab)).toEqual(["one"]);
    tab.commitAll();
    expect(db.windows.size).toBe(0);
    tab.settle();
    expect(texts(tab)).toEqual(["one"]);
    expect([...db.windows.keys()]).toEqual(["r/a"]);
    expect(tab.requests.filter((r) => r.call.t === "window")).toHaveLength(1);
  }
  {
    // The list comes first.
    const { db, tab } = fresh();
    tab.land(tab.inFlight("list")[0]!);
    tab.commitAll();
    tab.settle();
    expect(texts(tab)).toEqual(["one"]);
    expect([...db.windows.keys()]).toEqual(["r/a"]);
    expect(tab.requests.filter((r) => r.call.t === "window")).toHaveLength(1);
  }
  {
    // Each no has its own screen, with either answer first.
    server.deny("r", "ana");
    const { db, tab } = fresh();
    tab.land(tab.inFlight("demand")[0]!);
    tab.settle();
    expect(tab.view()).toMatchObject({ status: "unavailable", messages: [] });
    expect(db.windows.size).toBe(0);
    server.allow("r", "ana");
    const other = fresh().tab;
    const list = other.inFlight("list")[0]!;
    other.land(other.inFlight("demand")[0]!);
    expect(texts(other)).toEqual(["one"]);
    other.land(list, { t: "fail", reason: "credential" });
    expect(other.view()).toMatchObject({ status: "credential", messages: [] });
  }
  {
    // The room was lost after the messages were read, and the list says so.
    const { db, tab } = fresh();
    tab.land(tab.inFlight("demand")[0]!);
    expect(texts(tab)).toEqual(["one"]);
    server.deny("r", "ana");
    tab.settle();
    expect(tab.view()).toMatchObject({ status: "unavailable", messages: [] });
    expect(db.windows.size).toBe(0);
    server.allow("r", "ana");
  }
  {
    // Meanwhile another tab was told that the room was lost, and then it came back. The messages are of the access
    // that ended, so they are read again.
    const { db, tab } = fresh();
    const other = createTab(server, db, config);
    other.send({ t: "login", account: "ana" });
    other.commitAll();
    tab.serve(tab.inFlight("demand")[0]!);
    server.deny("r", "ana");
    other.settle();
    server.allow("r", "ana");
    tab.land(tab.inFlight("list")[0]!);
    tab.commitAll();
    tab.settle();
    expect(texts(tab)).toEqual(["one"]);
    expect(tab.windows("r/a")).toHaveLength(2);
    expect([...db.windows.keys()]).toContain("r/a");
  }
  {
    // Asked before the tab slept: it says nothing about now.
    const { tab } = fresh();
    const old = tab.inFlight("demand")[0]!;
    tab.serve(old);
    server.deny("r", "ana");
    tab.send({ t: "resume" });
    expect(old.aborted).toBe(true);
    tab.settle();
    expect(tab.view()).toMatchObject({ status: "unavailable", messages: [] });
  }
});
