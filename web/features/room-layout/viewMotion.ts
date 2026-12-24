// How a phone's room changes its view (the foot bar's Doc, Threads, Chat, Apps, Arquivos): the new view fades in and
// rises a little over the one that you leave, and the chat, which is under them all, shows as a view fades out. Each
// view is one surface: its background and what is in it move together. Only opacity and translate move, in the time of
// the room switch (application/browser.ts), so the compositor runs it and a tap in the middle goes to the new view.
// It starts two frames in: the first frame after the tap already shows the new view, not a clear one.
const MOTION =
  "duration-180 ease-out [transition-delay:-32ms] motion-reduce:transition-none";
const ENTERS = "starting:translate-y-3 starting:opacity-0";

/** The classes of a view (the threads panel, the pane). `covered`: it is not shown because another view comes in over
 *  it, so it stays as it is until that one is there. `switched`: RoomLayoutState. */
export function viewClass(view: {
  shown: boolean;
  covered: boolean;
  switched: boolean;
}) {
  return [
    view.switched
      ? "transition-[opacity,translate,visibility]"
      : "transition-none",
    view.shown
      ? ["visible z-21", view.switched && [MOTION, ENTERS]]
      : [
          "invisible z-20 translate-y-3 opacity-0",
          view.switched &&
            (view.covered
              ? "delay-150 duration-0 motion-reduce:transition-none"
              : MOTION),
        ],
  ];
}

/** How long a pane stays drawn under the pane that takes its place: past that one's fade, also on a slow phone, where
 *  the fade starts late. It is covered, so nobody sees when it goes. */
export const LEAVING_MS = 600;

/** The same motion for a pane that takes another pane's place inside the open sheet. `transition-none`: a duration
 *  alone transitions every property, also the visibility that the pane's content inherits. */
export const PANE_ENTERS =
  "relative z-1 min-h-full animate-in bg-background transition-none duration-180 ease-out [--tw-animation-delay:-32ms] [--tw-enter-opacity:0] [--tw-enter-translate-y:0.75rem] motion-reduce:animate-none";
/** Under it, with all that it stacks (`z-0`: its own bars stay under too). */
export const PANE_LEAVES = "absolute! inset-0 z-0 overflow-hidden";
