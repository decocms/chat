// The photo of the day for the reward (GET /api/day-photo, src/dayPhoto.ts): one request per page and size.
import { client } from "../../lib/client/api";
import { DayPhoto } from "../../../shared/schemas";

const asked = new Map<string, Promise<DayPhoto | null>>();
/** The photo, or null when the server did not answer (the reward then shows without it). */
export function dayPhoto(size: "compact" | "large"): Promise<DayPhoto | null> {
  let known = asked.get(size);
  if (!known) {
    known = client("/")
      .api["day-photo"].$get({ query: { size } })
      .then(async (res) => {
        const r = res.ok ? DayPhoto.safeParse(await res.json()) : null;
        return r?.success ? r.data : null;
      })
      .catch(() => {
        asked.delete(size);
        return null;
      });
    asked.set(size, known);
  }
  return known;
}
