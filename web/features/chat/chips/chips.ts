import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
import type { ChipMotion } from "../arrivals";

type Motions = ReadonlyMap<string, ChipMotion>;
export type ReactionChip = {
  emoji: string;
  who: string[];
  move: ChipMotion | undefined;
};

/** One leave of a chip: a chip that comes back and leaves again is another one. */
export const leaveKey = (emoji: string, move: ChipMotion) =>
  `${emoji}:${move.seq}`;

/** The chips, and in its old place each chip whose last reaction just left: it rolls to 0, then folds away. */
export function chipsOf(
  message: ChatMessage,
  motions?: Motions,
  left?: ReadonlySet<string>,
): ReactionChip[] {
  const chips: ReactionChip[] = [];
  for (const [emoji, who] of Object.entries(message.reactions ?? {}))
    if (who.length) chips.push({ emoji, who, move: motions?.get(emoji) });
  for (const [emoji, move] of motions ?? [])
    if (move.gone && !left?.has(leaveKey(emoji, move)))
      chips.splice(Math.min(move.at, chips.length), 0, {
        emoji,
        who: [],
        move,
      });
  return chips;
}

const nameOf = (who: string, me: string, vb: ChatBridge) =>
  who === me
    ? vb.t("você")
    : who.endsWith("#agent")
      ? vb.t("Claude de {who}", { who: vb.name(who.slice(0, -6)) })
      : vb.name(who);
/** What a screen reader says for a chip: the emoji and everyone who gave it. */
export const chipLabel = (
  { emoji, who }: ReactionChip,
  me: string,
  vb: ChatBridge,
) => `${emoji} ${who.map((one) => nameOf(one, me, vb)).join(", ")}`;

const NAMES = 6;
/** The hover card's line, like Discord's: "Ana, Bruno and you reacted" (past 6 names, "and N more"). */
export function reactedText(who: string[], me: string, vb: ChatBridge) {
  const shown = who.slice(0, NAMES).map((one) => nameOf(one, me, vb)),
    rest = who.length - shown.length;
  const people = rest
    ? vb.t("{names} e mais {n}", { names: shown.join(", "), n: rest })
    : shown.length > 1
      ? vb.t("{names} e {last}", {
          names: shown.slice(0, -1).join(", "),
          last: shown.at(-1) ?? "",
        })
      : (shown[0] ?? "");
  return who.length > 1
    ? vb.t("{people} reagiram", { people })
    : vb.t("{people} reagiu", { people });
}

/** The new number came from another one: which way it rolls. */
export const countMove = (move: ChipMotion | undefined) =>
  move && move.from !== undefined ? (move.up ? "up" : "down") : undefined;

// The motion of a chip (Gimenes, "R2"). CSS only: each class names a keyframe of web/styles/tailwind.css. A new chip
// pops from 0 to 115% and settles; its slot opens from 0 width, so the 🙂 button next to it slides over. A count
// that goes up bumps the chip (two names of one keyframe, so each bump starts again); one that goes down does not.
// Reduced motion: the new chip fades in for 140 ms, nothing bumps, a count swaps.
// A pop has no `from`: it is a new chip (also one that comes back after it left).
export const chipClass = (move: ChipMotion | undefined) =>
  !move
    ? ""
    : move.from === undefined
      ? "animate-reaction-pop motion-reduce:animate-reaction-fade"
      : move.up
        ? move.seq % 2
          ? "animate-reaction-bump motion-reduce:animate-none"
          : "animate-reaction-bump-again motion-reduce:animate-none"
        : "";
export const emojiClass = (move: ChipMotion | undefined) =>
  !move
    ? ""
    : move.from === undefined
      ? "animate-reaction-wobble motion-reduce:animate-none"
      : move.up
        ? "animate-reaction-emoji-bump motion-reduce:animate-none"
        : "";
// The slot of a new chip clips the chip sideways while it opens (`overflow-x-clip`), so the chip does not paint over
// the 🙂 button next to it; it grows from its left edge. After the opening the slot clips nothing (a focus ring).
// A leaving chip's slot fades and closes after the roll to 0, and then the chip is removed (`onleft`). With reduced
// motion it only fades for 140 ms: an animation still, so its animationend removes it.
export const slotClass = (move: ChipMotion | undefined, opened: boolean) =>
  !move
    ? ""
    : move.gone
      ? "pointer-events-none animate-reaction-slot-close overflow-x-clip motion-reduce:animate-reaction-fade-out"
      : move.from === undefined
        ? [
            "animate-reaction-slot motion-reduce:animate-none",
            !opened && "overflow-x-clip motion-reduce:overflow-x-visible",
          ]
        : "";
// The number rolls: the new one comes in from below (up) or from above (down); the old one leaves the other way and
// is gone after its roll, so the chip keeps the width of the number it shows.
export const countClass = (move: ChipMotion | undefined) =>
  !move
    ? ""
    : move.from === undefined
      ? "animate-count-in-late motion-reduce:animate-none"
      : move.up
        ? "animate-count-in-up motion-reduce:animate-none"
        : "animate-count-in-down motion-reduce:animate-none";
