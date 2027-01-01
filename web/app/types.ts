import type { MeResult } from "../../shared/schemas";
/** A wait on the signed-in person. */
export type Wait = MeResult["waits"][number];

export type Bridge = {
  t: (s: string, vars?: Record<string, string | number>) => string;
  ago: (ts: number) => string;
};
