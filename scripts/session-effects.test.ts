// The sessions of the login, the cloud agents and the welcome, called from a page's effect: a method reads its own state
// with `peek()`, so it never makes that effect run again, and nothing is told after the page closed. Then `review()`,
// which ends a change with no known result.
//   bun test scripts/session-effects.test.ts
import { expect, test } from "bun:test";
import type { AgentsApi } from "../web/features/agents/api";
import { AgentsFailure } from "../web/features/agents/api";
import type { AuthApi } from "../web/features/auth/api";
import {
  createAccessSession,
  createConsentSession,
  createLoginSession,
} from "../web/features/auth/session";
import { createSandboxCredentials } from "../web/features/sandboxes/credentials";
import {
  createSandboxSession,
  sandboxIdentity,
  type SandboxCard,
} from "../web/features/sandboxes/session";
import { createWelcomeSession } from "../web/features/welcome/session";
import type { Reading } from "../web/lib/cell.svelte";

// The browser build's, as the modules under test (scripts/svelte-modules.ts).
const { effect_root, user_pre_effect, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    user_pre_effect(run: () => unknown): void;
    flush(): void;
  };
const settle = async () => {
  for (let i = 0; i < 80; i++) await Promise.resolve();
  flush();
};
/** A clock that moves only when a test says so. */
function stopped() {
  let id = 0;
  const due = new Map<number, { run: () => void; ms: number }>();
  return {
    now: () => 0,
    schedule(run: () => void, ms: number) {
      due.set(++id, { run, ms });
      return id;
    },
    cancel: (timer: unknown) => void due.delete(timer as number),
    waiting: () => due.size,
    /** Ends the waits of `ms`. */
    pass(ms: number) {
      for (const [timer, one] of [...due])
        if (one.ms === ms) {
          due.delete(timer);
          one.run();
        }
    },
  };
}
/** An answer that a test gives later. */
function answers() {
  const open: { yes(value: unknown): void; no(error: unknown): void }[] = [];
  return {
    ask: () => new Promise<never>((yes, no) => void open.push({ yes, no })),
    waiting: () => open.length,
    async yes(value: unknown) {
      open.shift()!.yes(value);
      await settle();
    },
    async no(error: unknown) {
      open.shift()!.no(error);
      await settle();
    },
  };
}

type Called = {
  state: Reading<unknown>;
  /** What the page's effect does; it can give back its own end. */
  run(): unknown;
  /** After the page closed. */
  after(): void;
};
const auth = {
  login: async () => ({}),
  access: async () => ({ state: "asked" }),
  consent: async () => ({}),
  ask: async () => {},
} as unknown as AuthApi;
const cloud = {
  sandboxes: async () => ({ connected: true, claude: true, sandboxes: [] }),
  saveKey: async () => ({}),
} as unknown as AgentsApi;
const called: Record<string, () => Called> = {
  "the login": () => {
    const one = createLoginSession(auth, "");
    return { state: one.state, run: () => void one.load(), after: one.dispose };
  },
  "the access": () => {
    const one = createAccessSession(auth, "r", false, () => {});
    return { state: one.state, run: () => void one.load(), after: one.dispose };
  },
  "the consent": () => {
    const one = createConsentSession(auth, "");
    return { state: one.state, run: () => void one.load(), after: one.dispose };
  },
  "the keys": () => {
    const one = createSandboxCredentials("a", cloud);
    return {
      state: one.state,
      run() {
        void one.write("key", "k");
        one.sync(true, true);
        one.review();
      },
      after: one.dispose,
    };
  },
  "the cloud agents": () => {
    const keys = createSandboxCredentials("a", cloud),
      one = createSandboxSession("a", "r", cloud, keys);
    return {
      state: one.state,
      run() {
        one.visible(true);
        void one.refresh(true);
        one.review();
      },
      after: one.dispose,
    };
  },
  "the welcome": () => {
    const one = createWelcomeSession(
      "a",
      null,
      false,
      {
        room: async () => ({ machines: [], mine: [] }),
        grants: async () => ({ agents: [] }),
      } as never,
      { smartInbox: async () => ({ id: "i", owner: "a" }) } as never,
    );
    return {
      state: one.state,
      run() {
        one.pick("claude");
        return one.watch(30_000);
      },
      after: () => one.skip(),
    };
  },
};
for (const [name, make] of Object.entries(called))
  test(`${name}: its methods do not run the effect that calls them again`, async () => {
    const one = make();
    let runs = 0,
      told = 0;
    const close = effect_root(() => {
      user_pre_effect(() => {
        if (++runs > 20) throw new Error("the effect runs for ever");
        return one.run();
      });
      user_pre_effect(() => {
        void one.state.current;
        told++;
      });
    });
    flush();
    await settle();
    expect(runs).toBe(1);
    expect(told).toBeGreaterThan(1);
    const before = told;
    close();
    one.after();
    await settle();
    expect(told).toBe(before);
  });

test("two writes in one tick: one run of the reader, with the last value", async () => {
  const welcome = createWelcomeSession("a", null),
    seen: unknown[] = [];
  const close = effect_root(() =>
    user_pre_effect(() => {
      const { pick, skipped } = welcome.state.current.progress;
      seen.push([pick, skipped]);
    }),
  );
  flush();
  welcome.pick("claude");
  welcome.skip();
  flush();
  close();
  expect(seen).toEqual([
    [null, false],
    ["claude", true],
  ]);
});

test("a key with no known result: nothing else is sent until you review it, and a late list says nothing", async () => {
  const clock = stopped(),
    reply = answers();
  const keys = createSandboxCredentials(
    "a",
    { saveKey: reply.ask, removeKey: reply.ask } as unknown as AgentsApi,
    { clock },
  );
  const now = () => {
    const { phase, action, error, notice } = keys.state.peek();
    return [phase, action, error, notice];
  };
  keys.sync(false, false);
  void keys.write("key", "k");
  await settle();
  // Only a change with no known result can be reviewed.
  keys.review();
  expect(now()).toEqual(["pending", "key", "", ""]);
  await reply.yes({});
  clock.pass(10_000);
  expect(now()).toEqual(["unconfirmed", "key", "unconfirmed", ""]);
  await keys.write("remove-key");
  expect(reply.waiting()).toBe(0);
  keys.review();
  keys.sync(true, false);
  expect(now()).toEqual(["idle", null, "", ""]);
  void keys.write("remove-key");
  await settle();
  await reply.yes({});
  keys.sync(false, false);
  expect(now()).toEqual(["idle", null, "", "removed"]);
  expect(clock.waiting()).toBe(0);
});

test("a cloud agent's setup and removal with no known result end with the review", async () => {
  const clock = stopped(),
    change = answers(),
    list = answers();
  const api = {
    sandboxes: list.ask,
    setup: change.ask,
    remove: change.ask,
  } as unknown as AgentsApi;
  const cloud = createSandboxSession(
    "a",
    "r",
    api,
    createSandboxCredentials("a", api, { clock }),
    { clock },
  );
  const card = {
    id: "s1",
    name: "n",
    vm_id: "v",
    state: "running",
    ready: false,
  } as unknown as SandboxCard;
  const phase = () => cloud.state.peek().phase;
  const listed = async () => {
    while (list.waiting())
      await list.yes({ connected: true, claude: true, sandboxes: [card] });
  };
  cloud.visible(true);
  await settle();
  await listed();
  for (const operation of ["setup", "remove"] as const) {
    // The card on screen is of another machine.
    await cloud[operation]("s1", "other");
    expect(phase()).toBe("idle");
    void cloud[operation]("s1", sandboxIdentity(card));
    expect(cloud.state.peek()).toMatchObject({ phase: "pending", operation });
    await settle();
    await change.no(new AgentsFailure("x", 500));
    expect(phase()).toBe("unconfirmed");
    cloud.review();
    expect(phase()).toBe("idle");
    await listed();
    expect(phase()).toBe("idle");
  }
  cloud.dispose();
});
