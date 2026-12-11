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
    expect(get(h.inbox.state).threads).toEqual([]);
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
test("the Inbox reads 10 threads, the next 10 on loadMore (once each), and a later read keeps the pages you scrolled to", async () => {
  const calls: { limit?: number; cursor?: string | null }[] = [];
  const page = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => thread(`e${from + i}`));
  const h = await fixture(undefined, async (_signal, query) => {
    calls.push({ limit: query?.limit, cursor: query?.cursor });
    if (query?.cursor === "c1")
      // One row of the first page again (it moved): it is not listed twice.
      return { threads: [...page(9, 1), ...page(10, 5)], next: null };
    return { threads: page(0, query?.limit ?? 10), next: "c1" };
  });
  h.inbox.open();
  await settle();
  const binding = get(h.inbox.state).binding!;
  expect(calls[0]).toEqual({ limit: 10, cursor: undefined });
  expect(get(h.inbox.state).threads).toHaveLength(10);
  expect(get(h.inbox.state).next).toBe("c1");
  await h.inbox.loadMore(binding);
  expect(calls[1]).toEqual({ limit: 10, cursor: "c1" });
  expect(get(h.inbox.state).threads).toHaveLength(15);
  expect(get(h.inbox.state).next).toBeNull();
  // Nothing more to load: no call.
  await h.inbox.loadMore(binding);
  expect(calls).toHaveLength(2);
  // A read after a change asks for as many rows as the list shows.
  await h.inbox.refresh(binding);
  expect(calls[2]).toEqual({ limit: 15, cursor: undefined });
  h.dispose();
});
