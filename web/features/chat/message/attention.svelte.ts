const LOOK_MS = 1800;

/** What draws the eye to a message for a moment: a wait on you that came, and a jump that landed on it. */
export function createAttention(waiting: () => boolean) {
  let asks = $state.raw(false),
    flash = $state.raw(false);
  $effect(() => {
    const now = waiting();
    asks = now;
    if (!now) return;
    const timer = setTimeout(() => {
      asks = false;
    }, LOOK_MS);
    return () => clearTimeout(timer);
  });
  return {
    get asks() {
      return asks;
    },
    get flash() {
      return flash;
    },
    highlight(node: HTMLElement) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const show = () => {
        clearTimeout(timer);
        flash = true;
        timer = setTimeout(() => {
          flash = false;
        }, LOOK_MS);
      };
      node.addEventListener("vb:message-highlight", show);
      return () => {
        node.removeEventListener("vb:message-highlight", show);
        clearTimeout(timer);
      };
    },
  };
}
