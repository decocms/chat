/** The box of a card with something to do. */
export const CARD =
  "flex max-w-xl flex-col gap-3 rounded-2xl bg-card p-4 shadow-edge";
/** Your agent's face while you wait: dim until it is in, then it lights up. */
export const FACE =
  "relative rounded-xl transition-[filter,opacity,scale] duration-500 ease-(--vb-ease-out-cubic) motion-reduce:transition-none";
export const FACE_DOT =
  "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-card transition-colors duration-300";
