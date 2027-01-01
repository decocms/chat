import { tick } from "svelte";
import { createSectionLanding } from "../sectionLanding";
import type { AccountState } from "../session";

/** A link to a section (`/settings#cloud`) lands on it, once the sections are drawn (sectionLanding.ts says when). */
export function followSectionLink(account: () => AccountState) {
  let hash = $state.raw(location.hash);
  $effect(() => {
    const changed = () => (hash = location.hash);
    addEventListener("hashchange", changed);
    addEventListener("popstate", changed);
    return () => {
      removeEventListener("hashchange", changed);
      removeEventListener("popstate", changed);
    };
  });
  const land = createSectionLanding();
  const page = $derived(
    account().open && account().me ? account().binding : null,
  );
  const loaded = $derived(!!account().logins || !!account().loginsError);
  $effect(() => {
    const id = land({ page, hash, loaded });
    if (id)
      void tick().then(() =>
        document.getElementById(id)?.scrollIntoView({ block: "start" }),
      );
  });
}
