// The status line of "Seus agents" (shared/agentStatus.ts, Pamela, deco.chat thread 7320b629): the switch is the person's
// intent, the status is one short line next to it, and only a status that needs the person has a button.
import { expect, test } from "bun:test";
import { RELAUNCH_MAX, relaunchDelay } from "../shared/agentStage";
import {
  agentStatus,
  agentStatusCounts,
  type AgentStatusInput,
} from "../shared/agentStatus";
import {
  agentStatusButton,
  agentStatusCommand,
  agentStatusSummary,
  agentStatusText,
} from "../shared/agentStageText";

const NOW = 1_800_000_000_000;
/** A runner's agent on an online computer, switched on a minute ago. */
const row = (p: Partial<AgentStatusInput> = {}): AgentStatusInput => ({
  on: true,
  online: true,
  listening: false,
  managed: true,
  switched_at: NOW - 60_000,
  server_now: NOW,
  ...p,
});
const kind = (p: Partial<AgentStatusInput>) => agentStatus(row(p), NOW);

test("listening and working are on, with no button", () => {
  expect(kind({ listening: true })).toEqual({
    kind: "listening",
    tone: "on",
  });
  expect(kind({ working: true })).toEqual({ kind: "working", tone: "on" });
});

test("stopped at a question: it needs its person, not working", () => {
  const working = { working: true };
  expect(kind({ ...working, stopped: "screen" })).toEqual({
    kind: "needs",
    tone: "bad",
    action: "retry",
  });
  expect(kind({ ...working, stopped: "room" })).toEqual({
    kind: "asked",
    tone: "bad",
  });
  // Opened by hand: no switch starts its session again.
  expect(
    kind({ ...working, managed: false, bound: true, stopped: "screen" }),
  ).toEqual({ kind: "needs", tone: "bad" });
  expect(kind({ on: false, stopped: "screen" }).kind).toBe("off");
  expect(kind({ online: false, stopped: "screen" }).kind).toBe("asleep");
  expect(
    agentStatusText("pt", "needs", { agent: "Claude Code", machine: "casa" }),
  ).toBe("precisa de você na tela dele, em casa");
});

test("three failed starts in a row: its screen has the reason", () => {
  const failed = (retries: number, fail_reason: "bind" | "ended") =>
    kind({ switched_at: NOW + 60_000, retries, fail_reason }).kind;
  expect(failed(2, "bind")).toBe("retrying");
  expect(failed(3, "bind")).toBe("needs");
  expect(failed(3, "ended")).toBe("retrying");
  expect(failed(RELAUNCH_MAX + 1, "ended")).toBe("stuck");
});

test("off is only the person's switch", () => {
  expect(kind({ on: false })).toEqual({ kind: "off", tone: "off" });
  // A drop never shows as off: the switch stays on and the line says what happens.
  expect(kind({ ended: true, ran: true, retries: 1 }).kind).toBe("retrying");
});

test("a runner's agent that opens says so", () => {
  for (const stage of [
    { switched_at: NOW - 2_000 },
    { switched_at: NOW - 6_000, runner_at: NOW - 4_000 },
    {
      switched_at: NOW - 20_000,
      runner_at: NOW - 18_000,
      started_at: NOW - 15_000,
    },
  ])
    expect(kind(stage)).toEqual({ kind: "starting", tone: "wait" });
});

test("a computer that sleeps comes back on its own: grey, no button", () => {
  expect(kind({ online: false })).toEqual({ kind: "asleep", tone: "off" });
  expect(
    kind({ online: false, down_at: NOW - 30_000, switched_at: NOW - 3600_000 }),
  ).toEqual({ kind: "asleep", tone: "off" });
  // Asleep wins over a parked count: machineBack starts it again.
  expect(
    kind({ online: false, retries: RELAUNCH_MAX + 1, fail_reason: "ended" })
      .kind,
  ).toBe("asleep");
});

test("a dropped agent that the server opens again is reconnecting, muted", () => {
  // Its stage failed and the server's next settle opens it again.
  expect(
    kind({
      switched_at: NOW - 600_000,
      runner_at: NOW - 590_000,
      started_at: NOW - 580_000,
    }),
  ).toEqual({ kind: "retrying", tone: "wait" });
  // In a relaunch's wait (switched_at in the future, src/switchSettle.ts).
  expect(
    kind({
      switched_at: NOW + relaunchDelay(3),
      retries: 3,
      fail_reason: "ended",
    }),
  ).toEqual({ kind: "retrying", tone: "wait" });
  // The relaunch opens it again: still reconnecting until it listens.
  expect(
    kind({
      switched_at: NOW - 6_000,
      runner_at: NOW - 4_000,
      retries: 2,
      fail_reason: "bind",
    }).kind,
  ).toBe("retrying");
  expect(
    kind({ retries: RELAUNCH_MAX, fail_reason: "ended", switched_at: NOW })
      .kind,
  ).toBe("retrying");
});

test("past RELAUNCH_MAX it needs the person: Tentar de novo", () => {
  expect(
    kind({
      retries: RELAUNCH_MAX + 1,
      fail_reason: "ended",
      switched_at: NOW - 3600_000,
    }),
  ).toEqual({ kind: "stuck", tone: "bad", action: "retry" });
});

test("an old deco.chat and a missing Claude Code need the person, with one button", () => {
  expect(kind({ cli_old: true })).toEqual({
    kind: "update",
    tone: "bad",
    action: "update",
  });
  expect(
    kind({
      retries: RELAUNCH_MAX + 1,
      fail_reason: "missing",
      switched_at: NOW + 60_000,
    }),
  ).toEqual({ kind: "install", tone: "bad", action: "install" });
});

test("a session opened by hand: waiting, then closed (needs the person, no button)", () => {
  expect(kind({ managed: false, switched_at: NOW - 10_000 })).toEqual({
    kind: "waiting",
    tone: "wait",
  });
  expect(
    kind({ managed: false, switched_at: NOW - 3600_000, ended: true }),
  ).toEqual({ kind: "closed", tone: "bad" });
  // Its person turned it off and its session is gone: no switch (owner, msg 7481), a grey line.
  expect(kind({ managed: false, on: false })).toEqual({
    kind: "closed",
    tone: "off",
  });
  // Its session still runs (bound): its switch works.
  expect(kind({ managed: false, on: false, bound: true }).kind).toBe("off");
});

test("the lines and buttons of the approved table, pt and en", () => {
  const v = { agent: "Claude Code" };
  expect(agentStatusText("pt", "listening", v)).toBe("ouvindo");
  expect(agentStatusText("en", "listening", v)).toBe("listening");
  expect(agentStatusText("pt", "asleep", v)).toBe(
    "computador dormindo · volta sozinho",
  );
  expect(agentStatusText("en", "asleep", v)).toBe(
    "computer asleep · comes back on its own",
  );
  expect(agentStatusText("pt", "starting", v)).toBe("abrindo o Claude Code…");
  expect(agentStatusText("en", "starting", v)).toBe("opening Claude Code…");
  expect(agentStatusText("pt", "retrying", v)).toBe("reconectando sozinho…");
  expect(agentStatusText("en", "retrying", v)).toBe("reconnecting on its own…");
  expect(agentStatusText("pt", "stuck", v)).toBe("não conseguiu reconectar");
  expect(agentStatusText("en", "stuck", v)).toBe("couldn't reconnect");
  expect(agentStatusText("pt", "off", v)).toBe("desativado");
  expect(agentStatusText("en", "off", v)).toBe("disabled");
  expect(agentStatusButton("pt", "retry")).toBe("Tentar de novo");
  expect(agentStatusButton("en", "retry")).toBe("Try again");
  expect(agentStatusButton("pt", "update")).toBe("Atualizar");
  expect(agentStatusButton("pt", "install")).toBe("Instalar");
  // The machine only when the row names machines.
  expect(
    agentStatusText("pt", "asleep", { ...v, machine: "Mac de teste" }),
  ).toBe("Mac de teste dormindo · volta sozinho");
  expect(
    agentStatusText("pt", "listening", { ...v, machine: "Mac de teste" }),
  ).toBe("ouvindo");
});

test("the commands that Atualizar and Instalar copy", () => {
  expect(agentStatusCommand("update", "claude")).toBe(
    "npm i -g @decocms/chat@latest",
  );
  expect(agentStatusCommand("install", "claude", "darwin")).toContain(
    "install.sh",
  );
  expect(agentStatusCommand("install", "claude", "win32")).toContain(
    "install.ps1",
  );
  expect(agentStatusCommand("install", "codex")).toBe("npm i -g @openai/codex");
});

test("the header counts: precisa de você first, then ouvindo, reconectando", () => {
  const all = [
    kind({ listening: true }),
    kind({ retries: 1, fail_reason: "ended", switched_at: NOW + 60_000 }),
    kind({ retries: RELAUNCH_MAX + 1, fail_reason: "ended" }),
  ];
  expect(agentStatusSummary("pt", agentStatusCounts(all))).toBe(
    "1 precisa de você · 1 ouvindo · 1 reconectando",
  );
  expect(agentStatusSummary("en", agentStatusCounts(all))).toBe(
    "1 needs you · 1 listening · 1 reconnecting",
  );
  const two = [kind({ cli_old: true }), kind({ cli_old: true })];
  expect(agentStatusSummary("pt", agentStatusCounts(two))).toBe(
    "2 precisam de você",
  );
  expect(agentStatusSummary("en", agentStatusCounts(two))).toBe("2 need you");
  // "desligados nesta sala" only when the person turned them all off.
  const off = [kind({ on: false }), kind({ on: false })];
  expect(agentStatusSummary("pt", agentStatusCounts(off))).toBe(
    "desligados nesta sala",
  );
  expect(
    agentStatusSummary(
      "pt",
      agentStatusCounts([...off, kind({ online: false })]),
    ),
  ).toBe("1 dormindo");
  expect(agentStatusSummary("pt", agentStatusCounts([]))).toBeNull();
});
