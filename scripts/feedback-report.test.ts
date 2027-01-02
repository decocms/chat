/** The feedback being written, without a page (web/features/feedback/report.svelte.ts). */
import { afterAll, beforeEach, expect, test } from "bun:test";
import { feedbackCopy } from "../web/features/feedback/copy";
import { createFeedbackReport } from "../web/features/feedback/report.svelte";

const real = {
  fetch: globalThis.fetch,
  location: Object.getOwnPropertyDescriptor(globalThis, "location"),
};
let uploads: (() => Response | Promise<Response>)[] = [],
  sends: number[] = [],
  sent: Record<string, unknown>[] = [];
const answer = (status: number, body: object = { error: "no" }) =>
  Response.json(body, { status });
beforeEach(() => {
  uploads = [];
  sends = [];
  sent = [];
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: new URL("https://chat.example.test/b/1"),
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.endsWith("/files")) return uploads.shift()!();
    sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return answer(sends.shift() ?? 200, {});
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = real.fetch;
  if (real.location)
    Object.defineProperty(globalThis, "location", real.location);
  else Reflect.deleteProperty(globalThis, "location");
});
const t = feedbackCopy("pt");
const file = (name: string, type = "image/png") =>
  new File(["x"], name, { type });
const list = (...files: File[]) => files as unknown as FileList;
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

test("it goes when it has a text and its files are up, and a retry keeps the client id", async () => {
  const report = createFeedbackReport(() => t);
  const end = report.start();
  let up!: (response: Response) => void;
  uploads = [() => new Promise((resolve) => (up = resolve))];
  report.text = "  ";
  expect(report.ready).toBe(false);
  report.text = " O menu fecha. ";
  expect(report.ready).toBe(true);
  report.attach(list(file("a.png")));
  expect(report.ready).toBe(false);
  await report.send();
  expect(sent).toEqual([]);
  up(answer(200, { id: "f1" }));
  await settled();
  sends = [429, 200];
  await report.send();
  expect([report.phase, report.error]).toEqual(["edit", t.limited]);
  await report.send();
  expect(report.phase).toBe("sent");
  expect(sent.map(({ text, files }) => [text, files])).toEqual([
    ["O menu fecha.", ["f1"]],
    ["O menu fecha.", ["f1"]],
  ]);
  expect(sent[0]!.client_id).toBe(sent[1]!.client_id);
  end();
});

test("five prints or videos at most, and one that fails says why and stays out", async () => {
  const report = createFeedbackReport(() => t);
  report.start();
  report.text = "x";
  uploads = [() => answer(413), () => answer(500)];
  report.attach(list(file("n.txt", "text/plain"), file("big.png")));
  expect(report.error).toBe(t.onlyMedia);
  report.attach(list(file("bad.mp4", "video/mp4")));
  expect(report.error).toBe("");
  await settled();
  expect(report.files.map(({ error }) => error)).toEqual([
    t.tooBig,
    t.uploadFailed,
  ]);
  uploads = ["a", "b", "c"].map((id) => () => answer(200, { id }));
  report.attach(list(...["a", "b", "c", "d"].map((n) => file(`${n}.png`))));
  expect(report.files).toHaveLength(5);
  expect(report.error).toBe(t.tooMany);
  await settled();
  await report.send();
  expect(sent[0]!.files).toEqual(["a", "b", "c"]);
});

test("each opening starts over, and a late upload of the last one adds nothing", async () => {
  const report = createFeedbackReport(() => t);
  const end = report.start();
  let up!: (response: Response) => void;
  uploads = [() => new Promise((resolve) => (up = resolve))];
  report.chooseKind("idea");
  report.chooseKind("");
  expect(report.kind).toBe("idea");
  report.text = "x";
  report.withSystem = false;
  report.attach(list(file("a.png")));
  end();
  report.start();
  up(answer(200, { id: "f1" }));
  await settled();
  expect([
    report.kind,
    report.text,
    report.withSystem,
    report.files.length,
  ]).toEqual(["problem", "", true, 0]);
});
