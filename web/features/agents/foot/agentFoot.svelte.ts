import type { RoomAgentState } from "../room";
import { sawRows } from "../footShape";
import { describeFoot, footRows, type FootQueue } from "./describe";
import { createAgentDialog } from "./dialog.svelte";
import type { AgentFootProps } from "./types";

const NO_QUEUE: FootQueue = [];

/** "Seus agents" in one place of the app: how your agents are here, and what opens from them. `showMine` opens or closes
 *  the sheet (or the popover) with your agents. */
export function createAgentFoot(
  props: () => AgentFootProps,
  view: () => RoomAgentState,
  showMine: (open: boolean) => void,
) {
  const data = $derived(view().data);
  const describe = () =>
    data &&
    describeFoot({
      data,
      view: view(),
      account: props().owner.account,
      queue: props().queue ?? NO_QUEUE,
      lang: props().lang ?? "pt",
    });
  const is = $derived(describe());
  const rows = $derived(data && footRows(data));
  $effect(() => {
    if (rows !== null) sawRows(props().owner.roomId, rows);
  });
  const dialog = createAgentDialog(
    showMine,
    () => !!props().faces || (!!props().connect && !!props().phone),
  );
  return {
    dialog,
    /** Null while they load. */
    get data() {
      return data;
    },
    get is() {
      return is;
    },
    restart: (id: string) => void props().owner.restart(id),
    /** The phone's button: your agents, or the dialog when you have none. */
    openFaces() {
      if (!is) return;
      if (is.empty) dialog.add();
      else showMine(true);
    },
  };
}
