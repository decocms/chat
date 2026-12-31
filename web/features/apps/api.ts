import { client, coded } from "../../lib/client/api";
import type { FetchLike } from "../../app/transport";
import { AUDIO_TYPES } from "../../../shared/composition";
import {
  UNAUTHENTICATED,
  AiSpend,
  InfraMonitor,
  GrowthMetrics,
  ExternalPeople,
  type GrowthSegment,
  CostsReport,
  type InfraWindow,
  RouterStats,
  ConnectionsResult,
  CreateConnectionResult,
  RefreshConnectionResult,
  ConnectionUiResult,
  ConnectionCallResult,
  ConnectionError,
  ConnectionIdentityResult,
  OkResult,
  STUDIO_SESSION_HEADER,
} from "../../../shared/schemas";
export class AppsFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly signIn = false,
  ) {
    super(message);
  }
  get membershipDenied() {
    return this.status === 403 && this.message === "forbidden";
  }
  get sessionDenied() {
    return (
      this.status === 401 &&
      !this.signIn &&
      this.message === UNAUTHENTICATED.error
    );
  }
  get accessDenied() {
    return this.membershipDenied || this.sessionDenied;
  }
}
async function read<T>(
  response: { ok: boolean; status: number; json(): Promise<unknown> },
  schema: { parse(input: unknown): T },
): Promise<T> {
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = ConnectionError.safeParse(value);
    throw coded(
      new AppsFailure(
        failure.success ? failure.data.error : `HTTP ${response.status}`,
        response.status,
        failure.success && failure.data.sign_in === true,
      ),
      value,
      response.status,
    );
  }
  try {
    return schema.parse(value);
  } catch {
    throw Error("Invalid connection response");
  }
}
/** deco_chat_file: the most bytes one call hands to an app (the same cap as the agents' get_file). */
export const APP_FILE_MAX = 25 * 1024 * 1024;
/** A whole song on a slow phone needs longer than an RPC. */
export const APP_FILE_TIMEOUT = 60_000;
/** The id that storeFile gives every file. Nothing else reaches the URL. */
export const isAppFileId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{16}$/.test(value);
export type AppFile = { type: string; size: number; blob: Blob };
/** An audio file of this room, read with the person's session. The type and the cap are checked on the server's
 *  answer, before and while the body is read: the room's file list in memory can be partial. */
async function readAudio(
  roomId: string,
  fileId: string,
  signal: AbortSignal,
  fetcher: FetchLike = fetch,
): Promise<AppFile> {
  if (!isAppFileId(fileId)) throw Error("bad file_id");
  const response = await fetcher(
    `/api/books/${encodeURIComponent(roomId)}/files/${fileId}`,
    { signal, credentials: "same-origin", redirect: "error" },
  );
  if (!response.ok) {
    if (response.status === 404) throw Error("no such file in this room");
    const failure = ConnectionError.safeParse(
      await response.json().catch(() => null),
    );
    throw coded(
      new AppsFailure(
        failure.success ? failure.data.error : `HTTP ${response.status}`,
        response.status,
      ),
      null,
      response.status,
    );
  }
  const refuse = async (message: string): Promise<never> => {
    await response.body?.cancel().catch(() => {});
    throw Error(message);
  };
  const tooBig = `file over ${APP_FILE_MAX / 1024 / 1024} MB`;
  const type = (response.headers.get("content-type") ?? "")
    .split(";")[0]!
    .trim()
    .toLowerCase();
  if (!AUDIO_TYPES.includes(type)) return refuse("not an audio file");
  if (Number(response.headers.get("content-length")) > APP_FILE_MAX)
    return refuse(tooBig);
  if (!response.body) throw Error("empty file");
  const reader = response.body.getReader(),
    chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > APP_FILE_MAX) {
      await reader.cancel().catch(() => {});
      throw Error(tooBig);
    }
    chunks.push(part.value);
  }
  return { type, size, blob: new Blob(chunks, { type }) };
}
/** The person chose this call or allowed it, so it may carry their deco Studio session. */
const allowed = { headers: { [STUDIO_SESSION_HEADER]: "1" } };
/** Every request shape is inferred from the existing authenticated Hono routes. `studio`: the connection's
 *  studio_session, as it was when the person chose the call or allowed it. */
export function createAppsApi(roomId: string, fetcher?: FetchLike) {
  const connections = client("/", fetcher).api.books[":id"].connections;
  const id = encodeURIComponent(roomId),
    param = (cid: string) => ({ id, cid: encodeURIComponent(cid) });
  return {
    file: (fileId: string, signal: AbortSignal) =>
      readAudio(roomId, fileId, signal, fetcher),
    identity: (cid: string, signal: AbortSignal) =>
      connections[":cid"].identity
        .$post({ param: param(cid) }, { init: { signal, cache: "no-store" } })
        .then((value) => read(value, ConnectionIdentityResult)),
    list: (signal: AbortSignal) =>
      connections
        .$get({ param: { id } }, { init: { signal, cache: "no-store" } })
        .then((value) => read(value, ConnectionsResult)),
    create: (url: string, scope: "me" | "room", signal: AbortSignal) =>
      connections
        .$post(
          { param: { id }, json: { url, scope } },
          { ...allowed, init: { signal } },
        )
        .then((value) => read(value, CreateConnectionResult)),
    remove: (cid: string, signal: AbortSignal) =>
      connections[":cid"]
        .$delete({ param: param(cid) }, { init: { signal } })
        .then((value) => read(value, OkResult)),
    refresh: (cid: string, signal: AbortSignal) =>
      connections[":cid"].refresh
        .$post({ param: param(cid) }, { ...allowed, init: { signal } })
        .then((value) => read(value, RefreshConnectionResult)),
    views: (cid: string, hidden: string[], signal: AbortSignal) =>
      connections[":cid"].views
        .$post({ param: param(cid), json: { hidden } }, { init: { signal } })
        .then((value) => read(value, RefreshConnectionResult)),
    signout: (cid: string, signal: AbortSignal) =>
      connections[":cid"].signout
        .$post({ param: param(cid) }, { init: { signal } })
        .then((value) => read(value, OkResult)),
    ui: (cid: string, tool: string, signal: AbortSignal, studio = false) =>
      connections[":cid"].ui
        .$get(
          { param: param(cid), query: { tool } },
          { ...(studio && allowed), init: { signal, cache: "no-store" } },
        )
        .then((value) => read(value, ConnectionUiResult)),
    call: (
      cid: string,
      name: string,
      args: unknown,
      signal: AbortSignal,
      studio = false,
    ) =>
      connections[":cid"].call
        .$post(
          { param: param(cid), json: { name, arguments: args } },
          { ...(studio && allowed), init: { signal } },
        )
        .then((value) => read(value, ConnectionCallResult)),
    context: (cid: string, tool: string, text: string, signal: AbortSignal) =>
      connections[":cid"].context
        .$post(
          { param: param(cid), json: { tool, text } },
          { init: { signal } },
        )
        .then((value) => read(value, OkResult)),
  };
}
export type AppsApi = ReturnType<typeof createAppsApi>;

/** The report numbers a room app can read (deco_chat_ai_spend, deco_chat_router_stats, deco_chat_infra, deco_chat_growth,
 *  deco_chat_external_people, deco_chat_costs). */
export type AppMetric =
  "spend" | "router" | "infra" | "growth" | "external_people" | "costs";
/** Who growth and external_people count: segment (growth only) and a signup cohort (since, YYYY-MM-DD). */
export type AppMetricFilter = { segment?: GrowthSegment; since?: string };
export function createAppMetrics(fetcher?: FetchLike) {
  const api = client("/", fetcher).api;
  const cohort = (filter: AppMetricFilter) =>
    filter.since ? { since: filter.since } : {};
  return async (
    kind: AppMetric,
    roomId: string,
    roomOnly: boolean,
    signal: AbortSignal,
    days: InfraWindow = 7,
    filter: AppMetricFilter = {},
  ) =>
    kind === "external_people"
      ? read(
          await api.metrics["external-people"].$get(
            { query: { room: roomId, ...cohort(filter) } },
            { init: { signal, cache: "no-store" } },
          ),
          ExternalPeople,
        )
      : kind === "costs"
        ? read(
            await api.metrics.costs.$get(
              { query: { room: roomId, days: String(days) } },
              { init: { signal, cache: "no-store" } },
            ),
            CostsReport,
          )
        : kind === "growth"
          ? read(
              await api.metrics.growth.$get(
                {
                  query: {
                    room: roomId,
                    days: String(days),
                    ...(filter.segment ? { segment: filter.segment } : {}),
                    ...cohort(filter),
                  },
                },
                { init: { signal, cache: "no-store" } },
              ),
              GrowthMetrics,
            )
          : kind === "infra"
            ? read(
                await api.metrics.infra.$get(
                  { query: { room: roomId, days: String(days) } },
                  { init: { signal, cache: "no-store" } },
                ),
                InfraMonitor,
              )
            : kind === "spend"
              ? read(
                  await api.metrics["ai-spend"].$get(
                    { query: { room: roomId } },
                    { init: { signal, cache: "no-store" } },
                  ),
                  AiSpend,
                )
              : read(
                  await api.router.stats.$get(
                    { query: roomOnly ? { room: roomId } : {} },
                    { init: { signal, cache: "no-store" } },
                  ),
                  RouterStats,
                );
}
