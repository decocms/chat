// Soft delete of room agents (refs plan PR 4a): a removed agent's room_agents row will stay, with removed_at set, so
// its name and owner stay readable for old messages and its stopped session. Every reader of the live seats filters
// with LIVE_SEAT; scripts/live-seat.test.ts fails on a `FROM|JOIN room_agents` that does not (or is not listed as a
// reader of removed rows too).

/** The SQL condition "this room_agents row is a live seat" for the table alias `alias` (none: the bare column). */
export const LIVE_SEAT = (alias?: string) => `${alias ? `${alias}.` : ""}removed_at IS NULL`;
