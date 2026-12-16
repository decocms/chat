// Several files in one agent message (upload_file and upload_link with files[]). Six screenshots were six messages
// and six notifications; now they are one message. upload_link stores one row per file, all with the same batch id:
// each PUT stores its file and marks its row, and the PUT that brings the last file posts the message, once.
import {
  MAX_FILE_BYTES,
  MESSAGE_FILE_LIMIT,
  uploadType,
} from "../shared/composition";

/** One file of an upload: its name and its stored type (uploadType). */
export type UploadSpec = { filename: string; type: string };
/** One file of upload_file: the spec and its bytes. */
export type UploadBody = UploadSpec & { body: ArrayBuffer };

const str = (v: unknown) => (typeof v === "string" ? v : "");
const cleanName = (v: unknown) => str(v).slice(0, 120) || "file";

/** The tool's `files` array, or the one file of the old `filename` / `content_type`. Throws on an empty or too long
 *  list, and on a list together with the old fields. */
export function uploadEntries(
  a: Record<string, unknown>,
): Record<string, unknown>[] {
  if (a.files === undefined) {
    if (!str(a.filename))
      throw new Error("pass filename and content_type, or files[]");
    return [a];
  }
  if (!Array.isArray(a.files) || !a.files.length)
    throw new Error(
      "files is a list of {filename, content_type}, at least one",
    );
  if (a.files.length > MESSAGE_FILE_LIMIT)
    throw new Error(
      `at most ${MESSAGE_FILE_LIMIT} files in one message; send the rest in another message`,
    );
  if (str(a.filename) || str(a.text) || str(a.base64)) // raw-text: a file's text (upload), not a message
    throw new Error(
      "pass either files[] or filename/content_type (one file), not both",
    );
  return a.files.map((f, i) => {
    if (
      !f ||
      typeof f !== "object" ||
      !str((f as { filename?: unknown }).filename)
    )
      throw new Error(`files[${i}] needs a filename and a content_type`);
    return f as Record<string, unknown>;
  });
}

/** The name and the stored type of each file. */
export const uploadSpecs = (a: Record<string, unknown>): UploadSpec[] =>
  uploadEntries(a).map((f) => ({
    filename: cleanName(f.filename),
    type: uploadType(str(f.content_type), str(f.filename)),
  }));

/** upload_file: each file's bytes, from text or base64. All of them together take up to 10MB (the payload goes
 *  through the model); bigger files go through upload_link. */
export function uploadBodies(a: Record<string, unknown>): UploadBody[] {
  const entries = uploadEntries(a);
  const tooBig = () =>
    new Error(
      entries.length > 1
        ? "files larger than 10MB together: upload_file takes up to 10MB in one call; use upload_link"
        : "file larger than 10MB: upload_file takes up to 10MB; use upload_link for audio up to 50MB",
    );
  let total = 0;
  return entries.map((f, i) => {
    let bytes: Uint8Array;
    if (typeof f.text === "string" && f.text) // raw-text: a file's text (upload), not a message
      bytes = new TextEncoder().encode(f.text); // raw-text: a file's text (upload), not a message
    else if (typeof f.base64 === "string" && f.base64) {
      if (total + (f.base64.length * 3) / 4 > MAX_FILE_BYTES + 3)
        throw tooBig();
      const bin = atob(f.base64.replace(/\s+/g, ""));
      bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    } else
      throw new Error(
        a.files !== undefined
          ? `files[${i}]: pass the file as text (HTML, Markdown) or base64 (images, PDF)`
          : "pass the file as text (HTML, Markdown) or base64 (images, PDF)",
      );
    total += bytes.byteLength;
    if (entries.length > 1 && total > MAX_FILE_BYTES) throw tooBig();
    return {
      filename: cleanName(f.filename),
      type: uploadType(str(f.content_type), str(f.filename)),
      body: bytes.buffer as ArrayBuffer,
    };
  });
}

export type UploadLinkRow = {
  token: string;
  email: string;
  agent: string;
  book_id: string;
  filename: string;
  type: string;
  message: string;
  thread: string;
  model: string;
  batch: string | null;
  slot: number | null;
};

const randomToken = () =>
  crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");

/** One one-time link for each file. With two files or more they share a batch: one message, after the last file. */
export async function createUploadLinks(
  db: D1Database,
  who: {
    email: string;
    agent: string;
    bookId: string;
    message: string;
    thread: string;
    model: string;
  },
  specs: UploadSpec[],
  expiresAt: number,
): Promise<(UploadSpec & { token: string })[]> {
  const batch = specs.length > 1 ? randomToken() : null;
  const links = specs.map((s) => ({ ...s, token: randomToken() }));
  await db.batch(
    links.map((l, slot) =>
      db
        .prepare(
          `INSERT INTO upload_links (token, email, agent, book_id, filename, type, message, thread, model, expires_at, batch, slot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          l.token,
          who.email,
          who.agent,
          who.bookId,
          l.filename,
          l.type,
          who.message.slice(0, 4000),
          who.thread || "main",
          who.model.slice(0, 40),
          expiresAt,
          batch,
          batch ? slot : null,
        ),
    ),
  );
  return links;
}

/** Takes a link for its PUT: once, before it expires. */
export const claimUploadLink = (db: D1Database, token: string, now: number) =>
  db
    .prepare(
      `UPDATE upload_links SET used = 1 WHERE token = ? AND used = 0 AND expires_at > ? RETURNING *`,
    )
    .bind(token, now)
    .first<UploadLinkRow>();

/** The PUT failed (too big, a bad type): the link of a batch can take its file again until it expires, so one bad
 *  file doesn't lose the whole message. */
export const releaseUploadLink = (db: D1Database, token: string) =>
  db
    .prepare(
      `UPDATE upload_links SET used = 0 WHERE token = ? AND batch IS NOT NULL AND file_id IS NULL`,
    )
    .bind(token)
    .run();

/**
 * A file of a batch arrived. When it was the last one, returns its file ids in the order of the call: the caller posts
 * the message. Only one PUT gets them, also when the last two arrive together (one UPDATE … RETURNING decides).
 */
export async function batchFileArrived(
  db: D1Database,
  token: string,
  batch: string,
  fileId: string,
): Promise<{ fileIds: string[] } | { waiting: number }> {
  await db
    .prepare(`UPDATE upload_links SET file_id = ? WHERE token = ?`)
    .bind(fileId, token)
    .run();
  const won = await db
    .prepare(
      `UPDATE upload_links SET posted = 1 WHERE batch = ?1 AND slot = 0 AND posted IS NULL
         AND NOT EXISTS (SELECT 1 FROM upload_links WHERE batch = ?1 AND file_id IS NULL) RETURNING token`,
    )
    .bind(batch)
    .first<{ token: string }>();
  if (!won) {
    const left = await db
      .prepare(
        `SELECT count(*) AS n FROM upload_links WHERE batch = ? AND file_id IS NULL`,
      )
      .bind(batch)
      .first<{ n: number }>();
    return { waiting: left?.n ?? 0 };
  }
  const rows = await db
    .prepare(`SELECT file_id FROM upload_links WHERE batch = ? ORDER BY slot`)
    .bind(batch)
    .all<{ file_id: string }>();
  return { fileIds: rows.results.map((r) => r.file_id) };
}

/** What the PUT of a link needs from the Worker (src/index.ts): passed in, so the tests run it over a fake room. */
export type UploadDeps = {
  isMember(bookId: string, email: string): Promise<boolean>;
  rateOk(email: string): Promise<boolean>;
  store(
    link: UploadLinkRow,
    body: ArrayBuffer,
  ): Promise<{ id: string; name: string; size: number; type: string }>;
  post(
    link: UploadLinkRow,
    fileIds: string[],
  ): Promise<{ ok?: boolean; id?: number; error?: string }>;
  /** After the message is posted: open an HTML file beside the chat, move the agent's read cursor. */
  posted(
    link: UploadLinkRow,
    meta: { id: string; name: string; type: string },
    messageId: number | undefined,
  ): Promise<void>;
  fileUrl(bookId: string, fileId: string): string;
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `PUT /api/upload/:token`: stores the file and posts the message (alone, or with the last file of its batch). */
export async function receiveUpload(
  db: D1Database,
  token: string,
  body: () => Promise<ArrayBuffer>,
  deps: UploadDeps,
  now = Date.now(),
): Promise<{
  status: 200 | 400 | 403 | 404 | 429;
  json: Record<string, unknown>;
}> {
  const link = await claimUploadLink(db, token, now);
  if (!link)
    return {
      status: 404,
      json: {
        ok: false,
        error: "link unknown, used or expired: call upload_link again",
      },
    };
  if (!(await deps.isMember(link.book_id, link.email)))
    return { status: 403, json: { ok: false, error: "not a member" } };
  if (!(await deps.rateOk(link.email))) {
    await releaseUploadLink(db, token);
    return { status: 429, json: { ok: false, error: "rate limited" } };
  }
  let meta: Awaited<ReturnType<UploadDeps["store"]>>;
  try {
    meta = await deps.store(link, await body());
  } catch (e) {
    await releaseUploadLink(db, token);
    return { status: 400, json: { ok: false, error: message(e) } };
  }
  const file = {
    name: meta.name,
    size: meta.size,
    url: deps.fileUrl(link.book_id, meta.id),
  };
  let fileIds = [meta.id];
  if (link.batch) {
    const done = await batchFileArrived(db, token, link.batch, meta.id);
    if ("waiting" in done)
      return {
        status: 200,
        json: {
          ok: true,
          file,
          waiting: done.waiting,
          note: done.waiting
            ? `stored; the message is posted when the other ${done.waiting} file${done.waiting > 1 ? "s arrive" : " arrives"}`
            : "stored; the message is posted with the other files",
        },
      };
    fileIds = done.fileIds;
  }
  let posted: Awaited<ReturnType<UploadDeps["post"]>>;
  try {
    posted = await deps.post(link, fileIds);
  } catch (e) {
    return { status: 400, json: { ok: false, file, error: message(e) } };
  }
  if (posted.ok) await deps.posted(link, meta, posted.id);
  return {
    status: 200,
    json: {
      ok: !!posted.ok,
      file,
      ...(link.batch
        ? {
            files: fileIds.map((id) => ({
              url: deps.fileUrl(link.book_id, id),
            })),
          }
        : {}),
      message_id: posted.id,
      error: posted.ok ? undefined : posted.error,
    },
  };
}
