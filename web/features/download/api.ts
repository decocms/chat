import { authClient } from "../../lib/client/api";
import { AppRelease } from "../../../shared/schemas";
import type { FetchLike } from "../../app/transport";

/** The newest deco.chat app release (GET /auth/app); null when the server could not read it. */
export function fetchAppRelease(
  fetcher?: FetchLike,
): Promise<AppRelease | null> {
  return authClient("/", fetcher)
    .auth.app.$get()
    .then(async (r) => {
      if (!r.ok) return null;
      const p = AppRelease.safeParse(await r.json());
      return p.success ? p.data : null;
    })
    .catch(() => null);
}
