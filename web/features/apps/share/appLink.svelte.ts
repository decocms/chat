import type { ShareResult } from "../../../../shared/schemas";
import { askShareLink, setShareLink, type AppShare } from "../share";

/** One app's public link: who sees the app, and the change of it. */
export function createAppLink(
  share: () => AppShare,
  fileId: () => string,
  /** As last seen in this tab. Undefined: not known yet. */
  read: () => ShareResult | null | undefined,
) {
  let busy = $state.raw(false);
  // The same link again, in a new list of links or a new row, stops here: the button and the popover do not run.
  const link = $derived(read()),
    isPublic = $derived(!!link);
  // Reads only the file, not the links: another card's answer must not run it again.
  $effect(() => askShareLink(share(), fileId()));
  return {
    get link() {
      return link;
    },
    get public() {
      return isPublic;
    },
    /** It cannot change now: a change is on its way, or the link is not known yet. */
    get locked() {
      return busy || link === undefined;
    },
    async showTo(next: "private" | "public") {
      const now = link,
        file = fileId();
      if (busy || (next === "public") === !!now) return;
      busy = true;
      if (next === "public") {
        const made = await share().publish(file);
        if (made) setShareLink(file, made);
      } else if (now && (await share().unpublish(now.token)))
        setShareLink(file, null);
      busy = false;
    },
  };
}
export type AppLink = ReturnType<typeof createAppLink>;
