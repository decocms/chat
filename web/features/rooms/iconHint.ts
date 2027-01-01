import { iconHintHidden, showsIconHint, type IconHintRoom } from "./iconIdeas";

/** This browser's storage, or null when the person blocks site data. */
export const hintPrefs = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** Does "Dê uma cara pra esta sala" show now? `closed`: its ✕ was clicked in this visit. */
export const iconHintShows = (
  room: IconHintRoom | null | undefined,
  me: string | null | undefined,
  closed: boolean,
) =>
  !!room &&
  !!me &&
  showsIconHint(
    room,
    me,
    Date.now(),
    closed || iconHintHidden(hintPrefs(), me, room.id),
  );
