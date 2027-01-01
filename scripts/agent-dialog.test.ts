/** The agent dialog (web/features/agents/dialog/): what an answer that comes late may change. */
import { expect, test } from "bun:test";
import type { AgentsResult } from "../shared/schemas";
import {
  createAgentWizard,
  type AgentDialogProps,
} from "../web/features/agents/dialog/agentDialog.svelte";
import { createAgentDialog } from "../web/features/agents/foot/dialog.svelte";
import type { RoomAgentSession } from "../web/features/agents/room";
import type { RunnerState } from "../web/features/agents/runner";

// The browser build of Svelte, as scripts/svelte-modules.ts compiles our rune modules.
const {
  effect_root: effectRoot,
  flush,
  state,
  get,
  set,
} = await import("svelte/internal/client");

const agent = {
  id: "a1",
  name: "claude",
  kind: "claude",
  machine: "m1",
  managed: true,
};
const data = {
  mine: [agent],
  callable: [],
  machines: [],
} as unknown as AgentsResult;
const runner = { where: null } as unknown as RunnerState;

/** The dialog over a server whose answer to "add" the test holds. */
function setup() {
  const open = state(true),
    edit = state<string | null>(null);
  const waiting: ((status: number | null) => void)[] = [],
    added: string[] = [];
  const owner = {
    roomId: "r",
    account: "ana@x.test",
    addAgent: () =>
      new Promise<number | null>((answer) => waiting.push(answer)),
  } as unknown as RoomAgentSession;
  const props = (): Omit<AgentDialogProps, "open"> => ({
    owner,
    data,
    lang: "pt",
    origin: "https://x.test",
    edit: get(edit),
    onadded: (name) => void added.push(name),
  });
  let wizard!: ReturnType<typeof createAgentWizard>;
  const stop = effectRoot(() => {
    wizard = createAgentWizard(
      props,
      () => get(open),
      () => runner,
      () => set(open, false),
    );
  });
  flush();
  return {
    wizard,
    added,
    isOpen: () => get(open),
    show(id: string | null) {
      set(edit, id);
      set(open, true);
      flush();
    },
    close() {
      set(open, false);
      flush();
    },
    async answer(status: number | null) {
      waiting.shift()!(status);
      await Bun.sleep(0);
      flush();
    },
    stop,
  };
}

test("a refused add shows its error on its computer while the dialog is open", async () => {
  const t = setup();
  void t.wizard.bringing.bring("m1", "codex");
  await t.answer(500);
  expect(t.wizard.bringing.errorOn("m1")).not.toBe("");
  expect(t.isOpen()).toBe(true);
  t.stop();
});

test("an add that is refused after the dialog closed shows nothing in another agent's editor", async () => {
  const t = setup();
  void t.wizard.bringing.bring("m1", "codex");
  t.close();
  t.show("a1");
  expect(t.wizard.step).toBe("edit");
  await t.answer(500);
  expect(t.wizard.editing.error).toBe("");
  expect(t.wizard.step).toBe("edit");
  expect(t.isOpen()).toBe(true);
  expect(t.added).toEqual([]);
  t.stop();
});

test("an add closes its dialog, and says the name", async () => {
  const t = setup();
  void t.wizard.bringing.bring("m1", "codex");
  await t.answer(null);
  expect(t.isOpen()).toBe(false);
  expect(t.added).toEqual(["codex"]);
  t.stop();
});

test("an add that works after the dialog closed leaves another agent's editor open, with what was typed", async () => {
  const t = setup();
  void t.wizard.bringing.bring("m1", "codex");
  t.close();
  t.show("a1");
  t.wizard.editing.name = "typed";
  await t.answer(null);
  expect(t.isOpen()).toBe(true);
  expect(t.wizard.editing.name).toBe("typed");
  expect(t.added).toEqual(["codex"]);
  t.stop();
});

test("on a phone, a new agent opens the sheet with your agents, but not over an editor", () => {
  const sheet: boolean[] = [];
  const dialog = createAgentDialog(
    (open) => void sheet.push(open),
    () => true,
  );
  dialog.add();
  dialog.open = false;
  dialog.added("codex");
  expect(sheet).toEqual([false, true]);
  dialog.edit("a1");
  dialog.added("codex-2");
  expect(sheet).toEqual([false, true, false]);
  expect(dialog.fresh).toBe("codex-2");
});
