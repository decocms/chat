import { closedRoom, corporateDomain } from "../../../shared/dm";
import { ORGS_PREVIEW } from "../orgs/flag";
import type { PeopleRoom } from "./model";

/** You are in a room that can open to people who are not in it (never a DM). */
const openable = (room: PeopleRoom) =>
  !closedRoom(room.id) && room.members.includes(room.me);

/** "Aberta pra @<domain>": the domain that a member with a company email can open the room to, or null. */
export const companyDomain = (room: PeopleRoom) =>
  openable(room) ? corporateDomain(room.me) : null;

/** "Aberta para membros da organização" shows when the room has an organization. Only with ?preview=orgs
 *  (web/features/orgs/flag.ts). */
export const inOrgRoom = (room: PeopleRoom) => ORGS_PREVIEW && openable(room);
