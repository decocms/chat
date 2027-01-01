import type { MeResult } from "../../../../shared/schemas";
import { roomsOnly } from "../../home/model";

/** The rooms where a cloud agent can start, the one you opened last first. */
export const cloudRooms = (me: MeResult | null) =>
  [...roomsOnly(me?.books ?? [])]
    .sort((a, b) => (b.opened_at ?? 0) - (a.opened_at ?? 0))
    .map((book) => ({ id: book.id, title: book.title || book.id }));
