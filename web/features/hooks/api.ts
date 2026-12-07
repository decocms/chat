import { z } from "zod";
import type { FetchLike } from "../../app/transport";

// ponytail: the Hook schema lives here until the server PR (feat/webhook-server) puts it in shared/schemas.ts.
// The routes are plain fetch for the same reason: the typed Hono client has no /hooks routes before that PR.
const when = z.union([z.number(), z.string()]);
export const Hook = z.object({
  id: z.string(),
  name: z.string(),
  thread: z.string(),
  url: z.string(),
  created_by: z.string(),
  created_at: when,
  last_used_at: z.nullable(when).optional(),
});
export type Hook = z.infer<typeof Hook>;
const HooksResult = z.object({ hooks: z.array(Hook) });

export class HooksFailure extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/** A stored time as milliseconds: a number below 1e12 is in seconds, a string is a date. */
export const hookTime = (value: number | string): number =>
  typeof value === "number"
    ? value < 1e12
      ? value * 1000
      : value
    : Date.parse(value);

/** GET/POST/DELETE /api/books/:id/threads/:thread/hooks[/:hookId[/rotate]] (decocms/chat feat/webhook-server). */
export function createHooksApi(
  roomId: string,
  thread: string,
  fetcher: FetchLike = (input, init) => fetch(input, init),
) {
  const base = `/api/books/${encodeURIComponent(roomId)}/threads/${encodeURIComponent(thread)}/hooks`;
  async function call(path: string, method: string, body?: unknown) {
    const response = await fetcher(base + path, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
    const value: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = z.object({ error: z.string() }).safeParse(value);
      throw new HooksFailure(
        error.success ? error.data.error : `HTTP ${response.status}`,
        response.status,
      );
    }
    return value;
  }
  return {
    list: async () => HooksResult.parse(await call("", "GET")).hooks,
    create: async (name: string) =>
      Hook.parse(await call("", "POST", { name })),
    rotate: async (id: string) =>
      Hook.parse(await call(`/${encodeURIComponent(id)}/rotate`, "POST")),
    revoke: async (id: string) => {
      await call(`/${encodeURIComponent(id)}`, "DELETE");
    },
  };
}
