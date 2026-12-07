import type { FetchLike } from "../../app/transport";
import type { Hook } from "./api";

/** An in-memory server for the four hooks routes: the stand-in for tests and screens until feat/webhook-server lands. */
export function fakeHooksFetch(seed: Hook[] = []): FetchLike {
  let hooks = [...seed];
  let n = seed.length;
  const token = () => Math.random().toString(36).slice(2, 10).padEnd(8, "x");
  const url = (id: string) =>
    `https://chat.example.test/hooks/${id}/${token()}`;
  const json = (value: unknown, status = 200) =>
    Response.json(value, { status });
  return async (input, init) => {
    const path = new URL(String(input), "http://x").pathname;
    const [, id, action] =
      path.match(/\/hooks(?:\/([^/]+))?(?:\/(rotate))?$/) ?? [];
    const method = init?.method ?? "GET";
    if (!id && method === "GET") return json({ hooks });
    if (!id && method === "POST") {
      const { name } = JSON.parse(String(init?.body)) as { name: string };
      if (!name.trim()) return json({ error: "name required" }, 400);
      const made: Hook = {
        id: `wh_${++n}`,
        name,
        thread: "t",
        url: url(`wh_${n}`),
        created_by: "me@example.test",
        created_at: Date.now(),
        last_used_at: null,
      };
      hooks = [made, ...hooks];
      return json(made);
    }
    const at = hooks.find((hook) => hook.id === id);
    if (!at) return json({ error: "not found" }, 404);
    if (action === "rotate" && method === "POST") {
      const rotated = { ...at, url: url(at.id) };
      hooks = hooks.map((hook) => (hook === at ? rotated : hook));
      return json(rotated);
    }
    if (method === "DELETE") {
      hooks = hooks.filter((hook) => hook !== at);
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  };
}
