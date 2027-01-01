import { createCell, type Reading } from "../../lib/cell.svelte";
/** The voice messages that you played on this device: the others' have the "not heard" dot until then. A list of file
 *  ids in localStorage, the newest KEEP. */
const KEY = "vb:heard",
  KEEP = 500;
function saved(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list)
      ? list.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}
const played = createCell<ReadonlySet<string>>(new Set(saved()));
export const heardVoices: Reading<ReadonlySet<string>> = played;
export function hearVoice(id: string) {
  played.update((ids) => {
    if (ids.has(id)) return ids;
    const next = [...ids, id].slice(-KEEP);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    return new Set(next);
  });
}
