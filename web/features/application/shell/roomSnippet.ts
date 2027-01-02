import type { Snippet } from "svelte";
import type { ApplicationRoomPresentation } from "../shellTypes";

/** Draws a room: Application.svelte gives it. */
export type RoomSnippet = Snippet<[ApplicationRoomPresentation]>;
