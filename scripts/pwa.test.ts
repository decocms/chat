import { describe, expect, test } from "bun:test";
import { get } from "svelte/store";
import {
  createPushReconciler,
  type Subscription,
} from "../web/features/notifications/reconcile";
import type { PushApi } from "../web/features/notifications/api";
import { createPushApi } from "../web/features/notifications/api";
import { notificationPolicy } from "../web/features/notifications/policy";
import {
  messagePath,
  notificationFrom,
  notificationSender,
  notificationText,
} from "../shared/notificationTitle";
import { createOnce, type Locks } from "../web/features/notifications/once";
import { pushSilent } from "../web/service-worker/payload";
import {
  ASKED_KEY,
  LEGACY_MUTE_KEY,
  NOTIFY_KEY,
  SOUND_KEY,
  enableDeviceNotifications,
  notificationAvailability,
  notificationOffer,
  readAsked,
  readDeviceAlerts,
} from "../web/features/notifications/device";
import { installOutcome } from "../web/features/pwa/platform";
import { notificationTarget } from "../web/service-worker/payload";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDevelopmentRequestPolicy } from "../web/build/developmentRequests";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
function fixture() {
  const calls: string[] = [];
  let subscription: Subscription | null = null;
  const port = {
    get: async () => subscription,
    subscribe: async () => {
      calls.push("browser:subscribe");
      const sub: Subscription = {
        endpoint: "https://push.example.test/device",
        toJSON: () => ({
          endpoint: sub.endpoint,
          keys: { p256dh: "public", auth: "auth" },
        }),
        unsubscribe: async () => {
          calls.push("browser:unsubscribe");
          if (subscription === sub) subscription = null;
          return true;
        },
      };
      subscription = sub;
      return sub;
    },
  };
  const api: PushApi = {
    key: async () => "key",
    subscribe: async () => {
      calls.push("server:subscribe");
      return { ok: true };
    },
    unsubscribe: async () => {
      calls.push("server:unsubscribe");
      return { ok: true };
    },
    test: async () => ({ ok: true, sent: 0 }),
  };
  return { calls, port, api };
}
describe("native push ownership", () => {
  test("disposal during either key-rotation await cannot start a new browser subscription", async () => {
    for (const phase of ["server", "browser"] as const) {
      const f = fixture(),
        entered = deferred<void>(),
        pending = deferred<void>();
      let rotate = false;
      const service = createPushReconciler(f.api, {
        ...f.port,
        matchesKey: () => !rotate,
      });
      try {
        await service.set("a@example.test", true);
        rotate = true;
        if (phase === "server")
          f.api.unsubscribe = async () => {
            entered.resolve();
            await pending.promise;
            return { ok: true };
          };
        else {
          const sub = (await f.port.get())!;
          sub.unsubscribe = async () => {
            entered.resolve();
            await pending.promise;
            return true;
          };
        }
        const rotating = service.set("a@example.test", true);
        await entered.promise;
        service.dispose();
        pending.resolve();
        await rotating;
        expect(
          f.calls.filter((call) => call === "browser:subscribe"),
        ).toHaveLength(1);
      } finally {
        service.dispose();
        pending.resolve();
      }
    }
  });
  test("account replacement during key rotation cannot subscribe with the stale account's key", async () => {
    const f = fixture(),
      entered = deferred<void>(),
      pending = deferred<void>(),
      keys: string[] = [];
    let key = "initial",
      blocked = false;
    f.api.key = async () => key;
    f.api.unsubscribe = async () => {
      if (!blocked) {
        blocked = true;
        entered.resolve();
        await pending.promise;
      }
      return { ok: true };
    };
    const service = createPushReconciler(f.api, {
      ...f.port,
      matchesKey: (_sub, next) => next === "initial",
      subscribe: async (next) => {
        keys.push(next);
        return f.port.subscribe();
      },
    });
    try {
      await service.set("old@example.test", true);
      key = "stale";
      const rotating = service.set("old@example.test", true);
      await entered.promise;
      key = "current";
      const replaced = service.set("new@example.test", true);
      pending.resolve();
      await rotating;
      await replaced;
      expect(keys).toEqual(["initial", "current"]);
      expect(get(service.state).status).toBe("on");
    } finally {
      service.dispose();
      pending.resolve();
    }
  });
  test("a late enable write settles before mute reconciliation; UI timeout does not cancel it", async () => {
    const f = fixture(),
      entered = deferred<void>(),
      pending = deferred<{ ok: true }>();
    f.api.subscribe = async () => {
      f.calls.push("server:subscribe:start");
      entered.resolve();
      await pending.promise;
      f.calls.push("server:subscribe:end");
      return { ok: true };
    };
    const service = createPushReconciler(f.api, f.port, 5);
    try {
      const running = service.set("a@example.test", true);
      await entered.promise;
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(get(service.state).status).toBe("unconfirmed");
      const muted = service.set("a@example.test", false);
      expect(f.calls).not.toContain("server:unsubscribe");
      pending.resolve({ ok: true });
      await running;
      await muted;
      expect(f.calls).toEqual([
        "browser:subscribe",
        "server:subscribe:start",
        "server:subscribe:end",
        "server:unsubscribe",
        "browser:unsubscribe",
      ]);
      expect(get(service.state).status).toBe("off");
    } finally {
      service.dispose();
    }
  });
  test("account replacement reconciles only after an old account's in-flight write", async () => {
    const f = fixture(),
      entered = deferred<void>(),
      pending = deferred<void>();
    let writes = 0;
    f.api.subscribe = async () => {
      f.calls.push(`server:subscribe:${++writes}`);
      if (writes === 1) {
        entered.resolve();
        await pending.promise;
      }
      return { ok: true };
    };
    const service = createPushReconciler(f.api, f.port);
    try {
      const first = service.set("old@example.test", true);
      await entered.promise;
      const replacement = service.set("new@example.test", true);
      expect(writes).toBe(1);
      pending.resolve();
      await first;
      await replacement;
      expect(writes).toBe(2);
      expect(get(service.state).status).toBe("on");
    } finally {
      service.dispose();
    }
  });
  test("failed server cleanup retains the endpoint for a real retry after local unsubscribe", async () => {
    const f = fixture();
    let fail = true;
    f.api.unsubscribe = async () => {
      f.calls.push("server:unsubscribe");
      if (fail) throw new Error("offline");
      return { ok: true };
    };
    const service = createPushReconciler(f.api, f.port);
    try {
      await service.set("a@example.test", true);
      await service.set("a@example.test", false);
      expect(get(service.state).status).toBe("failed");
      expect(await f.port.get()).toBeNull();
      fail = false;
      await service.retry();
      expect(get(service.state).status).toBe("off");
      expect(
        f.calls.filter((call) => call === "server:unsubscribe"),
      ).toHaveLength(2);
    } finally {
      service.dispose();
    }
  });
  test("logout revokes local delivery while an old server mutation remains unconfirmed", async () => {
    const f = fixture(),
      entered = deferred<void>(),
      pending = deferred<void>();
    f.api.subscribe = async () => {
      entered.resolve();
      await pending.promise;
      return { ok: true };
    };
    const service = createPushReconciler(f.api, f.port, 5);
    try {
      const initial = service.set("a@example.test", true);
      await entered.promise;
      const result = await service.beforeLogout();
      expect(result).toEqual({ local: true, settled: false, confirmed: false });
      expect(get(service.state).status).toBe("unconfirmed");
      expect(await f.port.get()).toBeNull();
      pending.resolve();
      await initial;
      expect(f.calls).toContain("server:unsubscribe");
      expect(get(service.state).status).toBe("off");
      await service.set("other@example.test", true);
      expect(get(service.state).status).toBe("off");
    } finally {
      service.dispose();
    }
  });
});
test("notification navigation keeps the room target and refuses unsafe targets", () => {
  const origin = "https://deco-chat.example.test",
    target = "/b/abc123?t=thread#m1";
  const url = new URL(notificationTarget(target, origin));
  expect(url.searchParams.get("t")).toBe("thread");
  for (const unsafe of [
    "https://evil.example.test/b/abc123",
    "javascript:alert(1)",
    "/auth/logout",
    "//evil.example.test/app",
  ])
    expect(new URL(notificationTarget(unsafe, origin)).pathname).toBe("/");
});
test("only emitted stable worker assets are public; raw worker realm source and symlink escapes remain private", async () => {
  const root = await mkdtemp(join(tmpdir(), "deco-chat-worker-policy-"));
  try {
    await Promise.all(
      ["web", "web/service-worker", "shared", "public"].map((path) =>
        mkdir(join(root, path), { recursive: true }),
      ),
    );
    await writeFile(
      join(root, "public/sw.js"),
      "self.addEventListener('push',()=>{});",
    );
    const source = join(root, "web/service-worker/notifications.ts");
    await writeFile(source, "export {};");
    await symlink(source, join(root, "web/worker.ts"));
    await symlink(source, join(root, "public/sw-source.js"));
    const policy = createDevelopmentRequestPolicy(root);
    expect(() => policy.assertRequest("/sw.js")).not.toThrow();
    for (const url of [
      `/@fs/${source}?raw`,
      `/@fs/${root}/web/%73ervice-worker/notifications.ts?raw`,
      `/@id/${source}?raw`,
      "/worker.ts?raw",
      "/sw-source.js?raw",
    ])
      expect(() => policy.assertRequest(url)).toThrow("[client-boundary]");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
describe("notification policy: a sound only with its source on screen, only for a person who wants you", () => {
  const me = "me@example.test";
  const room = {
    me,
    messages: [{ id: 1, author: me }],
  };
  const base = { text: "hello", author: "other@example.test", thread: "main" };
  const on = { notifications: true, sound: true, granted: true };
  const policy = (
    message: Parameters<typeof notificationPolicy>[0],
    o: { focused?: boolean; thread?: string; device?: typeof on } = {},
  ) =>
    notificationPolicy(
      message,
      room,
      o.thread ?? "main",
      o.focused ?? false,
      o.device ?? on,
      (handle) => (handle === "me" ? me : null),
    );
  const ask = {
    ...base,
    author: me,
    kind: "agent",
    text: "❓ Seu Claude pergunta: qual branch?",
    choices: JSON.stringify({ options: ["a", "b"] }),
  };
  test("a person's line, window not focused: a browser notification and the chime", () => {
    expect(policy(base)).toMatchObject({ sound: true, show: "browser" });
  });
  test("focused, another thread: a toast and the chime; the thread on screen: nothing, but seen", () => {
    expect(policy({ ...base, thread: "e1" }, { focused: true })).toMatchObject({
      sound: true,
      show: "toast",
      seen: false,
    });
    expect(policy(base, { focused: true })).toMatchObject({
      sound: false,
      show: null,
      seen: true,
    });
    // A mention in the thread you look at does not sound either.
    expect(
      policy({ ...base, text: "@me olha" }, { focused: true }),
    ).toMatchObject({ sound: false, seen: true, mentioned: true });
  });
  test("no visible source, no sound: notifications off or not granted while the window is not focused", () => {
    expect(
      policy(base, { device: { ...on, notifications: false } }),
    ).toMatchObject({ sound: false, show: null });
    expect(policy(base, { device: { ...on, granted: false } })).toMatchObject({
      sound: false,
      show: null,
    });
    // Sound off: the notification still shows, silent.
    expect(policy(base, { device: { ...on, sound: false } })).toMatchObject({
      sound: false,
      show: "browser",
    });
  });
  test("your own lines and quiet lines: nothing", () => {
    expect(policy({ ...base, author: me })).toMatchObject({
      sound: false,
      show: null,
    });
    expect(policy({ ...base, quiet: true })).toMatchObject({
      sound: false,
      show: null,
    });
  });
  test("your own agent's acks, progress and done posts: nothing", () => {
    for (const text of [
      "👀 on it",
      "progress: 3/5",
      "✅ done, PR #12",
      "@me pronto",
    ])
      expect(
        policy({ ...base, author: me, kind: "agent", text }),
      ).toMatchObject({ sound: false, show: null });
  });
  test("your own Claude's question, waiting on you: it sounds", () => {
    expect(policy(ask)).toMatchObject({ sound: true, show: "browser" });
    expect(policy({ ...ask, thread: "e1" }, { focused: true })).toMatchObject({
      sound: true,
      show: "toast",
    });
    // Without its choices, or another person's Claude: not your question.
    expect(policy({ ...ask, choices: null })).toMatchObject({ sound: false });
    expect(policy({ ...ask, author: "other@example.test" })).toMatchObject({
      sound: false,
      show: null,
    });
  });
  test("another agent or @vibe: nothing, or a silent notification when the line is for you", () => {
    expect(policy({ ...base, kind: "agent" })).toMatchObject({
      sound: false,
      show: null,
    });
    expect(policy({ ...base, author: "ai" })).toMatchObject({
      sound: false,
      show: null,
    });
    for (const message of [
      { ...base, kind: "agent", reply_to: 1 },
      { ...base, kind: "agent", text: "@me help" },
      { ...base, author: "ai", for_who: me, text: "⏰ lembrete" },
    ])
      expect(policy(message)).toMatchObject({
        sound: false,
        show: "browser",
      });
  });
});
describe("one tab handles each event (Web Locks)", () => {
  /** A LockManager for one test: `ifAvailable` gives null while the name is held. */
  function fakeLocks(): Locks {
    const held = new Set<string>();
    return {
      async request(name, _options, callback) {
        if (held.has(name)) return await callback(null);
        held.add(name);
        try {
          return await callback({ name });
        } finally {
          held.delete(name);
        }
      },
    };
  }
  test("three tabs get the same message: one sound", async () => {
    const locks = fakeLocks(),
      runs: string[] = [];
    let release = () => {};
    const hold = new Promise<void>((done) => (release = done));
    const once = createOnce({
      locks,
      lead: 0,
      wait: (ms) => (ms === 0 ? Promise.resolve() : hold),
    });
    const tabs = ["a", "b", "c"].map((tab) =>
      once("room:7", false, () => runs.push(tab)),
    );
    await new Promise((done) => setTimeout(done, 0));
    release();
    expect(await Promise.all(tabs)).toEqual([true, false, false]);
    expect(runs).toEqual(["a"]);
  });
  test("the focused tab wins over a tab that got the event first", async () => {
    const locks = fakeLocks(),
      runs: string[] = [];
    let lead = () => {},
      release = () => {};
    const leadDone = new Promise<void>((done) => (lead = done)),
      hold = new Promise<void>((done) => (release = done));
    const once = createOnce({
      locks,
      lead: 300,
      hold: 10_000,
      wait: (ms) => (ms === 300 ? leadDone : hold),
    });
    const hidden = once("room:8", false, () => runs.push("hidden"));
    const focused = once("room:8", true, () => runs.push("focused"));
    await new Promise((done) => setTimeout(done, 0));
    lead();
    await new Promise((done) => setTimeout(done, 0));
    release();
    expect(await Promise.all([hidden, focused])).toEqual([false, true]);
    expect(runs).toEqual(["focused"]);
  });
  test("other events are not held back; without Web Locks each tab runs", async () => {
    const runs: string[] = [];
    const once = createOnce({
      locks: fakeLocks(),
      lead: 0,
      wait: async () => {},
    });
    await once("room:1", true, () => runs.push("1"));
    await once("room:2", true, () => runs.push("2"));
    expect(runs).toEqual(["1", "2"]);
    const bare = createOnce({});
    // Two tabs, the same event: each one runs it.
    expect(await bare("room:3", true, () => runs.push("3a"))).toBe(true);
    expect(await bare("room:3", true, () => runs.push("3b"))).toBe(true);
    expect(runs).toEqual(["1", "2", "3a", "3b"]);
  });
});
test("a push is silent when marked silent or when a window is focused (that window toasts and chimes)", () => {
  expect(pushSilent(undefined, [])).toBe(false);
  expect(pushSilent(undefined, [{ focused: false }])).toBe(false);
  expect(pushSilent(undefined, [{ focused: false }, { focused: true }])).toBe(
    true,
  );
  expect(pushSilent(true, [])).toBe(true);
});
test("install outcomes and typed push responses reject malformed data; sent zero remains zero", async () => {
  expect(installOutcome({ outcome: "dismissed" })).toBe("dismissed");
  expect(() => installOutcome({ outcome: "success" })).toThrow();
  const valid = createPushApi(async () => Response.json({ ok: true, sent: 0 }));
  expect(await valid.test()).toEqual({ ok: true, sent: 0 });
  const malformed = createPushApi(async () =>
    Response.json({ ok: true, sent: "1" }),
  );
  await expect(malformed.test()).rejects.toThrow();
  const failed = createPushApi(async () =>
    Response.json({ error: "offline" }, { status: 503 }),
  );
  await expect(failed.key()).rejects.toThrow("offline");
});

function memoryStorage(values: Record<string, string> = {}) {
  const data = new Map(Object.entries(values));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}
test("device alerts migrate once from the old mute value", () => {
  const granted = memoryStorage();
  expect(readDeviceAlerts(granted, "granted")).toEqual({
    notifications: true,
    sound: true,
  });
  const muted = memoryStorage({ [LEGACY_MUTE_KEY]: "1" });
  expect(readDeviceAlerts(muted, "granted")).toEqual({
    notifications: false,
    sound: false,
  });
  expect(muted.data.has(LEGACY_MUTE_KEY)).toBe(false);
  for (const permission of ["default", "denied", "unsupported"] as const)
    expect(readDeviceAlerts(memoryStorage(), permission)).toEqual({
      notifications: false,
      sound: true,
    });
  // Read once: later the stored switches win over the permission.
  expect(readDeviceAlerts(granted, "default")).toEqual({
    notifications: true,
    sound: true,
  });
  const chosen = memoryStorage({ [NOTIFY_KEY]: "", [SOUND_KEY]: "1" });
  expect(readDeviceAlerts(chosen, "granted")).toEqual({
    notifications: false,
    sound: true,
  });
  expect(readDeviceAlerts(null, "granted")).toEqual({
    notifications: false,
    sound: true,
  });
});
test("turning notifications off removes this device's push endpoint", async () => {
  const f = fixture();
  const service = createPushReconciler(f.api, f.port);
  try {
    await service.set("a@example.test", true);
    expect(get(service.state).status).toBe("on");
    await service.set("a@example.test", false);
    expect(f.calls).toEqual([
      "browser:subscribe",
      "server:subscribe",
      "server:unsubscribe",
      "browser:unsubscribe",
    ]);
    expect(await f.port.get()).toBeNull();
    expect(get(service.state).status).toBe("off");
  } finally {
    service.dispose();
  }
});
test("turning notifications on asks, saves, subscribes, then sends one test to this device", async () => {
  const f = fixture();
  const service = createPushReconciler(f.api, f.port);
  const steps: string[] = [];
  let wanted = false;
  const tested: string[] = [];
  const port = (
    permission: NotificationPermission,
    answer: NotificationPermission = permission,
  ) => ({
    permission: () => permission,
    request: async () => {
      steps.push("request");
      return answer;
    },
    save: () => {
      steps.push("save");
      wanted = true;
    },
    subscribe: async () => {
      await service.set("a@example.test", wanted);
      return get(service.state).status;
    },
    wanted: () => wanted,
    endpoint: async () => (await f.port.get())?.endpoint ?? null,
    test: async (endpoint: string) => {
      tested.push(endpoint);
      return 1;
    },
  });
  try {
    expect(await enableDeviceNotifications(port("default", "denied"))).toBe(
      "denied",
    );
    expect(await enableDeviceNotifications(port("default"))).toBe("dismissed");
    expect(steps).toEqual(["request", "request"]);
    expect(tested).toEqual([]);
    expect(await enableDeviceNotifications(port("default", "granted"))).toBe(
      "on",
    );
    expect(steps).toEqual(["request", "request", "request", "save"]);
    expect(f.calls).toEqual(["browser:subscribe", "server:subscribe"]);
    expect(tested).toEqual(["https://push.example.test/device"]);
    // The push service accepted nothing: the row shows the error and "Try again".
    const none = { ...port("granted"), test: async () => 0 };
    expect(await enableDeviceNotifications(none)).toBe("failed");
  } finally {
    service.dispose();
  }
});
test("the notifications switch says why it cannot turn on", () => {
  const view = {
    permission: "default" as const,
    iosWeb: false,
    pushSupported: true,
  };
  expect(notificationAvailability(view)).toBe("ready");
  expect(notificationAvailability({ ...view, permission: "denied" })).toBe(
    "denied",
  );
  expect(notificationAvailability({ ...view, iosWeb: true })).toBe("ios");
  expect(notificationAvailability({ ...view, pushSupported: false })).toBe(
    "unsupported",
  );
  expect(notificationAvailability({ ...view, permission: "unsupported" })).toBe(
    "unsupported",
  );
});

test("a device that never chose gets one notifications offer (Gimenes #4363)", () => {
  const fresh = {
    permission: "default" as const,
    iosWeb: false,
    pushSupported: true,
    notifications: false,
    asked: false,
  };
  expect(notificationOffer(fresh)).toBe(true);
  // Asked once (banner, x or first send), already decided, already on, or no push here: no offer.
  expect(notificationOffer({ ...fresh, asked: true })).toBe(false);
  expect(notificationOffer({ ...fresh, permission: "granted" })).toBe(false);
  expect(notificationOffer({ ...fresh, permission: "denied" })).toBe(false);
  expect(notificationOffer({ ...fresh, notifications: true })).toBe(false);
  expect(notificationOffer({ ...fresh, iosWeb: true })).toBe(false);
  expect(notificationOffer({ ...fresh, pushSupported: false })).toBe(false);
  const items = new Map<string, string>();
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
  expect(readAsked(storage)).toBe(false);
  storage.setItem(ASKED_KEY, "1");
  expect(readAsked(storage)).toBe(true);
  // Storage that throws (some private modes): never nag.
  expect(
    readAsked({
      ...storage,
      getItem: () => {
        throw new Error("blocked");
      },
    }),
  ).toBe(true);
});
test("a notification says where (room · thread) and who wrote what; an agent is just Agente; a click opens the message", () => {
  const sender = (
    message: { author: string; kind?: string | null },
    en = false,
  ) => notificationSender({ from: notificationFrom(message), name: "Ana", en });
  expect(sender({ author: "ana@x.test" })).toBe("Ana");
  expect(sender({ author: "ana@x.test", kind: "agent" })).toBe("Agente");
  expect(sender({ author: "ana@x.test", kind: "agent" }, true)).toBe("Agent");
  expect(sender({ author: "ai" })).toBe("@vibe");
  expect(
    notificationText({
      room: "Produto",
      thread: "Lançamento",
      sender: "Ana",
      text: "pode\n  revisar?",
    }),
  ).toEqual({ title: "Produto · Lançamento", body: "Ana: pode revisar?" });
  // The main thread adds nothing; a DM has no room: who wrote is the title.
  expect(
    notificationText({
      room: "Produto",
      thread: null,
      sender: "Ana",
      text: "oi",
    }),
  ).toEqual({ title: "Produto", body: "Ana: oi" });
  expect(
    notificationText({ room: null, thread: "Bug", sender: "Ana", text: "" }),
  ).toEqual({ title: "Ana · Bug", body: "Ana: 📎" });
  expect(messagePath("abc", "main", 7)).toBe("/b/abc#m7");
  expect(messagePath("abc", "e 1", 7)).toBe("/b/abc?t=e%201#m7");
});
