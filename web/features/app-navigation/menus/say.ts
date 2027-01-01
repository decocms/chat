import type { NoticeAction } from "../../room-sidebar/threadActions";
import { snackbar } from "../../snackbar/store";

/** What an item did, in the app's one snackbar (ds-aviso v4: one at a time): "Copiado", or why it did not go. */
export const say = (text: string, action?: NoticeAction) => {
  snackbar.notice(text, action ? 8_000 : 2_500, action);
};
