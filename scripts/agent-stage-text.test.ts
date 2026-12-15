// What an agent's row says when its switch went off with a reason, and its fix (shared/agentStageText.ts, Cecilia, room
// f94aedb83899): every reason has a message and a fix in both languages, and the fix names what to do.
import { expect, test } from "bun:test";
import { AGENT_STAGE_REASONS } from "../shared/agentStage";
import {
  agentHandFix,
  agentStageText,
  type AgentStageVars,
} from "../shared/agentStageText";

const vars: AgentStageVars = {
  machine: "Mac de teste",
  agent: "Claude Code",
  kind: "claude",
  managed: true,
};

test("every reason has a message and a fix in Portuguese and English, with no placeholder left", () => {
  for (const lang of ["pt", "en"] as const)
    for (const reason of AGENT_STAGE_REASONS)
      for (const managed of [true, false]) {
        const { message, fix } = agentStageText(lang, reason, {
          ...vars,
          managed,
        });
        expect(message.length).toBeGreaterThan(0);
        expect(fix.length).toBeGreaterThan(0);
        expect(message).not.toMatch(/[{}]/);
        expect(fix).not.toMatch(/[{}]/);
        expect(fix).toMatch(/\.$/);
      }
});

test("each reason of a runner's agent says what to do about it", () => {
  const fix = (
    reason: (typeof AGENT_STAGE_REASONS)[number],
    lang: "pt" | "en" = "pt",
  ) => agentStageText(lang, reason, vars).fix;
  expect(fix("offline")).toBe(
    "Abra o app deco.chat em Mac de teste (ou rode deco-chat watch) e ligue de novo.",
  );
  expect(fix("cli")).toContain("Atualize o app deco.chat em Mac de teste");
  expect(fix("cli", "en")).toContain("npm i -g @decocms/chat@latest");
  expect(fix("runner")).toContain("Reinicie o app deco.chat");
  expect(fix("bind")).toContain("login");
  expect(fix("listen")).toContain("/deco-chat:listen");
  expect(fix("ended", "en")).toBe(
    "Turn it on again: the app opens Claude Code again.",
  );
  // The machine and the client are named.
  expect(agentStageText("en", "runner", vars)).toEqual({
    message: "the runner did not answer",
    fix: "Restart the deco.chat app (or deco-chat watch) on Mac de teste and turn it on again.",
  });
  expect(agentStageText("pt", "cli", vars).message).toBe(
    "o deco.chat da Mac de teste está desatualizado",
  );
});

test("a session opened by hand is fixed in its own terminal, with the command of its client", () => {
  const hand = { ...vars, managed: false };
  expect(agentStageText("pt", "ended", hand).fix).toBe(
    "Abra o Claude Code na pasta da sala e rode /deco-chat:listen.",
  );
  expect(agentStageText("en", "session", hand).fix).toBe(
    "Open Claude Code in the room's folder and run /deco-chat:listen.",
  );
  expect(agentHandFix("en", { ...hand, kind: "codex", agent: "Codex" })).toBe(
    "Open Codex in the room's folder and ask it to listen to this room.",
  );
  // A client with no plugin command gets plain words, also when the runner opens it.
  expect(
    agentStageText("pt", "listen", { ...vars, kind: "codex", agent: "Codex" })
      .fix,
  ).toBe(
    "Ligue de novo. Se falhar, abra o Codex na pasta da sala e peça para ele ouvir esta sala.",
  );
});

test("a runner that gave up opening it: the fix ends with what its terminal showed, braces in it kept as they are", () => {
  const { fix } = agentStageText("pt", "bind", {
    ...vars,
    detail: "Do you trust the files in this folder? / ❯ 1. Yes {x}",
  });
  expect(fix).toEndWith(
    ' O terminal mostrava: "Do you trust the files in this folder? / ❯ 1. Yes {x}".',
  );
  expect(agentStageText("en", "bind", vars).fix).not.toContain("showed");
});
