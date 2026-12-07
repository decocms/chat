import type { FetchLike } from "../../app/transport";
import type { Hook } from "./api";

/** An in-memory server for the hooks routes (src/api.ts contract): the stand-in for tests and screens. */
export function fakeHooksFetch(seed: Hook[] = []): FetchLike {
  let hooks = [...seed];
  let n = seed.length;
  let v = 0;
  const token = () => Math.random().toString(36).slice(2, 10).padEnd(8, "x");
  const url = (id: string) =>
    `https://chat.example.test/hooks/${id}/${token()}`;
  const json = (value: unknown, status = 200) =>
    Response.json(value, { status });
  return async (input, init) => {
    const path = new URL(String(input), "http://x").pathname;
    const [, id, action] =
      path.match(/\/hooks(?:\/([^/]+))?(?:\/(rotate|avatar))?$/) ?? [];
    const method = init?.method ?? "GET";
    const put = (next: Hook) => {
      hooks = hooks.map((hook) => (hook.id === next.id ? next : hook));
      return json(next);
    };
    if (!id && method === "GET") return json({ hooks });
    if (!id && method === "POST") {
      const { name } = JSON.parse(String(init?.body)) as { name: string };
      if (!name.trim()) return json({ error: "name required" }, 400);
      const made: Hook = {
        id: `wh_${++n}`,
        name,
        thread: "t",
        url: url(`wh_${n}`),
        avatar_url: null,
        created_by: "me@example.test",
        created_at: Date.now(),
        last_used_at: null,
      };
      hooks = [made, ...hooks];
      return json(made);
    }
    const at = hooks.find((hook) => hook.id === id);
    if (!at) return json({ error: "not found" }, 404);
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
        avatar_url: `/api/books/r/hook-avatar/${at.id}?v=${++v}`,
      });
    }
    if (action === "avatar" && method === "DELETE")
      return put({ ...at, avatar_url: null });
    if (!action && method === "PATCH") {
      const { name } = JSON.parse(String(init?.body)) as { name: string };
      if (!name.trim()) return json({ error: "name required" }, 400);
      return put({ ...at, name });
    }
    if (!action && method === "DELETE") {
      hooks = hooks.filter((hook) => hook !== at);
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  };
}
