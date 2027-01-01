type Dialog = typeof import("../../hooks/HooksDialog.svelte").default;

/** "Webhooks" of a room's main thread. The dialog is loaded on first use: the rail stays light. */
export function createRoomHooks(onfail: () => void) {
  let room = $state.raw<string | null>(null);
  let dialog = $state.raw<Dialog | null>(null);
  return {
    /** The room whose dialog is open. */
    get room() {
      return room;
    },
    get Dialog() {
      return dialog;
    },
    async open(id: string) {
      room = id;
      if (dialog) return;
      try {
        dialog = (await import("../../hooks/HooksDialog.svelte")).default;
      } catch {
        if (room === id) room = null;
        onfail();
      }
    },
    close() {
      room = null;
    },
  };
}
