import type { FetchLike } from "../../app/transport";
import type { Hook } from "./api";

/** The server's name rule (src/hooks.ts checkName): spaces collapsed, 1 to 40 characters, not `chat`, `vibe` or `ai`. */
const checkName = (raw: string): { name: string } | { error: string } => {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name || name.length > 40) return { error: "name: 1 to 40 characters" };
  if (
    /^@?(chat|vibe|ai)$/i.test(name) ||
    /^(chat|vibe|ai)$/i.test(
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
    )
  )
    return { error: "this name is reserved" };
  return { name };
};

/** An in-memory server for the hooks routes (src/api.ts contract): the stand-in for tests and screens. State is kept
 *  per room and thread, as the real routes scope it. `seed` goes to the thread it names (`Hook.thread`). */
export function fakeHooksFetch(seed: Hook[] = []): FetchLike {
  const rooms = new Map<string, Hook[]>();
  const key = (room: string, thread: string) => `${room}\n${thread}`;
  for (const hook of seed) {
    // A seed without a known room is served to any room.
    const k = key("*", hook.thread);
    rooms.set(k, [...(rooms.get(k) ?? []), hook]);
  }
  let n = seed.length;
  let v = 0;
  const token = () => Math.random().toString(36).slice(2, 10).padEnd(8, "x");
  const url = (id: string) =>
    `https://chat.example.test/hooks/${id}/${token()}`;
  const json = (value: unknown, status = 200) =>
    Response.json(value, { status });
  return async (input, init) => {
    const path = new URL(String(input), "http://x").pathname;
    const [, room = "", thread = "", id, action] =
      path.match(
        /\/books\/([^/]+)\/threads\/([^/]+)\/hooks(?:\/([^/]+))?(?:\/(rotate|avatar))?$/,
      ) ?? [];
    const k = rooms.has(key(room, thread))
      ? key(room, thread)
      : key("*", thread);
    const list = () => rooms.get(k) ?? [];
    const store = (next: Hook[]) => rooms.set(k, next);
    const method = init?.method ?? "GET";
    const put = (next: Hook) => {
      store(list().map((hook) => (hook.id === next.id ? next : hook)));
      return json(next);
    };
    if (!id && method === "GET") return json({ hooks: list() });
    if (!id && method === "POST") {
      const asked = JSON.parse(String(init?.body)) as {
        name: string;
        scope?: Hook["scope"];
      };
      const checked = checkName(asked.name);
      if ("error" in checked) return json(checked, 400);
      if (asked.scope === "room" && decodeURIComponent(thread) !== "main")
        return json(
          { error: 'a room webhook is made on the main thread ("main")' },
          400,
        );
      if (list().length >= 10)
        return json({ error: "at most 10 webhooks on a thread" }, 400);
      const made: Hook = {
        id: `wh_${++n}`,
        name: checked.name,
        thread: decodeURIComponent(thread),
        url: url(`wh_${n}`),
        avatar_url: null,
        created_by: "me@example.test",
        created_at: Date.now(),
        last_used_at: null,
        notify: "silent",
        allowed_mentions: [],
        scope: asked.scope === "room" ? "room" : "thread",
        wake: false,
      };
      store([made, ...list()]);
      return json(made);
    }
    const at = list().find((hook) => hook.id === id);
    if (!at) return json({ error: "webhook not found" }, 404);
    if (action === "rotate" && method === "POST")
      return put({ ...at, url: url(at.id) });
    if (action === "avatar" && method === "PUT") {
      const type = new Headers(init?.headers).get("content-type") ?? "";
      if (!["image/png", "image/jpeg", "image/webp"].includes(type))
        return json({ error: "PNG, JPEG or WebP only." }, 415);
      const size = (init?.body as Blob | undefined)?.size ?? 0;
      if (!size || size > 256_000)
        return json({ error: "Image empty or over 256 KB." }, 413);
      return put({
        ...at,
        avatar_url: `/api/books/${room}/hook-avatar/${at.id}?v=${++v}`,
      });
    }
    if (action === "avatar" && method === "DELETE")
      return put({ ...at, avatar_url: null });
    if (!action && method === "PATCH") {
      const patch = JSON.parse(String(init?.body)) as {
        name?: string;
        notify?: Hook["notify"];
        allowed_mentions?: string[];
        wake?: boolean;
      };
      let next = { ...at };
      if (patch.wake !== undefined) {
        if (at.scope !== "room")
          return json({ error: "wake is for a room webhook only" }, 400);
        next = { ...next, wake: patch.wake };
      }
      if (patch.name !== undefined) {
        const checked = checkName(patch.name);
        if ("error" in checked) return json(checked, 400);
        next = { ...next, name: checked.name };
      }
      if (patch.notify !== undefined) {
        if (!["silent", "unread", "push"].includes(patch.notify))
          return json({ error: "notify: silent, unread or push" }, 400);
        next = { ...next, notify: patch.notify };
      }
      if (patch.allowed_mentions !== undefined) {
        const list = [...new Set(patch.allowed_mentions)];
        if (list.length > 10)
          return json({ error: "allowed_mentions: at most 10 people" }, 400);
        next = { ...next, allowed_mentions: list };
      }
      return put(next);
    }
    if (!action && method === "DELETE") {
      store(list().filter((hook) => hook !== at));
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  };
}
