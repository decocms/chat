// A group conversation's open room (src/rooms.ts openGroup, MeBook.group) is drawn with a DM's layout. The room's
// socket does not say that it is a group: the browser marks it (web/features/home/model.ts markGroup). The mark is
// kept out of the shared room schema (shared/room.ts ships in the CLI bundle), so it is read only through here.

/** The open room's book with the browser's group mark. */
export type GroupBook<B> = B & { group?: boolean };

/** This book is a group conversation's (marked by markGroup). */
export const isGroupBook = (book: object): boolean =>
  (book as GroupBook<object>).group === true;
