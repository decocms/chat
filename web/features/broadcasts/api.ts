// The create screen's routes (src/api.ts, "Broadcasts"): preview, send, and what the screen reads to pick people.
import { client } from "../../lib/client/api";
import {
  BroadcastCreateResult,
  BroadcastDomainsResult,
  BroadcastPeopleResult,
  BroadcastPreviewResult,
  BroadcastResult,
  ErrorBody,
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
    throw new BroadcastFailure(
      error.success ? error.data.error : "",
      response.status,
    );
  }
  return schema.parse(value);
}

export function createBroadcastApi(fetcher?: FetchLike) {
  const api = client("/", fetcher).api;
  return {
    /** Your company's domains (the domain chips). Also the screen's open event on the server. */
    domains: (signal: AbortSignal) =>
      api.broadcasts.domains
        .$get({}, { init: { signal, cache: "no-store" } })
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
    get: (id: string, signal: AbortSignal) =>
      api.broadcasts[":id"]
        .$get({ param: { id } }, { init: { signal, cache: "no-store" } })
        .then((r) => read(r, BroadcastResult)),
  };
}
export type BroadcastApi = ReturnType<typeof createBroadcastApi>;
