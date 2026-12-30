import { client, coded } from "../../lib/client/api";
import {
  ErrorBody,
  HandleTaken,
  SetHandleResult,
} from "../../../shared/schemas";
import type { OrgRoomsResult } from "../../../shared/schemas";
import { createAccountApi, type AccountApi } from "../account/api";
import { fetchProfile, forgetProfile } from "../profile/api";
/** The routes the onboarding uses, the web's own (the deco.chat app calls the same ones). */
export type OnboardingApi = {
  /** Your @ as the server made it (GET /auth/profile/<email>); null = not read. */
  handle(email: string): Promise<string | null>;
  /** POST /api/me {name}: the name as kept. */
  name(name: string): Promise<string>;
  /** POST /api/me/handle: the @ as kept, or why not (409 handle_taken: taken, or reserved by deco.chat). */
  setHandle(
    handle: string,
  ): Promise<{ handle: string } | { error: "taken" | "invalid" | "reserved" }>;
  /** GET /api/org/rooms: the rooms open to your company that you did not join. */
  orgRooms(): Promise<OrgRoomsResult>;
  /** POST /api/books/<id>/request: a room open to your company lets you in at once. */
  join(room: string): Promise<void>;
  /** After a save: the cached profile (with the old @) is dropped. */
  forget(email: string): void;
};
const timeout = () => AbortSignal.timeout(15_000);
export function createOnboardingApi(
  account: AccountApi = createAccountApi(),
): OnboardingApi {
  return {
    handle: (email) => fetchProfile(email).then((p) => p?.handle ?? null),
    name: (name) => account.name(name, timeout()).then((r) => r.name),
    async setHandle(handle) {
      const r = await client("/").api.me.handle.$post(
        { json: { handle } },
        { init: { signal: timeout() } },
      );
      const value: unknown = await r.json().catch(() => null);
      const status: number = r.status;
      if (r.ok) return SetHandleResult.parse(value);
      const body = ErrorBody.safeParse(value);
      if (r.status === 409) {
        const taken = HandleTaken.safeParse(value);
        return {
          error:
            taken.success && taken.data.taken_by === "reserved"
              ? "reserved"
              : "taken",
        };
      }
      if (r.status === 400) return { error: "invalid" };
      throw coded(
        Error(body.success ? body.data.error : `HTTP ${status}`),
        value,
        status,
      );
    },
    orgRooms: () => account.orgRooms(timeout()),
    join: (room) => account.joinOrg(room, timeout()).then(() => {}),
    forget: (email) => forgetProfile(email),
  };
}
