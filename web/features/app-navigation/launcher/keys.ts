import { cycleRoom, launcherKey } from "../newThreadLauncher";
import type { RoomChoice } from "./choice.svelte";
import type { ThreadSend } from "./send.svelte";

/** Before the composer: ⌘Enter marks the send as "stay"; ⌘↑ / ⌘↓ and ⌘1…⌘9 change the room (the Inbox's). */
export function launcherKeys(
  event: KeyboardEvent,
  launcher: {
    mac: boolean;
    mod: string;
    choice: RoomChoice;
    sending: ThreadSend;
    pick: (room: string, key: string) => void;
  },
) {
  const { mac, mod, choice, sending, pick } = launcher;
  const action = launcherKey(event, mac);
  if (event.key === "Enter" && !event.shiftKey) {
    sending.stayAfter(action?.kind === "stay");
    return;
  }
  if (!action || action.kind === "stay" || choice.fixed) return;
  const { recent, others } = choice.groups;
  const order = [...recent, ...others].map((room) => room.id);
  const next =
    action.kind === "cycle"
      ? {
          room: cycleRoom(order, choice.room, action.step),
          key: action.step === 1 ? `${mod}↓` : `${mod}↑`,
        }
      : { room: recent[action.index]?.id, key: `${mod}${action.index + 1}` };
  if (!next.room) return;
  event.preventDefault();
  event.stopPropagation();
  pick(next.room, next.key);
}
