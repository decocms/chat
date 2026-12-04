import { writable } from "svelte/store";

/** The message whose hover toolbar a click pinned, one at a time (as the desktop app): the bar stays up without the
 *  pointer, so the mouse can travel to it. A press outside that message, Esc, or the message leaving the screen lets it
 *  go (Message.svelte). */
export const pinnedToolbar = writable<{ room: string; id: number } | null>(
  null,
);
