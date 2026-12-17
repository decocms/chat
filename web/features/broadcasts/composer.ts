// The create screen ("Novo comunicado") is one dialog for the whole app (AppShell draws BroadcastComposer once). Each
// "+" that offers it (NewMessage) opens it here; its draft stays until it is sent.
import { writable } from "svelte/store";

export const broadcastComposerOpen = writable(false);
export const openBroadcastComposer = () => broadcastComposerOpen.set(true);
/** The "Desfazer" time after "Enviar": the request goes only when it ends (docs: the 5 s undo is the app's). */
export const BROADCAST_UNDO_MS = 5000;
