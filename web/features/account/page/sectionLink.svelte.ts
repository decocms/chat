import { tick } from "svelte";
import { SETTINGS_SECTIONS } from "../settings";
const isSection = (id: string) =>
  (SETTINGS_SECTIONS as readonly string[]).includes(id);

/** A link to a section (`/settings#cloud`) lands on it, once the sections are drawn. */
export function followSectionLink(drawn: () => boolean) {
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
  $effect(() => {
    const id = hash.slice(1);
    if (drawn() && isSection(id))
      void tick().then(() =>
        document.getElementById(id)?.scrollIntoView({ block: "start" }),
      );
  });
}
