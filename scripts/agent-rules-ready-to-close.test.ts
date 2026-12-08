// Agents mark a shipped and verified thread ready to close (status review, shipped: true), so its person closes it
// with one click ("Marcar como feita"); done itself stays with a person (Gimenes, thread 8b5d4a26; reverts the
// "until a person marks it" wording of #360 that left delivered threads open).
import { expect, test } from "bun:test";
import { AGENT_RULES } from "../shared/agentRules";

test("the request loop tells agents to mark a shipped and verified thread ready to close", () => {
  const loop = AGENT_RULES["request-loop"];
  expect(loop).toContain("shipped and verified");
  expect(loop).toContain('`update_thread` with `status: "review"`');
  expect(loop).toContain("`shipped: true`");
  expect(loop).toContain("Do not leave a delivered thread in `doing`");
  // Not done on its own, but done when the human asks.
  expect(loop).toContain("Do not set the thread to `done` on your own");
  expect(loop).toContain(
    'Set it to `done` when your human asks you to (for example "Marcar como concluída" / "Mark as done", or "pode fechar"): run `update_thread` with `status: "done"`',
  );
});

test("what-to-post pairs shipped: true with status review", () => {
  const post = Object.values(AGENT_RULES).find((r) =>
    r.includes("Use `shipped: true`"),
  )!;
  expect(post).toContain('`status: "review"`');
  expect(post).not.toContain("the room then asks your human");
});
