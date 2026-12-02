// A DM on a computer is drawn in the home's layout (AppShell): its DM list and user center are the shell's, not the
// room's. The room's own part of that foot (your agents for this conversation, their switches) is a snippet the open
// DM's RoomScene hands here; AppShell draws it in its user center, where the room sidebar drew it.
import type { Snippet } from "svelte";
import { writable } from "svelte/store";

export const dmFoot = writable<Snippet | null>(null);
