import type { RoomCommand } from "../../../../shared/commands";
import type { PanelProps, Task } from "../../../app/panels";
import type { Translate } from "../../../lib/translate";

/** What a person does to the tasks. Each says if it was sent; `error` is the last one that was not. */
export function createTaskCommands(
  input: () => { send: PanelProps["send"]; t: Translate },
) {
  let error = $state.raw("");
  function dispatch(command: RoomCommand): boolean {
    const { send, t } = input();
    try {
      if (send(command)) {
        error = "";
        return true;
      }
    } catch {
      /* Keep form data when a socket closes during dispatch. */
    }
    error = t("Não deu para enviar.");
    return false;
  }
  return {
    get error() {
      return error;
    },
    toggle: (task: Task) => dispatch({ t: "task.toggle", id: task.id }),
    rename: (task: Task, title: string) =>
      dispatch({ t: "task.rename", id: task.id, title }),
    assign: (task: Task, owner: string) =>
      dispatch({ t: "task.assign", id: task.id, owner }),
    setDue: (task: Task, due: string) =>
      dispatch({ t: "task.assign", id: task.id, due }),
    remove: (task: Task) => dispatch({ t: "task.del", id: task.id }),
  };
}
export type TaskCommands = ReturnType<typeof createTaskCommands>;
