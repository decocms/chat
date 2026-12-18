/** Unread conversations first, then newest activity within each group. */
export function conversationOrder(
  a: { unread: boolean | number; at: number },
  b: { unread: boolean | number; at: number },
) {
  return Number(!!b.unread) - Number(!!a.unread) || b.at - a.at;
}
