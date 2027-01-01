import type { OrgRoom } from "../../../../shared/schemas";
import { homeText, type HomeLanguage } from "../../home/copy";

/** How many rooms were opened to the company after you last looked. */
export const newRooms = (rooms: readonly OrgRoom[]) =>
  rooms.filter((room) => room.new).length;

/** The button's name: "Salas da empresa", with how many are new. */
export function newRoomsLabel(fresh: number, lang: HomeLanguage) {
  if (fresh === 0) return homeText(lang, "companyRooms");
  if (fresh === 1) return homeText(lang, "companyRoomsNewOne");
  return homeText(lang, "companyRoomsNew", { n: fresh });
}

/** Who opened the room, and how many people are in it. */
export const openedBy = (room: OrgRoom, lang: HomeLanguage) =>
  homeText(lang, room.people === 1 ? "openedByOne" : "openedBy", {
    who: room.opened_by_name || room.opened_by || "",
    n: room.people,
  });

/** "Ver todas (N)". */
export const seeAll = (n: number, lang: HomeLanguage) =>
  homeText(lang, "companyRoomsAll", { n });
