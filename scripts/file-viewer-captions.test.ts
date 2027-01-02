/** The captions of a sound in the file viewer: the words of its message, or none. */
import { expect, test } from "bun:test";
import type { Message } from "../shared/room";
import { fileCaptions } from "../web/features/file-viewer/captions";

const ID = "ab12",
  sound = {
    id: ID,
    name: "voz.m4a",
    type: "audio/mp4",
    size: 10,
    author: "ana@example.test",
    ts: 1,
  },
  voice = { ms: 2000, wave: [1], words: [0, 50] };
const message = (more: Partial<Message>): Message => ({
  id: 1,
  thread: "main",
  author: "ana@example.test",
  ts: 1,
  text: "Oi, Ana.",
  files: [{ ...sound, voice }],
  ...more,
});
const read = (messages: Message[], origins?: Message[]) => {
  const found = fileCaptions({ messages, origins }, ID);
  return found && decodeURIComponent(found);
};

test("a voice message has its words, each with its time", () => {
  expect(read([message({})])).toEndWith(
    "00:00:00.000 --> 00:00:02.000\nOi, <00:00:00.500>Ana.\n",
  );
});
test("an old voice message has its whole text", () => {
  const files = [{ ...sound, voice: { ms: 2000, wave: [1] } }];
  expect(read([message({ files })])).toEndWith(
    "00:00:00.000 --> 00:00:02.000\nOi, Ana.\n",
  );
});
test("a message that only an open thread has", () => {
  expect(read([], [message({})])).toContain("Ana.");
});
test("no words, no captions: never an empty track", () => {
  // An audio file someone attached: the text beside it is not what it says.
  expect(read([message({ files: [sound] })])).toBeUndefined();
  // Also a text with marks only: nothing is left to say.
  for (const text of [" ", ">", "```\n```", "> \n>"])
    expect(read([message({ text })])).toBeUndefined();
  expect(read([message({ deleted: 2 })])).toBeUndefined();
  expect(read([])).toBeUndefined();
  expect(fileCaptions(null, ID)).toBeUndefined();
});
test("the copy with no voice does not hide the message that has it", () => {
  expect(read([message({ files: [sound] }), message({})])).toContain("Ana.");
});
