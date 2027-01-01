import { avatarFirstStatus, avatarShown, markAvatarShown } from "./avatar";

/** The picture of one tile: what it starts from, and its retry. A picture that failed is drawn again (a new request)
 *  each time `online` tells; one that loaded is left alone. */
export function createTilePicture(
  url: () => string | undefined,
  online: (again: () => void) => () => void,
) {
  // Shown before on this page: the image is in the cache, so the tile starts as loaded (no empty frame, no fallback).
  const known = $derived.by(() => {
    const now = url();
    return now ? avatarShown(now) : false;
  });
  const firstStatus = $derived(avatarFirstStatus(url(), known));
  let failed = false,
    loaded = $state.raw(false),
    attempt = $state.raw(0);
  // Another picture: nothing failed and nothing loaded yet.
  $effect(() => {
    void url();
    failed = loaded = false;
  });
  $effect(() =>
    online(() => {
      if (!failed) return;
      failed = false;
      attempt++;
    }),
  );
  return {
    /** Nothing to wait for: the fallback does not draw. */
    get here() {
      return known || loaded;
    },
    get firstStatus() {
      return firstStatus;
    },
    /** The key of the image: a new number draws it again. */
    get attempt() {
      return attempt;
    },
    note(status: "loading" | "loaded" | "error") {
      const now = url();
      loaded = status === "loaded";
      if (loaded && now) markAvatarShown(now);
      if (status === "error") failed = true;
    },
  };
}
