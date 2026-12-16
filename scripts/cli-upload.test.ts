// `deco-chat upload <file>…` (cli/upload.ts): one file keeps the old upload_link call; two or more ask for files[], so
// the room gets one message. The JSON of `call` still works as the last word.
import { expect, test } from "bun:test";
import { fileType, uploadPlan } from "../cli/upload";

const disk = new Set(["a.png", "shots/b.jpg", "c.pdf", "{weird}.png"]);
const exists = (p: string) => disk.has(p);
const flags =
  (f: Record<string, string>) =>
  (k: string): string | undefined =>
    f[k];

test("one file: filename and content_type, as before", () => {
  expect(
    uploadPlan(["a.png"], flags({ message: "antes", thread: "t1" }), exists),
  ).toEqual({
    files: [{ path: "a.png", filename: "a.png", type: "image/png" }],
    args: {
      filename: "a.png",
      content_type: "image/png",
      message: "antes",
      thread: "t1",
    },
  });
});

test("three files: files[] in their order, one message", () => {
  const plan = uploadPlan(
    ["a.png", "shots/b.jpg", "c.pdf"],
    flags({ message: "3 telas", room: "r1" }),
    exists,
  );
  expect(plan).toEqual({
    files: [
      { path: "a.png", filename: "a.png", type: "image/png" },
      { path: "shots/b.jpg", filename: "b.jpg", type: "image/jpeg" },
      { path: "c.pdf", filename: "c.pdf", type: "application/pdf" },
    ],
    args: {
      files: [
        { filename: "a.png", content_type: "image/png" },
        { filename: "b.jpg", content_type: "image/jpeg" },
        { filename: "c.pdf", content_type: "application/pdf" },
      ],
      room_id: "r1",
      message: "3 telas",
    },
  });
});

test("the JSON of call as the last word sets thread and message", () => {
  const plan = uploadPlan(
    ["a.png", "c.pdf", '{"thread":"t9","message":"oi"}'],
    flags({}),
    exists,
  );
  expect("args" in plan && plan.args).toMatchObject({
    thread: "t9",
    message: "oi",
  });
  expect("files" in plan && plan.files.length).toBe(2);
  expect(uploadPlan(["a.png", "{nope"], flags({}), exists)).toEqual({
    error: "not JSON: {nope",
  });
  // A file whose name starts with { is a file.
  expect(
    "files" in uploadPlan(["a.png", "{weird}.png"], flags({}), exists),
  ).toBe(true);
});

test("errors: no file, a missing file, more than 10", () => {
  expect(uploadPlan([], flags({}), exists)).toMatchObject({
    error: expect.stringContaining("usage"),
  });
  expect(uploadPlan(["a.png", "gone.png"], flags({}), exists)).toMatchObject({
    error: expect.stringContaining("no such file: gone.png"),
  });
  const many = Array.from({ length: 11 }, () => "a.png");
  expect(uploadPlan(many, flags({}), exists)).toMatchObject({
    error: expect.stringContaining("at most 10"),
  });
});

test("types: known extensions, else uploadType", () => {
  expect(fileType("x.PNG")).toBe("image/png");
  expect(fileType("rec.m4a")).toBe("audio/x-m4a");
  expect(fileType("data.json")).toBe("text/plain");
  expect(fileType("blob.bin")).toBe("application/octet-stream");
});
