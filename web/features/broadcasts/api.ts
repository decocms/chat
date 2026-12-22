// The create screen's routes (src/api.ts, "Broadcasts"): preview, send, and what the screen reads to pick people.
import { client, coded } from "../../lib/client/api";
import {
  BroadcastCreateResult,
  BroadcastDomainsResult,
  BroadcastNudgeResult,
  BroadcastPeopleResult,
  BroadcastPreviewResult,
  BroadcastResult,
  ErrorBody,
  OkResult,
  type BroadcastAudience,
  type BroadcastCreateBody,
} from "../../../shared/schemas";
import type { FetchLike } from "../../app/transport";

/** A refused request: `message` is the server's text in your language when it sent one. */
export class BroadcastFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
async function read<T>(
  response: { ok: boolean; status: number; json(): Promise<unknown> },
  schema: { parse(input: unknown): T },
): Promise<T> {
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = ErrorBody.safeParse(value);
    throw coded(
      new BroadcastFailure(
        error.success ? error.data.error : "",
        response.status,
      ),
      value,
      response.status,
    );
  }
  return schema.parse(value);
}

export function createBroadcastApi(fetcher?: FetchLike) {
  const api = client("/", fetcher).api;
  return {
    /** Your company's domains (the domain chips). Also the screen's open event on the server; `from` says which
     *  entry opened it ("room": a room's menu). */
    domains: (signal: AbortSignal, from?: "room") =>
      api.broadcasts.domains
        .$get({ query: { from } }, { init: { signal, cache: "no-store" } })
        .then((r) => read(r, BroadcastDomainsResult)),
    /** People you can DM whose name or email has `q`, past the 200 of /api/me. */
    people: (q: string, signal: AbortSignal) =>
      api.broadcasts.people
        .$get({ query: { q } }, { init: { signal, cache: "no-store" } })
        .then((r) => read(r, BroadcastPeopleResult)),
    preview: (audience: BroadcastAudience, signal: AbortSignal) =>
      api.broadcasts.preview
        .$post({ json: { audience } }, { init: { signal } })
        .then((r) => read(r, BroadcastPreviewResult)),
    send: (body: BroadcastCreateBody, signal: AbortSignal) =>
      api.broadcasts
        .$post({ json: body }, { init: { signal } })
        .then((r) => read(r, BroadcastCreateResult)),
    /** One broadcast and its people. `from: "panel"`: "Ver todos" opened (its event on the server). */
    get: (id: string, signal: AbortSignal, from?: "panel") =>
      api.broadcasts[":id"]
        .$get(
          { param: { id }, query: { from } },
          { init: { signal, cache: "no-store" } },
        )
        .then((r) => read(r, BroadcastResult)),
    /** "Lembrar pendentes". Too soon (429): `next_at`, when it works again. */
    nudge: async (
      id: string,
      signal: AbortSignal,
    ): Promise<
      { nudged: number; next_at: number | null } | { too_soon: number }
    > => {
      const response = await api.broadcasts[":id"].nudge.$post(
        { param: { id } },
        { init: { signal } },
      );
      if (response.status === 429) {
        const value = BroadcastNudgeResult.safeParse(
          await response.json().catch(() => null),
        );
        return { too_soon: (value.success && value.data.next_at) || 0 };
      }
      return read(response, BroadcastNudgeResult);
    },
    /** "Encerrar". */
    close: (id: string, signal: AbortSignal) =>
      api.broadcasts[":id"].close
        .$post({ param: { id } }, { init: { signal } })
        .then((r) => read(r, OkResult)),
    /** "Dispensar" one person; `undo` brings them back. */
    dismiss: (id: string, email: string, undo: boolean, signal: AbortSignal) =>
      api.broadcasts[":id"].dismiss
        .$post(
          { param: { id }, json: { email, ...(undo ? { undo } : {}) } },
          { init: { signal } },
        )
        .then((r) => read(r, OkResult)),
  };
}
export type BroadcastApi = ReturnType<typeof createBroadcastApi>;
