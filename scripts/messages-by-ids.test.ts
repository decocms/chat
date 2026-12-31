// messages.getMany with the most ids that one call takes (docs/content-rpc.md): the JSON-RPC handler over a real Book.
// A Durable Object's SQLite takes at most 100 bound parameters in one statement. bun:sqlite takes many more, so the
// storage here checks the limit itself.
//   bun test scripts/messages-by-ids.test.ts
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { CONTENT_MAX_IDS } from "../shared/contentRpc";
import { handleContentRpc, type ContentPorts } from "../src/contentRpc";

mock.module("cloudflare:workers", () => ({
  // One module for every file of a `bun test` run: the room tests need its ctx.
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");

const ANA = "ana@example.test",
  BIA = "bia@example.test",
  ROOM = "aaaaaaaaaaaa";

function room() {
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...args: (string | number | null)[]) {
      if (args.length > 100)
        throw new Error("too many SQL variables: SQLITE_ERROR");
      const reads = args.length || /^\s*(SELECT|PRAGMA)/i.test(query);
      // The schema is many statements in one call: only `run` takes them all.
      const rows = reads ? db.query(query).all(...args) : [];
      if (!reads) db.run(query);
      return { toArray: () => rows, one: () => rows[0] };
    },
  };
  return { db, book: new Book({ storage: { sql } } as never, {} as never) };
}

test("the most ids in one call: every message in id order, another person's private one is missing", async () => {
  const { db, book } = room();
  const ids = Array.from({ length: CONTENT_MAX_IDS }, (_, i) => i + 1);
  const last = CONTENT_MAX_IDS; // private to Ana
  for (const id of ids)
    db.run(
      `INSERT INTO messages (id, thread, author, text, ts, private_to) VALUES (?, 'main', ?, 'hi', ?, ?)`,
      [id, ANA, id, id === last ? ANA : null],
    );
  const getMany = async (viewer: string) => {
    const answer = await handleContentRpc(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "messages.getMany",
        params: { room: ROOM, ids: ids.toReversed() },
      }),
      {
        isMember: async () => true,
        byIds: async (id, want) => book.messagesByIds(id, want, viewer),
      } as Partial<ContentPorts> as ContentPorts,
      (error) => {
        throw error;
      },
    );
    const { items, missing } = JSON.parse(answer!).result;
    return { ids: items.map((m: { id: number }) => m.id), missing };
  };
  expect(await getMany(ANA)).toEqual({ ids, missing: [] });
  expect(await getMany(BIA)).toEqual({
    ids: ids.slice(0, -1),
    missing: [last],
  });
});
