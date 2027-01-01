import type { MeResult, OrgRoom } from "../../../../shared/schemas";
import { corporateDomain } from "../../../../shared/dm";
import { ORGS_PREVIEW } from "../../orgs/flag";

/** The phone's announcements stay short (Gimenes, df22340d msg 3405): two cards at most, across your room invites,
 *  message requests and the rooms open to your company (flat there, msg 3404), in that order. Invites and requests
 *  past two show in place under "Ver todos (N)" (Requests `limit`); company rooms past the free cards are behind
 *  "Salas da empresa · Ver todas (N)", the sheet that was the top bar's 2×2 button. */
export const CARDS = 2;
/** The rooms open to your company that get a card, the new ones first, and whether "Salas da empresa" shows. */
export function companyRooms(
  me: MeResult,
  rooms: readonly OrgRoom[],
  orgs: number,
) {
  const listed = ORGS_PREVIEW && orgs > 0;
  if (!corporateDomain(me.email) && !listed) return { cards: [], more: false };
  const taken = (me.invites?.length ?? 0) + me.requests.length;
  const cards = [...rooms]
    .sort((a, b) => Number(b.new) - Number(a.new))
    .slice(0, Math.max(0, CARDS - taken));
  return { cards, more: rooms.length > cards.length || listed };
}
