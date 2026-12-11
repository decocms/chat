import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { createApplicationServices } from "../web/features/application/services";
import {
  createApplicationInbox,
  type InboxBinding,
} from "../web/features/application/inbox";
import { HomeFailure } from "../web/features/home/api";
import type { HomeApi } from "../web/features/home/api";
import { homeApi, me, manualClock, deferred, settle } from "./home-fixtures";
const wait = {
  book_id: "aaaaaa",
  room: "Room",
  ref: "m1",
  thread: "main",
  topic: null,
  author: "friend@test",
  author_name: "Friend",
  text: "Question",
  ts: 1,
};
async function fixture(
  resolve: HomeApi["resolve"] = async () => ({ ok: true }),
  inboxRead?: HomeApi["inboxThreads"],
  api: Partial<HomeApi> = {},
) {
  const timer = manualClock(),
    documents: string[] = [];
  let href = "https://vb.test/",
    canonical = me({ waits: [wait] }),
    reads = 0;
  const services = createApplicationServices({
    browser: {
      origin: "https://vb.test",
      href: () => href,
      history: {
        pushState(_data, _title, value) {
          href = new URL(String(value), href).href;
        },
        replaceState(_data, _title, value) {
          href = new URL(String(value), href).href;
        },
      },
      socketUrl: (path) => `wss://vb.test${path}`,
      visible: () => true,
      listenVisibility: () => () => {},
      listenPop: () => () => {},
      enqueue: queueMicrotask,
      navigateDocument: (value) => documents.push(value),
      reload() {},
      logoutPost: async () => ({ ok: true }),
      logoutWarning() {},
      logoutFailure() {},
      shellVersion: "development",
      clock: { ...timer.clock, now: () => 0 },
    },
    homeApi: homeApi({
      me: async () => {
        reads++;
        return canonical;
      },
      resolve,
      inboxThreads: inboxRead ?? (async () => ({ threads: [] })),
      ...api,
    }),
    pwa: () => ({
      account() {},
      alert() {},
      beforeLogout: async () => ({
        local: true,
        settled: true,
        confirmed: true,
      }),
      dispose() {},
    }),
    personalConnection: () => ({ start() {}, restart() {}, dispose() {} }),
    roomConnection: () => ({
      start() {},
      dispose() {},
      resync() {},
      send: () => true,
      request: async () => ({ ok: true }),
    }),
  });
  const inbox = createApplicationInbox(services, timer.clock);
  services.start();
  await settle();
  return {
    services,
    inbox,
    timer,
    reads: () => reads,
    documents,
    href: () => href,
    canonical(value: typeof canonical) {
      canonical = value;
    },
    dispose() {
      inbox.dispose();
      services.dispose();
    },
  };
}
test("Inbox callbacks own an exact account/opening and reject stale or absent canonical targets", async () => {
  let writes = 0;
  const h = await fixture(async () => {
    writes++;
    return { ok: true };
  });
  h.inbox.open();
  const a = get(h.inbox.state).binding!;
  h.inbox.close(a);
  h.inbox.open();
  const b = get(h.inbox.state).binding!;
  await h.inbox.resolve(a, wait);
  h.inbox.close(a);
  expect(get(h.inbox.state).binding === b).toBe(true);
  expect(writes).toBe(0);
  h.canonical(me({ waits: [] }));
  await h.services.personal.refresh();
  await h.inbox.resolve(b, wait);
  expect(writes).toBe(0);
  h.dispose();
});
test("late resolve completion cannot refresh another identity or opening", async () => {
  const late = deferred<{ ok: true }>(),
    h = await fixture(() => late.promise);
  h.inbox.open();
  const binding = get(h.inbox.state).binding!;
  const operation = h.inbox.resolve(binding, wait);
  await settle();
  h.inbox.close(binding);
  const before = h.reads();
  late.resolve({ ok: true });
  await operation;
  await settle();
  expect(h.reads()).toBe(before);
  expect(get(h.inbox.state).binding).toBe(null);
  h.dispose();
});
test("known global401 revokes the document; identity changes synchronously fence old Inbox callbacks", async () => {
  const h = await fixture(async () => {
    throw new HomeFailure("unauthenticated", 401);
  });
  h.inbox.open();
  await h.inbox.resolve(get(h.inbox.state).binding!, wait);
  expect(h.services.active()).toBe(false);
  expect(get(h.services.state).sessionDenied).toBe(true);
  expect(h.services.personal.peek()).toBe(null);
  expect(h.documents[0]).toContain("/login?");
  h.dispose();
  let writes = 0;
  const other = await fixture(async () => {
    writes++;
    return { ok: true };
  });
  other.inbox.open();
  const old = get(other.inbox.state).binding!;
  other.canonical(me({ email: "other@test", waits: [wait] }));
  await other.services.personal.refresh();
  await other.inbox.resolve(old, wait);
  expect(writes).toBe(0);
  expect(get(other.inbox.state).binding).toBe(null);
  other.dispose();
});
test("Inbox deadline settles an ignored-abort write without refreshing after its late ACK", async () => {
  const late = deferred<{ ok: true }>(),
    h = await fixture(() => late.promise);
  h.inbox.open();
  const operation = h.inbox.resolve(get(h.inbox.state).binding!, wait);
  const failure = operation.catch((error) =>
    error instanceof Error ? error.message : "unexpected",
  );
  await settle();
  const before = h.reads();
  h.timer.advance(20_000);
  expect(await failure).toBe("timeout");
  late.resolve({ ok: true });
  await settle();
  expect(h.reads()).toBe(before);
  h.dispose();
});

/** One thread of the Inbox (GET /api/inbox/threads). */
const thread = (id: string, title = `Thread ${id}`) => ({
  book_id: "aaaaaa",
  room: "Room",
  thread: id,
  title,
  why: ["wrote"],
  creator: "me@test.com",
  creator_agent: null,
  last: null,
  ts: 1,
  done: false,
  status: "todo",
  tasks: { done: 0, total: 0 },
});
type Threads = Awaited<ReturnType<HomeApi["inboxThreads"]>>;
test("Inbox ignored-abort read deadline permits explicit retry and ignores late older data", async () => {
  const first = deferred<Threads>();
  let reads = 0;
  const h = await fixture(undefined, async () =>
    ++reads === 1 ? first.promise : { threads: [thread("e1", "Fresh")] },
  );
  h.inbox.open();
  const binding = get(h.inbox.state).binding!;
  await settle();
  expect(get(h.inbox.state).phase).toBe("loading");
  h.timer.advance(20_000);
  await settle();
  expect(get(h.inbox.state).phase).toBe("error");
  expect(reads).toBe(1);
  await h.inbox.refresh(binding);
  expect(get(h.inbox.state).threads.map((t) => t.title)).toEqual(["Fresh"]);
  first.resolve({ threads: [thread("e1", "Old")] });
  await settle();
  expect(get(h.inbox.state).phase).toBe("ready");
  expect(get(h.inbox.state).threads.map((t) => t.title)).toEqual(["Fresh"]);
  h.dispose();
});
test("closed and replaced Inbox openings never accept late rows", async () => {
  const first = deferred<Threads>();
  let reads = 0;
  const h = await fixture(undefined, async () =>
    ++reads === 1 ? first.promise : { threads: [thread("e1", "Current")] },
  );
  h.inbox.open();
  const old = get(h.inbox.state).binding!;
  await settle();
  h.inbox.close(old);
  h.inbox.open();
  await settle();
  first.resolve({ threads: [thread("e9", "Old private thread")] });
  await settle();
  expect(get(h.inbox.state).threads.map((t) => t.title)).toEqual(["Current"]);
  h.dispose();
});
test("Inbox read401 clears document authority and late account reads cannot restore private data", async () => {
  const h = await fixture(undefined, async () => {
    throw new HomeFailure("unauthenticated", 401);
  });
  h.inbox.open();
  await settle();
  expect(h.services.active()).toBe(false);
  expect(get(h.inbox.state).threads).toEqual([]);
  h.dispose();
  const late = deferred<Threads>();
  const other = await fixture(undefined, () => late.promise);
  other.inbox.open();
  await settle();
  other.canonical(me({ email: "other@test", waits: [] }));
  await other.services.personal.refresh();
  late.resolve({ threads: [thread("e1")] });
  await settle();
  expect(get(other.inbox.state).binding).toBeNull();
  expect(get(other.inbox.state).threads).toEqual([]);
  other.dispose();
});
test("reentrant loading publication cannot start a replaced read or allocate its deadline", async () => {
  let reads = 0;
  const h = await fixture(undefined, async () => {
    reads++;
    return { threads: [thread("e1")] };
  });
  let replaced = false;
  const stop = h.inbox.state.subscribe((value) => {
    if (value.binding && value.phase === "loading" && !replaced) {
      replaced = true;
      void h.inbox.refresh(value.binding);
    }
  });
  h.inbox.open();
  await settle();
  expect(reads).toBe(1);
  expect(get(h.inbox.state).phase).toBe("ready");
  stop();
  h.dispose();
});
test("the threads read again once after /api/me's waits change (a burst is one read)", async () => {
  let reads = 0;
  const h = await fixture(undefined, async () => {
    reads++;
    return { threads: [thread("e1")] };
  });
  h.inbox.open();
  await settle();
  expect(reads).toBe(1);
  for (const text of ["a", "b", "c"]) {
    h.canonical(me({ waits: [{ ...wait, ref: "ue1", text }] }));
    await h.services.personal.refresh();
  }
  await settle();
  expect(reads).toBe(1);
  h.timer.advance(2000);
  await settle();
  expect(reads).toBe(2);
  h.dispose();
});
test("reentrant close publication cannot resurrect captured private opening after session loss or disposal", async () => {
  for (const effect of ["session", "dispose"] as const) {
    const h = await fixture();
    let armed = false;
    const stop = h.inbox.state.subscribe((value) => {
      if (armed && !value.binding) {
        armed = false;
        if (effect === "session") h.services.actions.sessionLost();
        else h.inbox.dispose();
      }
    });
    armed = true;
    h.inbox.open();
    await settle();
    expect(get(h.inbox.state).binding).toBeNull();
    expect(get(h.inbox.state).data).toEqual({
      waits: [],
      mentions: [],
      tasks: [],
      threads: [],
    });
    stop();
    h.dispose();
  }
});
test("reentrant new opening wins over the outgoing open", async () => {
  const h = await fixture(undefined, async () => ({
    threads: [thread("e1")],
  }));
  let armed = false,
    replacement: InboxBinding | null = null;
  const stop = h.inbox.state.subscribe((value) => {
    if (armed && !value.binding) {
      armed = false;
      h.inbox.open();
      replacement = get(h.inbox.state).binding;
    }
  });
  armed = true;
  h.inbox.open();
  await settle();
  expect(get(h.inbox.state).binding).toBe(replacement!);
  stop();
  h.dispose();
});
test("edited canonical wait replaces its row identity before old controls can navigate or resolve", async () => {
  let writes = 0;
  const h = await fixture(async () => {
    writes++;
    return { ok: true };
  });
  h.inbox.open();
  await settle();
  const binding = get(h.inbox.state).binding!,
    old = get(h.inbox.state).data.waits[0]!;
  const edited = { ...wait, text: "Replacement question", ts: 2 };
  h.canonical(me({ waits: [edited] }));
  await h.services.personal.refresh();
  const current = get(h.inbox.state).data.waits[0]!,
    before = h.href();
  expect(current === old).toBe(false);
  expect(current.text).toBe(edited.text);
  h.inbox.openWait(binding, old);
  await h.inbox.resolve(binding, old);
  expect(h.href()).toBe(before);
  expect(writes).toBe(0);
  await h.inbox.resolve(binding, current);
  expect(writes).toBe(1);
  await settle();
  const latest = get(h.inbox.state).data.waits[0]!;
  h.inbox.openWait(binding, latest);
  expect(h.href() !== before).toBe(true);
  h.dispose();
});

test("✓ (Ciente) on a thread's news (u<thread>) sends it and the row stays gone", async () => {
  const news = { ...wait, ref: "uep1", thread: "ep1", text: "News" };
  const sent: unknown[][] = [];
  const h = await fixture(async (...args) => {
    sent.push(args.filter((arg) => arg !== undefined));
    return { ok: true };
  });
  h.canonical(me({ waits: [news] }));
  h.services.personal.invalidate();
  await h.services.personal.refresh();
  h.inbox.open();
  await settle();
  const binding = get(h.inbox.state).binding!;
  const data = get(h.inbox.state).data;
  expect(data.waits.map((row) => row.ref)).toEqual(["uep1"]);
  h.inbox.resolveLater(binding, data.waits);
  expect(get(h.inbox.state).hidden).toEqual(["aaaaaa/uep1"]);
  h.canonical(me({ waits: [] }));
  h.timer.advance(5000);
  await settle();
  expect(sent).toEqual([["aaaaaa", "uep1"]]);
  const after = get(h.inbox.state);
  expect(after.hidden).toEqual([]);
  expect(after.data.waits).toEqual([]);
  h.dispose();
});
