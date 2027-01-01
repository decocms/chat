/** What an agent's row does (web/features/agents/rows/commands.svelte.ts) when the answer comes after the list is gone. */
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import type { RoomAgentSession } from "../web/features/agents/room";
import { createRowCommands } from "../web/features/agents/rows/commands.svelte";
import type { MyAgent } from "../web/features/agents/rows/list";

// The browser build of Svelte, as scripts/svelte-modules.ts compiles our rune modules.
const { effect_root: effectRoot, flush } =
  await import("svelte/internal/client");
const agent = { id: "a1", kind: "claude" } as MyAgent;
const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
afterEach(() => {
  mock.restore();
  if (realClipboard)
    Object.defineProperty(navigator, "clipboard", realClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});

/** The rows' commands, over a server and a clipboard whose answers the test holds. */
function setup() {
  let removed!: (status: number | null) => void,
    written!: (ok: boolean) => void;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: () =>
        new Promise<void>((resolve, reject) => {
          written = (ok) => (ok ? resolve() : reject(new Error("refused")));
        }),
    },
  });
  const owner = {
    current: () => true,
    removeAgent: () =>
      new Promise<number | null>((answer) => (removed = answer)),
  } as unknown as RoomAgentSession;
  let commands!: ReturnType<typeof createRowCommands>;
  const leave = effectRoot(() => {
    commands = createRowCommands(
      () => owner,
      (key) => key,
      { edit() {}, retry() {}, remove() {} },
    );
  });
  flush();
  return {
    commands,
    leave,
    removed: (status: number | null) => removed(status),
    written: (ok: boolean) => written(ok),
  };
}

test("while the list is there, a refused removal and a copy show", async () => {
  const t = setup();
  const going = t.commands.remove(agent);
  expect(t.commands.busy).toBe(true);
  t.removed(500);
  await going;
  expect([t.commands.busy, t.commands.error]).toEqual([
    false,
    "agentRemoveFailed",
  ]);
  t.commands.act(agent, "update");
  t.written(true);
  await Bun.sleep(0);
  expect(t.commands.copied).toBe("a1");
  t.leave();
});

test("after the list is gone, a late answer changes nothing and starts no timer", async () => {
  const t = setup();
  const going = t.commands.remove(agent);
  t.commands.act(agent, "update");
  t.leave();
  const timer = spyOn(globalThis, "setTimeout");
  t.removed(500);
  t.written(true);
  await going;
  await Promise.resolve();
  await Promise.resolve();
  expect(timer).not.toHaveBeenCalled();
  expect([t.commands.error, t.commands.copied]).toEqual(["", null]);
});
