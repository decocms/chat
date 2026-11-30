/** How long a turned-down invite keeps the room from asking again (and shows as "recusou" in People). Apart from
 *  src/rooms.ts so the rules that read it (src/mentionInvite.ts) run in bun tests. */
export const DECLINE_HOLD_MS = 7 * 86_400_000;
