// The photo of the day for the reward (GET /api/day-photo, src/dayPhoto.ts): one request per page and size. The city is
// the one of the browser's time zone (America/Sao_Paulo: São Paulo); the server keeps one answer per city and day.
import { client } from "../../lib/client/api";
import { DayPhoto } from "../../../shared/schemas";

const asked = new Map<string, Promise<DayPhoto | null>>();
/** The photo, or null when the server did not answer (the reward then shows without it). */
export function dayPhoto(size: "compact" | "large"): Promise<DayPhoto | null> {
  let known = asked.get(size);
  if (!known) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    known = client("/")
      .api["day-photo"].$get({ query: { size, tz } })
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
