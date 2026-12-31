// End-to-end check of a channel bot's image post (`POST /bot/<id>/rooms/<room>/image`) against a local
// `bun run dev` (DEV_EMAIL set): retries, a caption with a mention, threads and the body bound.
//   bun scripts/bot-image-check.ts [http://127.0.0.1:8797]
import { TEST_EMAIL_DOMAIN } from "../shared/testPeople";

const BASE = process.argv[2] ?? "http://127.0.0.1:8797";
let failures = 0;
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? "✓" : "✗"} ${what}`);
  if (!ok) failures++;
};

const cookie = `dev_as=${encodeURIComponent(`ana@${TEST_EMAIL_DOMAIN}`)}`;
const asAna = (path: string, body: unknown) =>
  fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  }).then((r) => r.json() as Promise<Record<string, unknown>>);

// Bot handles are unique: a run's own names, so a second run against the same Worker creates its bots too.
const run = crypto.randomUUID().slice(0, 6);
const room = String((await asAna("/api/books", { title: "Bot image" })).id);
const bot = (await asAna(`/api/books/${room}/bots`, {
  name: `Shot bot ${run}`,
  url: "https://bot.example.com/deco",
})) as { id: string; token: string };
const other = (await asAna(`/api/books/${room}/bots`, {
  name: `Other bot ${run}`,
  url: "https://bot.example.com/deco",
})) as { id: string; name: string };
check(bot.id && bot.token && other.name, "two bots in a new room");

// The smallest valid PNG header: imageMagic reads only the first bytes.
const png = new Uint8Array([
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a,
  ...new Array(64).fill(0),
]);
const auth = { authorization: `Bearer ${bot.token}` };
const image = (meta: Record<string, unknown>, headers = {}) => {
  const form = new FormData();
  form.set("file", new Blob([png], { type: "image/png" }), "shot.png");
  form.set("meta", JSON.stringify(meta));
  return fetch(`${BASE}/bot/${bot.id}/rooms/${room}/image`, {
    method: "POST",
    headers: { ...auth, ...headers },
    body: form,
  });
};
const json = (r: Response) =>
  r.json() as Promise<{
    ok?: boolean;
    id?: number;
    repeat?: boolean;
    error?: string;
  }>;

// A caption with a mention is stored with the mention as a link: a retry must still be the same line.
const caption = `preview pronto, @${other.name} confere`;
const first = await image({ text: caption, client_id: `mention-${run}` });
const firstBody = await json(first);
check(first.status === 200 && firstBody.id, `posted (${first.status})`);
const again = await image({ text: caption, client_id: `mention-${run}` });
const againBody = await json(again);
check(
  again.status === 200 &&
    againBody.repeat === true &&
    againBody.id === firstBody.id,
  `a retry of a caption with a mention answers the first line (${again.status} ${againBody.error ?? ""})`,
);
const changed = await image({
  text: "outro texto",
  client_id: `mention-${run}`,
});
check(
  changed.status === 409,
  `the same client_id with other text: 409 (${changed.status})`,
);

// Idempotency-Key stands for a missing client_id.
const keyed = await json(
  await image({ text: "com header" }, { "idempotency-key": `header-${run}` }),
);
const keyedAgain = await json(
  await image({ text: "com header" }, { "idempotency-key": `header-${run}` }),
);
check(
  keyedAgain.repeat === true && keyedAgain.id === keyed.id,
  "a retry by Idempotency-Key answers the first line",
);

// A thread the bot opened from its line: a retry there answers the first line; an unknown thread is a 410.
const opened = (await fetch(`${BASE}/bot/${bot.id}/rooms/${room}/thread`, {
  method: "POST",
  headers: { ...auth, "content-type": "application/json" },
  body: JSON.stringify({ from_message_id: firstBody.id, title: "Preview" }),
}).then((r) => r.json())) as { thread?: string };
check(opened.thread, "the bot opened a thread");
const inThread = await json(
  await image({
    text: "na thread",
    thread: opened.thread,
    client_id: `thread-${run}`,
  }),
);
const inThreadAgain = await json(
  await image({
    text: "na thread",
    thread: opened.thread,
    client_id: `thread-${run}`,
  }),
);
check(
  inThread.id &&
    inThreadAgain.repeat === true &&
    inThreadAgain.id === inThread.id,
  "a retry in a thread answers the first line",
);
const gone = await image({ thread: "nothread0000", client_id: `gone-${run}` });
check(gone.status === 410, `an unknown thread: 410 (${gone.status})`);

// The body bound holds without a Content-Length: a chunked body over 5 MB + 16 KB is a 413.
const big = new ReadableStream<Uint8Array>({
  start(c) {
    for (let i = 0; i < 6; i++) c.enqueue(new Uint8Array(1024 * 1024));
    c.close();
  },
});
const chunked = await fetch(`${BASE}/bot/${bot.id}/rooms/${room}/image`, {
  method: "POST",
  headers: { ...auth, "content-type": "multipart/form-data; boundary=x" },
  body: big,
  duplex: "half",
} as RequestInit);
check(
  chunked.status === 413,
  `a chunked body over the bound: 413 (${chunked.status})`,
);

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log("all passed");
