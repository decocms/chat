// What the local process and its page both know. The page imports nothing else of this folder, only types.
export const MODES = ["hoje", "novo"] as const;
export type Mode = (typeof MODES)[number];
export type PageConfig = {
  /** The chosen threads, in the operator's order. */
  keys: string[];
  /** Which saved copies are these: the upstream, the account and the chosen threads, in one name that does not say them. */
  replica: string;
  sameWindow: "join" | "own";
  confirmMs: number;
  /** Invented messages, no real account. */
  fake: boolean;
};
