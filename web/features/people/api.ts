import { client, coded } from "../../lib/client/api";
import { ErrorBody, OkResult, RoomOrgResult } from "../../../shared/schemas";
import type { PeopleAction } from "./model";
/** `confirm`: the room's name, typed by the owner of a Sala privada for an invite (shared/privateRoom.ts). */
export type PeopleRequest = (
  action: PeopleAction,
  email: string,
  confirm?: string,
) => Promise<void>;
/** "Aberta pra @<domain>" and "Aberta para membros da organização": read and set whether the room is open to your
 *  company email domain, and to the members of its deco organization. */
export function createRoomOrgApi(
  roomId: string,
  fetcher?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
) {
  const room = client("/", fetcher).api.books[":id"].org;
  const param = { id: encodeURIComponent(roomId) };
  const read = async (response: {
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
  }) => {
    const value: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = ErrorBody.safeParse(value);
      throw coded(
        new Error(error.success ? error.data.error : `HTTP ${response.status}`),
        value,
        response.status,
      );
    }
    return RoomOrgResult.parse(value);
  };
  return {
    get: (signal?: AbortSignal) =>
      room.$get({ param }, { init: { signal, cache: "no-store" } }).then(read),
    set: (open: boolean) => room.$post({ param, json: { open } }).then(read),
    /** "Aberta para membros da organização" (POST /api/books/:id/org-open). */
    setOrgOpen: (open: boolean) =>
      client("/", fetcher)
        .api.books[":id"]["org-open"].$post({ param, json: { open } })
        .then(read),
  };
}
/** Request and response shapes come from the validated Worker routes; the server owns authorization. */
export function createPeopleRequest(
  roomId: string,
  fetcher?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): PeopleRequest {
  const room = client("/", fetcher).api.books[":id"];
  const id = encodeURIComponent(roomId);
  return async (action, email, confirm) => {
    const response =
      action === "remove"
        ? await room.members[":email"].$delete({
            param: { id, email: encodeURIComponent(email) },
          })
        : action === "approve" || action === "deny"
          ? await room.requests.$post({
              param: { id },
              json: { email, ok: action === "approve" },
            })
          : await room.members.$post({
              param: { id },
              json: confirm === undefined ? { email } : { email, confirm },
            });
    const value: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = ErrorBody.safeParse(value);
      throw coded(
        new Error(error.success ? error.data.error : `HTTP ${response.status}`),
        value,
        response.status,
      );
    }
    if (!OkResult.safeParse(value).success)
      throw new Error("Invalid people response");
  };
}
