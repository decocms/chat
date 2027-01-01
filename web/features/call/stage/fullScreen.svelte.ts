/** The stage's full screen. Desktop (`fill`): the stage alone, edge to edge, like a video app (Esc or the button brings
 *  the room back as it was). Phones: the shared screen's video alone. */
export function createFullScreen(fill: () => boolean, shares: () => boolean) {
  let stage: HTMLElement | null = null;
  let video: HTMLVideoElement | null = null;
  let on = $state.raw(false);
  return {
    /** The element that goes to full screen (an attachment). */
    frame(node: HTMLElement) {
      stage = node;
      return () => {
        stage = null;
      };
    },
    /** The shared screen's video (an attachment). */
    screen(node: HTMLVideoElement) {
      video = node;
      return () => {
        video = null;
      };
    },
    /** The stage is in full screen. */
    get on() {
      return on;
    },
    /** There is something to show in full screen. */
    get can() {
      return fill() || shares();
    },
    toggle() {
      if (!fill()) return void video?.requestFullscreen();
      if (document.fullscreenElement) void document.exitFullscreen();
      else void stage?.requestFullscreen();
    },
    leave() {
      if (on) void document.exitFullscreen();
    },
    /** The page's `fullscreenchange`. */
    changed() {
      on = !!stage && document.fullscreenElement === stage;
    },
  };
}
export type FullScreen = ReturnType<typeof createFullScreen>;
