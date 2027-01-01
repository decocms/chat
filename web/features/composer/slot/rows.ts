import type { Translate } from "../../../lib/translate";
import type { SlotNeedView, SlotRowView } from "../slotRows";

/** The row, with each of its buttons run through `press`. `close` also folds the card, so if the close fails the slot
 *  can say so. */
export const pressedRow = (
  row: SlotRowView,
  press: (run?: () => void) => void,
  fold: () => void,
): SlotRowView => ({
  ...row,
  actions: row.actions.map((action) => ({
    ...action,
    run: () => press(action.run),
  })),
  ...(row.close && {
    close: {
      ...row.close,
      run: () =>
        press(() => {
          fold();
          row.close?.run();
        }),
    },
  }),
});

/** A request that opens under its row. Without its own button (you are writing the answer), the row has the one it came
 *  with. */
export const askRow = (
  need: SlotNeedView,
  opened: boolean,
  toggle: () => void,
  t: Translate,
): SlotRowView => ({
  ...need,
  ...(opened ? { detail: need.openDetail } : {}),
  actions: need.actions.length
    ? need.actions
    : [
        {
          key: "open",
          label: t(opened ? "Recolher" : "Responder"),
          expanded: opened,
          disabled: need.close?.disabled,
          run: toggle,
        },
      ],
});

/** What a screen reader hears. */
export const rowSaid = (row: SlotRowView) =>
  [row.title, row.detail].filter(Boolean).join(". ");
