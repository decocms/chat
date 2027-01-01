import { briefKey, stepRow, type BriefKey, type BriefRow } from "../brief";
import type { BriefSummary } from "./summary.svelte";

/** What a key does on a focused row: E, S and D on what needs you; E and M on what looks done. */
function actionOf(summary: BriefSummary, row: BriefRow, key: BriefKey) {
  if (row.group === "stuck") return null;
  if (key === "e") return summary.conclude;
  if (row.group === "done") return key === "m" ? summary.keep : null;
  if (key === "s") return summary.snooze;
  return key === "d" ? summary.dismiss : null;
}

/** The keys of a focused row of the summary; J and K move in its box. */
export function rowKey(event: KeyboardEvent, summary: BriefSummary) {
  if (event.defaultPrevented) return;
  const key = briefKey(event);
  if (!key || !["j", "k", "e", "s", "d", "m"].includes(key)) return;
  const el = (event.target as HTMLElement | null)?.closest<HTMLElement>(
    "[data-brief-row]",
  );
  if (!el) return;
  const rows = [
    ...(el.closest("ul")?.querySelectorAll<HTMLElement>("[data-brief-row]") ??
      []),
  ];
  const at = rows.indexOf(el);
  if (key === "j" || key === "k") {
    event.preventDefault();
    event.stopPropagation();
    rows[stepRow(at, rows.length, key)]?.focus();
    return;
  }
  const row = summary.briefRow(el.dataset.briefRow ?? "");
  const run = row && actionOf(summary, row, key);
  if (!run) return;
  event.preventDefault();
  event.stopPropagation();
  run(row);
  // The focus stays on the list: the row that took this one's place.
  queueMicrotask(() =>
    rows
      .filter((r) => r !== el && r.isConnected)
      [Math.min(at, rows.length - 2)]?.focus(),
  );
}
