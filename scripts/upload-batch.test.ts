// Several files in one agent message (src/uploadBatch.ts): upload_file and upload_link take files[], and a batch of
// upload_link posts one message, once, with every file in the order of the call, when its last file arrives. One file
// keeps the old call and posts at once. D1 is a bun:sqlite stand-in; the room is a fake that records its posts.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  createUploadLinks,
  receiveUpload,
  type UploadDeps,
  uploadBodies,
  uploadSpecs,
} from "../src/uploadBatch";

const ROOM = "aaaaaaaaaaaa",
  ANA = "ana@example.test";

function d1(sqlite: Database) {
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind: (...v: unknown[]) => ((args = v), st),
      first: async () => sqlite.query(sql).get(...(args as never[])) ?? null,
      all: async () => ({
        results: sqlite.query(sql).all(...(args as never[])),
      }),
      run: async () => ({
        meta: { changes: sqlite.query(sql).run(...(args as never[])).changes },
      }),
    };
    return st;
  };
  const batch = async (
    sts: { run(): Promise<{ meta: { changes: number } }> }[],
  ) => {
    sqlite.run("BEGIN");
    try {
      const out = [];
      for (const s of sts) out.push(await s.run());
      sqlite.run("COMMIT");
      return out;
    } catch (e) {
      sqlite.run("ROLLBACK");
      throw e;
    }
  };
  return { prepare, batch } as unknown as D1Database;
}

function world() {
  const sqlite = new Database(":memory:");
  // The table as src/index.ts makes it: SCHEMA, then the ALTERS.
  sqlite.run(
    `CREATE TABLE upload_links (token TEXT PRIMARY KEY, email TEXT, agent TEXT, book_id TEXT, filename TEXT, type TEXT, message TEXT, thread TEXT, model TEXT, expires_at INTEGER, used INTEGER DEFAULT 0)`,
  );
  for (const c of [
    "batch TEXT",
    "slot INTEGER",
    "file_id TEXT",
    "posted INTEGER",
  ])
    sqlite.run(`ALTER TABLE upload_links ADD COLUMN ${c}`);
  const db = d1(sqlite);
  const posts: { message: string; thread: string; fileIds: string[] }[] = [];
  let n = 0;
  const deps: UploadDeps = {
    isMember: async (_book, email) => email === ANA,
    rateOk: async () => true,
    store: async (link, body) => {
      if (!body.byteLength) throw new Error("empty file");
      await Bun.sleep(Math.random() * 5); // the PUTs of one batch finish in any order
      return {
        id: `f${++n}`,
        name: link.filename,
        size: body.byteLength,
        type: link.type,
      };
    },
    post: async (link, fileIds) => {
      posts.push({ message: link.message, thread: link.thread, fileIds });
      return { ok: true, id: posts.length };
    },
    posted: async () => {},
    fileUrl: (book, id) => `https://chat.test/api/books/${book}/files/${id}`,
  };
  const links = (files: string[], message = "screens") =>
    createUploadLinks(
      db,
      {
        email: ANA,
        agent: "ag1",
        bookId: ROOM,
        message,
        thread: "t1",
        model: "Claude",
      },
      uploadSpecs(
        files.length === 1
          ? { filename: files[0], content_type: "image/png" }
          : {
              files: files.map((filename) => ({
                filename,
                content_type: "image/png",
              })),
            },
      ),
      Date.now() + 600_000,
    );
  const put = (token: string, bytes = 3) =>
    receiveUpload(db, token, async () => new Uint8Array(bytes).buffer, deps);
  return { sqlite, db, posts, links, put };
}

test("one file: the old call, posted at once", async () => {
  const w = world();
  const [link] = await w.links(["a.png"]);
  const res = await w.put(link!.token);
  expect(res.status).toBe(200);
  expect(res.json).toMatchObject({ ok: true, message_id: 1 });
  expect(res.json.files).toBeUndefined();
  expect(w.posts).toEqual([
    { message: "screens", thread: "t1", fileIds: ["f1"] },
  ]);
  expect((await w.put(link!.token)).status).toBe(404); // once
});

test("three files: one message, after the last, in the order of the call", async () => {
  const w = world();
  const links = await w.links(["a.png", "b.png", "c.png"]);
  const first = await w.put(links[2]!.token);
  expect(first.json).toMatchObject({ ok: true, waiting: 2 });
  expect(w.posts).toEqual([]);
  const second = await w.put(links[0]!.token);
  expect(second.json).toMatchObject({ ok: true, waiting: 1 });
  expect(w.posts).toEqual([]);
  const last = await w.put(links[1]!.token);
  expect(last.json).toMatchObject({ ok: true, message_id: 1 });
  // c arrived first (f1), a second (f2), b last (f3): the message keeps a, b, c.
  expect(w.posts).toEqual([
    { message: "screens", thread: "t1", fileIds: ["f2", "f3", "f1"] },
  ]);
  expect((last.json.files as unknown[]).length).toBe(3);
});

test("every PUT of a batch at once: still one message", async () => {
  for (let round = 0; round < 20; round++) {
    const w = world();
    const links = await w.links(
      Array.from({ length: 10 }, (_, i) => `s${i}.png`),
    );
    const out = await Promise.all(links.map((l) => w.put(l.token)));
    expect(out.every((r) => r.status === 200 && r.json.ok)).toBe(true);
    expect(w.posts.length).toBe(1);
    expect(w.posts[0]!.fileIds.length).toBe(10);
    expect(out.filter((r) => r.json.message_id).length).toBe(1);
  }
});

test("a failed file of a batch can go up again; the message waits for it", async () => {
  const w = world();
  const links = await w.links(["a.png", "b.png"]);
  await w.put(links[0]!.token);
  const bad = await w.put(links[1]!.token, 0);
  expect(bad.status).toBe(400);
  expect(w.posts).toEqual([]);
  const retry = await w.put(links[1]!.token);
  expect(retry.json).toMatchObject({ ok: true, message_id: 1 });
  expect(w.posts.length).toBe(1);
});

test("a single link stays used after a failed PUT (as before)", async () => {
  const w = world();
  const [link] = await w.links(["a.png"]);
  expect((await w.put(link!.token, 0)).status).toBe(400);
  expect((await w.put(link!.token)).status).toBe(404);
});

test("an expired link takes nothing", async () => {
  const w = world();
  const [link] = await w.links(["a.png"]);
  w.sqlite.run(`UPDATE upload_links SET expires_at = 1`);
  expect((await w.put(link!.token)).status).toBe(404);
  expect(w.posts).toEqual([]);
});

test("upload_link files[]: at most 10, each with a name, not mixed with filename", () => {
  const eleven = Array.from({ length: 11 }, (_, i) => ({
    filename: `${i}.png`,
    content_type: "image/png",
  }));
  expect(() => uploadSpecs({ files: eleven })).toThrow(/at most 10/);
  expect(() => uploadSpecs({ files: [] })).toThrow(/at least one/);
  expect(() => uploadSpecs({ files: [{ content_type: "image/png" }] })).toThrow(
    /files\[0\]/,
  );
  expect(() =>
    uploadSpecs({ filename: "a.png", files: [{ filename: "b.png" }] }),
  ).toThrow(/not both/);
  expect(() => uploadSpecs({})).toThrow(/filename/);
  expect(
    uploadSpecs({
      files: [
        { filename: "a.png", content_type: "image/png" },
        { filename: "notes.json", content_type: "application/json" },
      ],
    }),
  ).toEqual([
    { filename: "a.png", type: "image/png" },
    { filename: "notes.json", type: "text/plain" },
  ]);
});

test("upload_file files[]: text and base64, 10MB together", () => {
  const out = uploadBodies({
    files: [
      { filename: "a.md", content_type: "text/markdown", text: "# hi" },
      { filename: "b.png", content_type: "image/png", base64: btoa("PNG") },
    ],
  });
  expect(out.map((f) => [f.filename, f.type, f.body.byteLength])).toEqual([
    ["a.md", "text/markdown", 4],
    ["b.png", "image/png", 3],
  ]);
  const six = btoa("x".repeat(6 * 1024 * 1024));
  expect(() =>
    uploadBodies({
      files: [
        { filename: "a.png", content_type: "image/png", base64: six },
        { filename: "b.png", content_type: "image/png", base64: six },
      ],
    }),
  ).toThrow(/10MB together/);
  expect(() =>
    uploadBodies({ files: [{ filename: "a.png", content_type: "image/png" }] }),
  ).toThrow(/files\[0\]/);
  // One file: the old fields, the old errors.
  expect(
    uploadBodies({ filename: "a.txt", content_type: "text/plain", text: "x" }),
  ).toHaveLength(1);
  expect(() =>
    uploadBodies({ filename: "a.png", content_type: "image/png" }),
  ).toThrow(/pass the file as text/);
});
