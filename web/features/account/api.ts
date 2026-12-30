import { client, coded } from "../../lib/client/api";
import {
  AccessRequestResult,
  AvatarResult,
  OrgRoomsResult,
  MeAppResult,
  ConnectResult,
  ErrorBody,
  GroupResult,
  LoginsResult,
  NotificationLevelResult,
  type NotificationLevel,
  OkResult,
  SetNameResult,
  type SettingsUsage,
} from "../../../shared/schemas";
import type { FetchLike } from "../../app/transport";

const settingsUsage = client().api.me["settings-usage"];

export function recordSettingsUsage(event: SettingsUsage) {
  void settingsUsage
    .$post({ json: event }, { init: { keepalive: true } })
    .catch(() => {});
}

export class AccountFailure extends Error {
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
      new AccountFailure(
        error.success ? error.data.error : `HTTP ${response.status}`,
        response.status,
      ),
      value,
      response.status,
    );
  }
  try {
    return schema.parse(value);
  } catch {
    throw Error("invalid-response");
  }
}
export function createAccountApi(fetcher?: FetchLike) {
  const api = client("/", fetcher).api;
  return {
    logins: (signal: AbortSignal) =>
      api.me.logins
        .$get({}, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, LoginsResult)),
    notificationLevel: (level: NotificationLevel, signal: AbortSignal) =>
      api.me["notification-level"]
        .$post({ json: { level } }, { init: { signal } })
        .then((response) => read(response, NotificationLevelResult)),
    name: (name: string, signal: AbortSignal) =>
      api.me
        .$post({ json: { name } }, { init: { signal } })
        .then((response) => read(response, SetNameResult)),
    avatar: (body: Blob, signal: AbortSignal) =>
      api.me.avatar
        .$post(
          { header: { "content-type": "image/jpeg" } },
          { init: { body, signal } },
        )
        .then((response) => read(response, AvatarResult)),
    /** Write to someone: `id` = the DM is open now; none = it went as a message request (src/services.ts connect). */
    connect: (email: string, text: string | undefined, signal: AbortSignal) =>
      api.friends
        .$post({ json: { email, text } }, { init: { signal } })
        .then((response) => read(response, ConnectResult)),
    /** A private group conversation with these people (src/rooms.ts openGroup): its room's id. */
    group: (emails: string[], signal: AbortSignal) =>
      api.groups
        .$post({ json: { emails } }, { init: { signal } })
        .then((response) => read(response, GroupResult)),
    /** Decline their message request, or cancel yours. */
    dismiss: (email: string, signal: AbortSignal) =>
      api.friends[":email"]
        .$delete(
          { param: { email: encodeURIComponent(email) } },
          { init: { signal } },
        )
        .then((response) => read(response, OkResult)),
    /** Your answer to a room invite. */
    answerInvite: (room: string, yes: boolean, signal: AbortSignal) =>
      api.books[":id"].invite
        .$post(
          { param: { id: encodeURIComponent(room) }, json: { yes } },
          { init: { signal } },
        )
        .then((response) => read(response, OkResult)),
    /** The rooms open to your company domain that you did not join (the home's "Da sua empresa"). */
    orgRooms: (signal: AbortSignal) =>
      api.org.rooms
        .$get({}, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, OrgRoomsResult)),
    /** You looked at the company rooms: the ones opened up to `until` are no longer new. */
    seeOrgRooms: (until: number, signal: AbortSignal) =>
      api.org.rooms.seen
        .$post({ json: { until } }, { init: { signal } })
        .then((response) => read(response, OkResult)),
    /** Whether you run the deco.chat menu bar app (the user center's "Instale o app"). */
    meApp: (signal: AbortSignal) =>
      api.me.app
        .$get({}, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, MeAppResult)),
    /** Join a room open to your company: asking lets you in at once (src/orgRooms.ts requestAccess). */
    joinOrg: (room: string, signal: AbortSignal) =>
      api.books[":id"].request
        .$post(
          { param: { id: encodeURIComponent(room) } },
          { init: { signal } },
        )
        .then((response) => read(response, AccessRequestResult)),
  };
}
export type AccountApi = ReturnType<typeof createAccountApi>;
