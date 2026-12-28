/**
 * The seam for the text of a room's messages and doc versions in the Book's SQLite: every new write goes through
 * `storeText`, and the message projection (`Book.messageRows`) reads through `loadText`. Today both return the text as
 * it is. Gui may later want end-to-end encryption for a "Sala privada" (2026-12-28, not decided): the server then
 * keeps only ciphertext, and these two functions are where that changes. Do not add a server feature that needs the
 * plaintext of a private room (shared/privateRoom.ts) outside this seam.
 * ponytail: not yet behind it: the direct `SELECT text FROM messages` reads of src/book.ts (room search, summaries,
 * the router), the doc text in the Book's meta (`doc:<id>`) and the doc editor's state. Move them here with the
 * encryption.
 */
export const storeText = (text: string): string => text;
export const loadText = (stored: string): string => stored;
