// The Herdr app (herdr.dev) and the runner's terminals. Herdr shows a herdr-core terminal only when it has the label
// `herdr.space=<id>` (its AGENTS.md: "A terminal with those labels shows up there"; an id it doesn't know becomes a new
// space); a terminal's name means nothing to it. Every hc (the one Herdr installs in ~/.local/bin, the one the deco.chat
// app ships) talks to the same core (~/.local/state/herdr-core/default), so the labels are all it takes, also when Herdr
// is installed or opened later. Herdr's spaces are in the order of its layout document; `herdr-app do space.move`
// changes it. Pure here (scripts/reconcile.test.ts); cli/deco-chat.ts runs hc and herdr-app.
import { createHash } from "node:crypto";

/** The Herdr space of a room's agents when Herdr has none for that room yet: one per room, of Herdr's own id shape
 *  (sp + 32 hex), the same on every pass, so a room's agents share it. */
export const roomSpace = (room: string) => `sp${createHash("sha256").update(`deco-chat:${room}`).digest("hex").slice(0, 32)}`;

/** A space as `herdr-app ls` lists it, with the room it belongs to (null: not a room, or not one of yours). */
export type RoomSpace = { id: string; room: string | null };

/** The spaces in the order to show: rooms' spaces take the rail's order among the places they hold now; every other
 *  space (a project, ~) stays where it is. Two spaces of one room keep their own order. */
export function spaceOrder(spaces: RoomSpace[], order: string[]): string[] {
  const rank = new Map(order.map((room, i) => [room, i]));
  const ranked = (s: RoomSpace) => s.room !== null && rank.has(s.room);
  const sorted = spaces.filter(ranked).sort((a, b) => rank.get(a.room!)! - rank.get(b.room!)!);
  let k = 0;
  return spaces.map((s) => (ranked(s) ? sorted[k++].id : s.id));
}

/** The `space.move` steps ([id, position from 1]) that turn `now` into `want`; none when it is already so. */
export function spaceMoves(now: string[], want: string[]): [string, number][] {
  const cur = [...now];
  const moves: [string, number][] = [];
  want.forEach((id, i) => {
    const j = cur.indexOf(id);
    if (j < 0 || j === i) return;
    cur.splice(j, 1);
    cur.splice(i, 0, id);
    moves.push([id, i + 1]);
  });
  return moves;
}
