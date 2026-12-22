import type { RichNode } from "./types";

type Element = Extract<RichNode, { kind: "element" }>;

/** The minimum columns for a doc table to show as cards on a narrow screen: two columns still fit as a grid. */
const MIN_COLUMNS = 3;

const elements = (node: Element, tag: string) =>
  node.children.filter(
    (child): child is Element => child.kind === "element" && child.tag === tag,
  );

/**
 * A GFM table that a narrow doc shows as cards: its header labels and the cells of each body row. Null when the
 * table is not from Markdown (a raw HTML `<table>`, which has no `|---|` line), has fewer than 3 columns or has no
 * body row: that table stays a grid.
 */
export function tableShape(node: RichNode): {
  labels: RichNode[][];
  rows: RichNode[][][];
} | null {
  if (node.kind !== "element" || node.tag !== "table" || !node.markdownTable)
    return null;
  const head = elements(node, "thead")[0],
    labels = head
      ? (elements(head, "tr")[0]
          ?.children.filter(
            (cell): cell is Element =>
              cell.kind === "element" && cell.tag === "th",
          )
          .map((cell) => cell.children) ?? [])
      : [];
  const rows = elements(node, "tbody").flatMap((body) =>
    elements(body, "tr").map((row) =>
      row.children
        .filter(
          (cell): cell is Element =>
            cell.kind === "element" && cell.tag === "td",
        )
        .map((cell) => cell.children),
    ),
  );
  return labels.length >= MIN_COLUMNS && rows.length ? { labels, rows } : null;
}
