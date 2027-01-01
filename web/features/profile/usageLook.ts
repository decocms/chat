export type UsageTone = "holo" | "plain";

/** The plan usage on the agent card's foil (`holo`) and on a plain surface. */
const LOOKS = {
  holo: {
    line: "text-holo-muted",
    strong: "text-holo-foreground",
    track: "h-0.5 bg-holo-line",
    tick: "-top-0.5 fill-holo-foreground",
    box: "rounded-lg bg-holo-line px-2 py-1.5 ring-1 ring-holo-line",
    /** The projection of a meter that runs out before its reset. */
    out: "text-holo-foreground",
  },
  plain: {
    line: "text-muted-foreground",
    strong: "text-popover-foreground",
    track: "h-1 bg-muted",
    tick: "-top-px fill-foreground",
    box: "",
    out: "text-warning",
  },
} satisfies Record<UsageTone, Record<string, string>>;
export const usageLook = (tone: UsageTone) => LOOKS[tone];
