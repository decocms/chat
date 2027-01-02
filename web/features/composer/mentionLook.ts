/** A row of the @ list. `finger`: on a phone with the phone's bottom bar, as tall as a finger's target. `apart`: @room,
 *  which calls everyone, has a space over it there. */
export const mentionRowClass = (
  selected: boolean,
  finger: boolean,
  apart: boolean,
) => [
  "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left",
  selected ? "bg-accent" : "hover:bg-accent",
  finger ? "min-h-touch" : "min-h-8",
  finger && apart && "mt-2",
];
