// Who owns a task, and who closes a thread (Gui, thread 8b5d4a26; builds on #1015). A task is an agent's (the work) or a
// person's (a review, an approval). An agent closes its delivered thread itself when no person's task is open; while one
// is open the thread stays in review, and the server refuses done.
import { expect, test } from "bun:test";
import { AGENT_RULES } from "../shared/agentRules";
import { humanTasksOpen } from "../shared/epicStatus";

test("the request loop gives work to the agent and reviews to the person", () => {
  const loop = AGENT_RULES["request-loop"];
  expect(loop).toContain("Each task has one owner: an agent or a person");
  expect(loop).toContain("`you_are`");
  expect(loop).toContain("A review or an approval is a task of your human");
});

test("the request loop closes a delivered thread with no open task of a person", () => {
  const loop = AGENT_RULES["request-loop"];
  expect(loop).toContain("shipped and verified");
  expect(loop).toContain("`shipped: true`");
  expect(loop).toContain(
    'If one is open, run `update_thread` with `status: "review"`',
  );
  expect(loop).toContain(
    'If none is open, close the thread yourself: run `update_thread` with `status: "done"`',
  );
  expect(loop).toContain("Do not leave a delivered thread in `doing`");
  expect(loop).not.toContain("Do not set the thread to `done` on your own");
  expect(loop).toContain(
    "The server refuses `done` while a task of a person is open",
  );
});

test("what-to-post pairs shipped: true with done or review by the open tasks of people", () => {
  const post = Object.values(AGENT_RULES).find((r) =>
    r.includes("Use `shipped: true`"),
  )!;
  expect(post).toContain('`status: "done"` when no task of a person is open');
  expect(post).toContain('else `status: "review"`');
  expect(post).not.toContain("the room then asks your human");
});

test("the task rules no longer forbid a separate review task of a person", () => {
  const all = Object.values(AGENT_RULES).join("\n");
  expect(all).not.toContain("A separate review task makes a second wait");
  expect(all).toContain("add one task for that person (owner = their email");
});

test("humanTasksOpen: open tasks with a person as owner and no agent", () => {
  const tasks = [
    { id: "1", status: "doing", owner: "ana@x.test", agent: "a_1" },
    { id: "2", status: "review", owner: "ana@x.test" },
    { id: "3", status: "done", owner: "ana@x.test" },
    { id: "4", status: "todo", owner: null },
    { id: "5", status: "todo", owner: "bia@x.test", agent: null },
  ];
  expect(humanTasksOpen(tasks).map((t) => t.id)).toEqual(["2", "5"]);
  expect(humanTasksOpen(tasks.filter((t) => t.agent))).toEqual([]);
});
