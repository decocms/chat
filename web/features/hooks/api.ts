import { z } from "zod";
import { client, coded } from "../../lib/client/api";
import type { FetchLike } from "../../app/transport";
import {
  Hook,
  HooksResult,
  type HandleTaken,
  type PatchHookBody,
} from "../../../shared/schemas";
import {
  HOOK_MENTIONS_MAX,
  HOOK_NOTIFY,
  type HookNotify,
} from "../../../shared/webhookBot";

export type { Hook, HookNotify };
export { HOOK_MENTIONS_MAX, HOOK_NOTIFY };

/** The picture a hook may carry (PUT .../avatar): the server's limits, checked here to say it kindly. */
export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const AVATAR_MAX = 256_000;
/** null when the file is fine, else which limit it breaks. */
export const avatarProblem = (file: {
  type: string;
  size: number;
}): "type" | "empty" | "size" | null =>
  !AVATAR_TYPES.includes(file.type)
    ? "type"
    : file.size === 0
      ? "empty"
      : file.size > AVATAR_MAX
        ? "size"
        : null;

export class HooksFailure extends Error {
  constructor(
    message: string,
    readonly status = 0,
    /** A 409 `handle_taken` (a bot's install): what has the @, and a free one when the server has it. */
    readonly taken?: HandleTaken,
  ) {
    super(message);
  }
}

/** The typed routes of a thread's webhooks (src/api.ts). The picture goes as raw bytes with its own content-type. */
export function createHooksApi(
  roomId: string,
  thread: string,
  fetcher?: FetchLike,
) {
  const hooks = client("/", fetcher).api.books[":id"].threads[":thread"].hooks;
  const room = {
    id: encodeURIComponent(roomId),
    thread: encodeURIComponent(thread),
  };
  const one = (hookId: string) => ({
    ...room,
    hookId: encodeURIComponent(hookId),
  });
  type Answer = { ok: boolean; status: number; json(): Promise<unknown> };
  async function read<T>(
    response: Answer,
    schema: { parse(value: unknown): T },
  ): Promise<T> {
    const value: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = z.object({ error: z.string() }).safeParse(value);
      throw coded(
        new HooksFailure(
          error.success ? error.data.error : `HTTP ${response.status}`,
          response.status,
        ),
        value,
        response.status,
      );
    }
    return schema.parse(value);
  }
  const init = { init: { cache: "no-store" as const } };
  return {
    list: async () =>
      (await read(await hooks.$get({ param: room }, init), HooksResult)).hooks,
    /** `scope: "room"` (main thread only): each post opens a new thread. */
    create: async (name: string, scope?: "thread" | "room") =>
      read(
        await hooks.$post(
          { param: room, json: scope ? { name, scope } : { name } },
          init,
        ),
        Hook,
      ),
    /** Any of the name, the notify level and the allowed mentions (emails of the room's people). */
    update: async (id: string, json: PatchHookBody) =>
      read(await hooks[":hookId"].$patch({ param: one(id), json }, init), Hook),
    rename: async (id: string, name: string) =>
      read(
        await hooks[":hookId"].$patch({ param: one(id), json: { name } }, init),
        Hook,
      ),
    rotate: async (id: string) =>
      read(await hooks[":hookId"].rotate.$post({ param: one(id) }, init), Hook),
    setAvatar: async (id: string, file: Blob) =>
      read(
        await hooks[":hookId"].avatar.$put(
          { param: one(id) },
          { init: { body: file, headers: { "content-type": file.type } } },
        ),
        Hook,
      ),
    clearAvatar: async (id: string) =>
      read(
        await hooks[":hookId"].avatar.$delete({ param: one(id) }, init),
        Hook,
      ),
    revoke: async (id: string) => {
      await read(
        await hooks[":hookId"].$delete({ param: one(id) }, init),
        z.unknown(),
      );
    },
  };
}
