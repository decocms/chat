import type { RichNode } from "./types";

/** The key of a node in its list. A node with live apps of a doc is keyed by them, so an app keeps its frame when the
 *  text around it changes. */
export function nodeKey(
  node: RichNode,
  index: number,
  appKey: ((slot: number) => string) | undefined,
): string {
  const keys: string[] = [];
  function collect(node: RichNode) {
    if (node.kind === "element" && node.documentAppSlot !== undefined && appKey)
      keys.push(appKey(node.documentAppSlot));
    else if ("children" in node) node.children.forEach(collect);
  }
  if (appKey) collect(node);
  return keys.length ? "app:" + JSON.stringify(keys) : "node:" + index;
}
