import { untrack } from "svelte";
import { agentLive, type AgentRoom } from "../../profile/agentLive";
import type { OpenedRoom } from "./openRoom";
import type { SceneRead } from "./types";

/** Looks for a row that the pane may still draw: each 100 ms, 20 times. */
function reveal(selector: string) {
  let tries = 0;
  const look = () => {
    const row = document.querySelector<HTMLElement>(selector);
    if (row) row.scrollIntoView({ block: "center", behavior: "smooth" });
    else if (++tries < 20) setTimeout(look, 100);
  };
  setTimeout(look, 0);
}

/** Every agent card in this room reads the room's own roster, presence and acks (no request of its own). */
export function agentRoomOf(room: OpenedRoom, read: SceneRead): AgentRoom {
  const view = () => untrack(() => read.view);
  return {
    get me() {
      return view()?.sidebar.room.me;
    },
    live(email, name) {
      const sidebar = view()?.sidebar;
      if (!sidebar) return null;
      const { acks, messages, me } = sidebar.room;
      return agentLive(
        { presence: sidebar.presence, acks, messages, me, now: Date.now() },
        email,
        name,
      );
    },
    open: (msg, thread) => view()?.chat?.actions.navigate(msg, thread),
    toggle: (agent, on) => void view()?.trigger?.owner.delivery({ agent }, on),
    ago: (ts) => view()?.sidebar.vb.ago(ts) ?? "",
    // The People pane (its Bots section manages the room's bots), then that bot's row in view.
    manageBot: (botId) => {
      if (!room.current()) return;
      room.layout.setPane("people", { open: true });
      reveal(`[data-bot="${CSS.escape(botId)}"]`);
    },
  };
}
