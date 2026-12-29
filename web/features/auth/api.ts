import { authClient, client, coded } from "../../lib/client/api";
import {
  AccessContext,
  AccessRequestResult,
  ConsentContext,
  ConsentError,
  ErrorBody,
  LoginContext,
  OkResult,
} from "../../../shared/schemas";
import { createContentRpcClient } from "../../../shared/contentRpc";
import type { ScheduledItem } from "../../../shared/schedule";
import type { FetchLike } from "../../app/transport";
export class AuthFailure extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly returnTo?: string,
  ) {
    super(message);
  }
}
type ResponseBody = { ok: boolean; status: number; json(): Promise<unknown> };
async function json(response: ResponseBody): Promise<unknown> {
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = ErrorBody.safeParse(value);
    throw coded(
      new AuthFailure(
        error.success ? error.data.error : `HTTP ${response.status}`,
        response.status,
      ),
      value,
      response.status,
    );
  }
  return value;
}
export function oauthQuery(search: string) {
  const query = new Map<string, string | string[]>();
  for (const [key, value] of new URLSearchParams(search)) {
    const before = query.get(key);
    query.set(
      key,
      before === undefined
        ? value
        : Array.isArray(before)
          ? [...before, value]
          : [before, value],
    );
  }
  return Object.fromEntries(query);
}
export function createAuthApi(fetcher?: FetchLike) {
  const auth = authClient("/", fetcher).auth,
    api = client("/", fetcher).api,
    rpc = createContentRpcClient(fetcher ?? fetch);
  return {
    async login(search: string, signal?: AbortSignal) {
      const query = new URLSearchParams(search);
      const value = await json(
        await auth.context.$get(
          {
            query: {
              next: query.get("next") ?? undefined,
              error: query.get("error") ?? undefined,
              step: query.get("step") ?? undefined,
            },
          },
          { init: { signal } },
        ),
      );
      return LoginContext.parse(value);
    },
    async access(id: string, signal?: AbortSignal) {
      return AccessContext.parse(
        await json(
          await auth.room[":id"].$get(
            { param: { id: encodeURIComponent(id) } },
            // A membership proof: never from the HTTP cache.
            { init: { signal, cache: "no-store" } },
          ),
        ),
      );
    },
    /** Your scheduled messages of this room that were not sent. Empty when it cannot be read: the page says the rest. */
    async unsent(id: string): Promise<readonly ScheduledItem[]> {
      const out = await rpc
        .call("scheduled.unsent", { room: id })
        .catch(() => undefined);
      return out?.ok ? out.result.items : [];
    },
    async answerInvite(id: string, yes: boolean, signal?: AbortSignal) {
      return OkResult.parse(
        await json(
          await api.books[":id"].invite.$post(
            { param: { id: encodeURIComponent(id) }, json: { yes } },
            { init: { signal } },
          ),
        ),
      );
    },
    async ask(id: string, signal?: AbortSignal) {
      return AccessRequestResult.parse(
        await json(
          await api.books[":id"].request.$post(
            { param: { id: encodeURIComponent(id) } },
            { init: { signal } },
          ),
        ),
      );
    },
    async consent(search: string, signal?: AbortSignal) {
      // OAuth protocol parameter values pass unchanged to the published typed endpoint; the provider validates them.
      const response = await api.authorize.context.$get(
        { query: oauthQuery(search) },
        { init: { signal } },
      );
      const value: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = ConsentError.safeParse(value);
        throw coded(
          new AuthFailure(
            error.success ? error.data.error : `HTTP ${response.status}`,
            response.status,
            error.success ? error.data.redirect_to : undefined,
          ),
          value,
          response.status,
        );
      }
      return ConsentContext.parse(value);
    },
  };
}
export type AuthApi = ReturnType<typeof createAuthApi>;

/** Owned account logout: success requires the server's JSON acknowledgement,
 * not merely a successful HTTP status (for example a redirected HTML page). */
export function createAuthLogoutApi(fetcher?: FetchLike) {
  const auth = authClient("/", fetcher).auth;
  return async (all: boolean) =>
    OkResult.parse(
      await json(
        await (all ? auth["logout-all"].$post({}) : auth.logout.$post({})),
      ),
    );
}
