/**
 * On screen: drawn, and not hidden by CSS. `checkVisibility` came to Safari in 17.4. On an older iPhone a call throws,
 * so there its boxes and its computed `visibility` say it.
 */
export function visible(node: Element) {
  if (typeof node.checkVisibility === "function")
    return node.checkVisibility({ visibilityProperty: true });
  return (
    node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility === "visible"
  );
}
