// What the local process and its page both know. The page imports nothing else of this folder, only types.
export const MODES = ["hoje", "novo"] as const;
export type Mode = (typeof MODES)[number];
export type PageConfig = {
  /** The chosen threads, in the operator's order. */
  keys: string[];
  /** Whose local databases these are. It does not say who. */
  account: string;
  sameWindow: "join" | "own";
  confirmMs: number;
  /** Invented messages, no real account. */
  fake: boolean;
};
