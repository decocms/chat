import type { AccountBinding } from "./session";
import { SETTINGS_SECTIONS, type SettingsSection } from "./settings";

const isSection = (id: string): id is SettingsSection =>
  SETTINGS_SECTIONS.some((section) => section === id);

/** What decides where the settings page stands. */
export type SectionLink = {
  /** The open page, null while it is closed or has nothing to draw. Each opening has a new one. */
  page: AccountBinding | null;
  /** The address's hash, with its "#". */
  hash: string;
  /** The ways to sign in were read, or failed. */
  loaded: boolean;
};

/**
 * A link to a section (`/settings#device`) lands on it when the page opens and when the address changes, and once more
 * when the first read of the ways to sign in ends, because that list makes the page taller above the section. No other
 * update of the account moves the page: a person may be reading another section. Returns the section to go to, or null.
 */
export function createSectionLanding() {
  let last: SectionLink = { page: null, hash: "", loaded: false };
  return (now: SectionLink): SettingsSection | null => {
    const opened = now.page !== last.page,
      moved = now.hash !== last.hash,
      grew = now.loaded && !last.loaded;
    // A second read of the list (after a failure) does not count.
    last = { ...now, loaded: now.loaded || (!opened && last.loaded) };
    const id = now.hash.slice(1);
    return now.page && (opened || moved || grew) && isSection(id) ? id : null;
  };
}
