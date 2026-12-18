import { describe, expect, test } from "bun:test";
import { get } from "svelte/store";
import {
  createPushReconciler,
  type Subscription,
} from "../web/features/notifications/reconcile";
import type { PushApi } from "../web/features/notifications/api";
import { createPushApi } from "../web/features/notifications/api";
import { link } from "../shared/inline";
import { notificationPolicy } from "../web/features/notifications/policy";
import {
  notificationFrom,
  notificationTitle,
} from "../shared/notificationTitle";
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
test("foreground policy alerts only for a message addressed to you; each switch gates its own output", () => {
  const room = {
    me: "me@example.test",
    messages: [
      { id: 1, author: "me@example.test" },
      { id: 2, author: "me@example.test", kind: "agent" },
    ],
  };
  const base = {
    text: "@me hello",
    author: "other@example.test",
    thread: "main",
  };
  const policy = (
    message: Parameters<typeof notificationPolicy>[0],
    hidden = true,
    device = { notifications: true, sound: true },
    dm = false,
  ) =>
    notificationPolicy(
      message,
      { ...room, book: { dm } },
      "main",
      hidden,
      device,
      (handle) => (handle === "me" ? room.me : null),
    );
  expect(policy(base)).toMatchObject({
    mentioned: true,
    chime: true,
    browser: true,
  });
  // On screen: the chime for a mention, no browser notification.
  expect(policy(base, false)).toMatchObject({ chime: true, browser: false });
  expect(policy({ ...base, author: room.me })).toMatchObject({ chime: false });
  expect(policy({ ...base, quiet: true })).toMatchObject({ chime: false });
  expect(
    policy(base, true, { notifications: false, sound: false }),
  ).toMatchObject({ chime: false, browser: false });
  // Sound on, notifications off: the chime plays, no browser notification.
  expect(
    policy(base, true, { notifications: false, sound: true }),
  ).toMatchObject({ chime: true, browser: false });
  // Notifications on, sound off: a browser notification, no chime.
  expect(
    policy(base, true, { notifications: true, sound: false }),
  ).toMatchObject({ chime: false, browser: true });
  // A line that is not addressed to you is only bold: a person's, an agent's, your own agent's.
  const plain = { ...base, text: "hello" };
  expect(policy(plain)).toMatchObject({ chime: false, browser: false });
  expect(policy({ ...plain, kind: "agent" })).toMatchObject({ chime: false });
  expect(policy({ ...plain, author: room.me, kind: "agent" })).toMatchObject({
    chime: false,
  });
  // A reply to your message alerts; a reply to your agent's message does not.
  expect(policy({ ...plain, reply_to: 1 })).toMatchObject({
    chime: true,
    browser: true,
  });
  expect(policy({ ...plain, kind: "agent", reply_to: 1 })).toMatchObject({
    chime: true,
  });
  expect(policy({ ...plain, reply_to: 2 })).toMatchObject({ chime: false });
  // Your own agent that mentions you alerts.
  expect(policy({ ...base, author: room.me, kind: "agent" })).toMatchObject({
    mentioned: true,
    chime: true,
  });
  // @room (also @sala, @todos) alerts everyone, from an agent too.
  expect(policy({ ...plain, text: "@room deploy às 18h" })).toMatchObject({
    chime: true,
    browser: true,
  });
  expect(
    policy({ ...plain, text: "@todos olhem isso", kind: "agent" }),
  ).toMatchObject({ chime: true });
  // A reminder for you, and a person's message in a DM.
  expect(policy({ ...plain, for_who: room.me })).toMatchObject({ chime: true });
  expect(
    policy(plain, true, { notifications: true, sound: true }, true),
  ).toMatchObject({ chime: true, browser: true });
  expect(
    policy({ ...plain, kind: "agent" }, true, undefined, true),
  ).toMatchObject({ chime: false });
});
test("a scheduled reminder with a room mention alerts only its recipient", () => {
  const recipient = "recipient@example.test";
  const spectator = "spectator@example.test";
  const reminder = {
    author: "ai",
    thread: "main",
    for_who: recipient,
  };
  const policy = (
    message: Parameters<typeof notificationPolicy>[0],
    me: string,
    hidden: boolean,
  ) =>
    notificationPolicy(
      message,
      { me, messages: [] },
      "main",
      hidden,
      { notifications: true, sound: true },
      () => null,
    );

  for (const alias of ["@room", "@sala", "@todos"]) {
    const message = { ...reminder, text: `Review the checklist ${alias}` };
    expect(policy(message, spectator, true)).toMatchObject({
      chime: false,
      browser: false,
    });
    expect(policy(message, spectator, false).chime).toBe(false);
    expect(policy(message, recipient, true)).toMatchObject({
      chime: true,
      browser: true,
    });
    expect(
      policy({ ...message, for_who: undefined }, spectator, true),
    ).toMatchObject({ chime: true, browser: true });
  }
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
test("a notification's title is who wrote, then the room; an agent is just Agente, a DM has no room (Gimenes #4253)", () => {
  const title = (
    message: { author: string; kind?: string | null },
    room: string | null,
    en = false,
  ) =>
    notificationTitle({
      from: notificationFrom(message),
      name: "Ana",
      room,
      en,
    });
  expect(title({ author: "ana@x.test" }, "Produto")).toBe("Ana · Produto");
  expect(title({ author: "ana@x.test", kind: "agent" }, "Produto")).toBe(
    "Agente · Produto",
  );
  expect(title({ author: "ana@x.test", kind: "agent" }, "Produto", true)).toBe(
    "Agent · Produto",
  );
  expect(title({ author: "ai" }, "Produto")).toBe("chat · Produto");
  expect(title({ author: "ana@x.test" }, null)).toBe("Ana");
});
test("foreground policy: a mention link to my uid is a mention, whatever its label (mentions as links)", () => {
  const uid = "0123456789abcdef0123456789";
  const other = "fedcba9876543210fedcba9876";
  const room = {
    me: "me@example.test",
    uids: { "me@example.test": uid, "ana@example.test": other },
    messages: [] as { id: number; author: string }[],
  };
  const policy = (text: string, kind?: "agent") =>
    notificationPolicy(
      { text, author: "ana@example.test", thread: "other", kind },
      room,
      "main",
      false,
      { notifications: true, sound: true },
      () => null,
    );
  // Stored as the composer and the server write it: a link to the uid, the label a display name.
  const mine = `oi ${link("person", uid, "Tiago Gimenes")}, olha isso`;
  expect(policy(mine).mentioned).toBe(true);
  // An agent's line that mentions me by link alerts me too.
  expect(policy(mine, "agent")).toMatchObject({ mentioned: true, chime: true });
  // A link to someone else is not a mention of me, and an agent line with it stays silent.
  const theirs = `oi ${link("person", other, "me")}`;
  expect(policy(theirs).mentioned).toBe(false);
  expect(policy(theirs, "agent")).toMatchObject({
    mentioned: false,
    chime: false,
  });
});
