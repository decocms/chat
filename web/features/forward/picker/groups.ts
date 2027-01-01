import type { Translate } from "../../../lib/translate";
import type { ForwardDestination } from "../destinations";

/** The destinations under their titles: this room, your rooms, your DMs, and the threads that the search found. */
export const destinationGroups = (
  local: readonly ForwardDestination[],
  threads: readonly ForwardDestination[],
  t: Translate,
) =>
  (
    [
      ["here", t("Nesta sala")],
      ["rooms", t("Salas")],
      ["dms", t("Conversas")],
      ["threads", t("Threads de outras salas")],
    ] as const
  )
    .map(([group, label]) => ({
      group,
      label,
      rows: (group === "threads" ? threads : local).filter(
        (row) => row.group === group,
      ),
    }))
    .filter(({ rows }) => rows.length);
