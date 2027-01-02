import { avatarShown, markAvatarShown } from "./avatar";

type Status = "loading" | "loaded" | "error";
/** Two versions of one picture (`?v=`), not the pictures of two people or rooms. */
const samePicture = (one: string | undefined, other: string) =>
  one?.split("?")[0] === other.split("?")[0];

/** The picture of one tile: its status, and its retry. A picture that failed is drawn again (a new request) each time
 *  `online` tells; one that loaded is left alone.
 *
 *  The status tells the primitive when to show the image. After "loaded" the primitive does not follow another URL: the
 *  `<img>` keeps the old version until the new one is here, so its own load and error come here too. */
export function createTilePicture(
  url: () => string | undefined,
  online: (again: () => void) => () => void,
) {
  /** What was last heard, and of which picture. */
  let heard = $state.raw<{ url?: string; status: Status }>({
      status: "loading",
    }),
    attempt = $state.raw(0);
  const status = $derived.by<Status>(() => {
    const now = url();
    // Without a picture, "loaded" from one that went away would hide the fallback and leave an empty tile.
    if (!now) return "loading";
    if (now === heard.url) return heard.status;
    // The version before stays until this one is here. Another person's picture does not: it would be under a wrong name.
    const before = heard.status === "loaded" && samePicture(heard.url, now);
    // One shown before on this page is in the cache: no empty frame.
    return before || avatarShown(now) ? "loaded" : "loading";
  });
  $effect(() => {
    if (!url()) heard = { status: "loading" };
  });
  $effect(() =>
    online(() => {
      if (status !== "error") return;
      heard = { url: url(), status: "loading" };
      attempt++;
    }),
  );
  const hear = (next: Status) => {
    const now = url();
    if (next === "loaded" && now) markAvatarShown(now);
    if (now !== heard.url || next !== heard.status)
      heard = { url: now, status: next };
  };
  return {
    get status() {
      return status;
    },
    /** From the primitive. */
    set status(next) {
      hear(next);
    },
    /** From the image on the page: it is here, or it does not come. */
    arrived: () => hear("loaded"),
    missed: () => hear("error"),
    /** The key of the image: a new number draws it again. */
    get attempt() {
      return attempt;
    },
  };
}
