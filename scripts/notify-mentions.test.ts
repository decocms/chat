// "A mention to me" (Viktor, 2026-12-16 and 2026-12-21): an @mention of you or a reply to your message, by a person
// or an agent (your own too). Both notify (unreadWaitTargets: the u wait, the red number) and both are a mention
// (src/notificationSettings.ts mentionTargets: the m wait, the row's @). src/book.ts unreadWaits passes them to pingUnread.
import { describe, expect, test } from "bun:test";
import { unreadWaitTargets } from "../shared/threadForYou";
import { mentionTargets } from "../src/notificationSettings";

const ana = "ana@example.test",
  bia = "bia@example.test",
  caio = "caio@example.test";
const people = [ana, bia, caio];

/** Who the message notifies, and who of them it mentions. */
function read(
  input: Omit<Parameters<typeof unreadWaitTargets>[0], "people" | "done">,
) {
  const targets = unreadWaitTargets({ ...input, people, done: false });
  return {
    targets,
    mentions: mentionTargets(targets, {
      mentions: input.last.mentions,
      repliedTo: input.repliedTo,
    }),
  };
}

describe("a mention to you: an @mention or a reply to your message", () => {
  test("a person's @mention", () => {
    expect(read({ last: { author: bia, mentions: [ana] } })).toEqual({
      targets: [ana],
      mentions: [ana],
    });
  });

  test("a reply to your message, by a person: the same as an @mention", () => {
    expect(read({ last: { author: bia }, repliedTo: ana })).toEqual({
      targets: [ana],
      mentions: [ana],
    });
  });

  test("your own agent replying to your message or @mentioning you", () => {
    const agent = { author: ana, kind: "agent" };
    expect(read({ last: agent, repliedTo: ana })).toEqual({
      targets: [ana],
      mentions: [ana],
    });
    expect(read({ last: { ...agent, mentions: [ana] } })).toEqual({
      targets: [ana],
      mentions: [ana],
    });
  });

  test("your agent's routine line and a line in a thread you wrote in: no notification", () => {
    expect(read({ last: { author: ana, kind: "agent" } })).toEqual({
      targets: [],
      mentions: [],
    });
    expect(read({ last: { author: bia } })).toEqual({
      targets: [],
      mentions: [],
    });
  });

  test("@room and a DM line notify, but are not a mention (no @ on the row)", () => {
    expect(read({ last: { author: bia }, room: true })).toEqual({
      targets: [ana, caio],
      mentions: [],
    });
    expect(read({ last: { author: bia }, dm: true })).toEqual({
      targets: [ana, caio],
      mentions: [],
    });
  });

  test("who looks at the conversation now gets neither", () => {
    expect(
      read({ last: { author: bia, mentions: [ana, caio] }, seen: [caio] }),
    ).toEqual({ targets: [ana], mentions: [ana] });
  });
});
