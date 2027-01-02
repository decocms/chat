// The create screen ("Novo comunicado") is one dialog for the whole app (AppShell draws BroadcastComposer once). Each
// "+" that offers it (NewMessage) opens it here; its draft stays until it is sent. A room's menu opens it with that
// room's chip ("Comunicado para a sala"): the chip joins the draft.
import { createCell } from "../../lib/cell.svelte";
import type { BroadcastRoom } from "./model";

export const broadcastComposerOpen = createCell(false);
/** A room to add to the draft when the dialog opens (a room's menu). The dialog takes it once. */
export const broadcastComposerRoom = createCell<BroadcastRoom | null>(null);
export const openBroadcastComposer = (room?: BroadcastRoom) => {
  broadcastComposerRoom.set(room ?? null);
  broadcastComposerOpen.set(true);
};
/** The "Desfazer" time after "Enviar": the request goes only when it ends (docs: the 5 s undo is the app's). */
export const BROADCAST_UNDO_MS = 5000;
