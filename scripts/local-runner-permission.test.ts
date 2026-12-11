import { expect, test } from "bun:test";
import { get } from "svelte/store";
import {
  createLocalRunner,
  folderPrefill,
  localNetworkPermission,
  LOCAL_RUNNER_ORIGIN,
} from "../web/features/agents/runner";
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
test("synchronous focusing publication cancellation/disposal cannot dispatch an old relay request", async () => {
  for (const action of ["cancel", "dispose"] as const) {
    let calls = 0;
    const runner = createLocalRunner({
      relayFocus: async () => {
        calls++;
        return { ok: true };
      },
    });
    const stop = runner.state.subscribe((value) => {
      if (value.focusing) runner[action]();
    });
    await runner.focus("old");
    expect(calls).toBe(0);
    expect(get(runner.state).focusing).toBe(false);
    stop();
    runner.dispose();
  }
});
test("focus uses the authenticated relay even when local network permission is denied and never contacts loopback", async () => {
  let queries = 0,
    probes = 0;
  const calls: string[] = [];
  const runner = createLocalRunner({
    fetcher: async () => {
      probes++;
      throw Error("Unexpected loopback request");
    },
    permission: async () => {
      queries++;
      return "denied";
    },
    relayFocus: async (roomId, signal) => {
      expect(signal.aborted).toBe(false);
      calls.push(roomId);
      return { ok: true };
    },
  });
  await runner.focus("room /id");
  expect(calls).toEqual(["room /id"]);
  expect(queries).toBe(0);
  expect(probes).toBe(0);
  expect(get(runner.state)).toMatchObject({
    focusing: false,
    focusError: false,
    focusBlocked: false,
  });
  runner.dispose();
});
test("folder/ping hints contact only the fixed credentialless loopback after an existing permission grant", async () => {
  for (const permission of [
    "denied",
    "prompt",
    "granted",
    null,
  ] satisfies (PermissionState | null)[]) {
    const calls: { url: string; init?: RequestInit }[] = [];
    const runner = createLocalRunner({
      permission: async () => permission,
      fetcher: async (url, init) => {
        calls.push({ url: String(url), init });
        return Response.json(
          String(url).endsWith("/ping")
            ? { rooms: ["room /id"] }
            : { folder: "/home/project", home: "/home" },
        );
      },
    });
    await runner.probe("room /id", "Title & room", true);
    expect(calls.length).toBe(permission === "granted" ? 2 : 0);
    for (const call of calls) {
      expect(call.url.startsWith(LOCAL_RUNNER_ORIGIN + "/")).toBe(true);
      expect(call.init).toMatchObject({
        credentials: "omit",
        cache: "no-store",
      });
    }
    expect(get(runner.state).where?.folder ?? null).toBe(
      permission === "granted" ? "/home/project" : null,
    );
    runner.dispose();
  }
});
test("cancel/dispose before permission resolves cannot initiate a late hint request", async () => {
  for (const action of ["cancel", "dispose"] as const) {
    let resolve!: (value: PermissionState) => void,
      calls = 0;
    const permission = new Promise<PermissionState>((yes) => {
      resolve = yes;
    });
    const runner = createLocalRunner({
      permission: () => permission,
      fetcher: async () => {
        calls++;
        return Response.json({});
      },
    });
    const task = runner.probe("old", "Old", true);
    await flush();
    runner[action]();
    await task;
    resolve("granted");
    await flush();
    expect(calls).toBe(0);
    runner.dispose();
  }
});
test("late relay completion cannot revive cancelled/disposed state; errors do not offer browser permission instructions", async () => {
  for (const action of ["cancel", "dispose"] as const) {
    let resolve!: (value: { ok: true }) => void;
    const result = new Promise<{ ok: true }>((yes) => {
      resolve = yes;
    });
    const runner = createLocalRunner({ relayFocus: () => result });
    const task = runner.focus("old");
    await flush();
    runner[action]();
    await task;
    resolve({ ok: true });
    await flush();
    expect(get(runner.state)).toMatchObject({
      focusing: false,
      focusError: false,
      focusBlocked: false,
    });
    runner.dispose();
  }
  const runner = createLocalRunner({
    relayFocus: async () => {
      throw Error("server unavailable");
    },
  });
  await runner.focus("room");
  expect(get(runner.state)).toMatchObject({
    focusing: false,
    focusError: true,
    focusBlocked: false,
  });
  runner.dispose();
});
test("actual permission adapter uses original receiver, validates result and tolerates unsupported browser API", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const calls: unknown[] = [];
  let value: unknown = { state: "denied" };
  const permissions = {
    query(this: object, descriptor: unknown) {
      expect(this === permissions).toBe(true);
      calls.push(descriptor);
      return Promise.resolve(value);
    },
  };
  try {
    Object.defineProperty(globalThis, "navigator", {
      value: { permissions },
      configurable: true,
    });
    expect(await localNetworkPermission()).toBe("denied");
    expect(calls).toEqual([{ name: "local-network-access" }]);
    for (const result of [null, [], {}, { state: "unexpected" }]) {
      value = result;
      expect(await localNetworkPermission()).toBeNull();
    }
    Object.defineProperty(globalThis, "navigator", {
      value: {
        permissions: {
          query() {
            throw TypeError("Unsupported permission name");
          },
        },
      },
      configurable: true,
    });
    expect(await localNetworkPermission()).toBeNull();
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});

test("inferred focus API sends same-origin POST and rejects a successful non-contract body", async () => {
  const { createAgentsApi } = await import("../web/features/agents/api");
  const calls: { url: string; method: string }[] = [];
  let response: unknown = { ok: true };
  const api = createAgentsApi(async (input, init) => {
    const request = new Request(
      new URL(String(input), "https://deco-chat.test"),
      init,
    );
    calls.push({ url: request.url, method: request.method });
    return Response.json(response);
  });
  expect(await api.focus("room /id")).toEqual({ ok: true });
  expect(new URL(calls[0].url).pathname).toBe("/api/books/room%20%2Fid/focus");
  expect(calls[0].method).toBe("POST");
  expect(calls[0].url).not.toContain(LOCAL_RUNNER_ORIGIN);
  response = { status: "queued" };
  await expect(api.focus("room /id")).rejects.toThrow("Invalid agent response");
});
test("saveFolder posts only after an existing grant, reads /where again, and maps refusals", async () => {
  for (const permission of ["denied", "prompt", null] as const) {
    let calls = 0;
    const runner = createLocalRunner({
      permission: async () => permission,
      fetcher: async () => {
        calls++;
        return Response.json({});
      },
    });
    expect(await runner.saveFolder("room1234", "~/Projects/meu-repo")).toEqual({
      ok: false,
      error: "failed",
    });
    expect(calls).toBe(0);
    runner.dispose();
  }
  const calls: { url: string; init?: RequestInit }[] = [];
  let refuse = "";
  const runner = createLocalRunner({
    permission: async () => "granted",
    fetcher: async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url).includes("/folder"))
        return refuse
          ? Response.json({ error: refuse }, { status: 400 })
          : Response.json({
              folder: "/home/Projects/meu-repo",
              how: "used",
              running: true,
              restarting: false,
            });
      return Response.json({
        folder: calls.some((c) => c.url.includes("/folder"))
          ? "/home/Projects/meu-repo"
          : "/home/Projects/minha-sala",
        home: "/home",
        how: calls.some((c) => c.url.includes("/folder")) ? "used" : "slug",
        suggestions: ["/home/Projects/meu-repo"],
      });
    },
  });
  await runner.probe("room1234", "Minha sala", false);
  expect(get(runner.state).where?.how).toBe("slug");
  expect(await runner.saveFolder("room1234", "~/Projects/meu-repo")).toEqual({
    ok: true,
    folder: "/home/Projects/meu-repo",
    running: true,
    restarting: false,
  });
  const post = calls.find((c) => c.url.includes("/folder"));
  expect(post?.url).toBe(`${LOCAL_RUNNER_ORIGIN}/folder?room=room1234`);
  expect(post?.init?.method).toBe("POST");
  expect(post?.init?.credentials).toBe("omit");
  expect(JSON.parse(String(post?.init?.body))).toEqual({
    path: "~/Projects/meu-repo",
    restart: false,
  });
  expect(get(runner.state).where).toMatchObject({
    folder: "/home/Projects/meu-repo",
    how: "used",
  });
  for (const [code, error] of [
    ["otherRoom", "otherRoom"],
    ["missing", "missing"],
    ["surprise", "failed"],
  ] as const) {
    refuse = code;
    expect(await runner.saveFolder("room1234", "/x")).toEqual({
      ok: false,
      error,
    });
  }
  runner.dispose();
});
test("/where says the runner's machine, and the add dialog offers the folder with work", async () => {
  const runner = createLocalRunner({
    permission: async () => "granted",
    fetcher: async () =>
      Response.json({
        folder: "/home/Projects/minha-sala",
        home: "/home",
        how: "slug",
        suggestions: ["/home/Projects/meu-repo", "/home/other"],
        machine: "m_" + "a".repeat(32),
      }),
  });
  await runner.probe("room1234", "Minha sala", false);
  const where = get(runner.state).where;
  expect(where?.machine).toBe("m_" + "a".repeat(32));
  // An empty folder: the first suggestion. A folder with work: that folder. No suggestion: the empty one.
  expect(folderPrefill(where)).toBe("~/Projects/meu-repo");
  expect(folderPrefill({ ...where, how: "used" })).toBe(
    "~/Projects/minha-sala",
  );
  expect(folderPrefill({ ...where, suggestions: [] })).toBe(
    "~/Projects/minha-sala",
  );
  expect(folderPrefill(null)).toBe("");
  runner.dispose();
});
