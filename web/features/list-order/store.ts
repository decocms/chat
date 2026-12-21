// The ⇅ choices of this browser, by person (model.ts): one copy for every list on screen, so the Inbox's bar and its
// list (two components) read the same choice, and a choice reaches every tab of the same page at once.
import { derived, writable, type Readable } from "svelte/store";
import {
  listPrefs,
  readListOrder,
  withListPrefs,
  writeListOrder,
  type ListKey,
  type ListPrefs,
} from "./model";

const people = writable<Record<string, Record<string, unknown>>>({});

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function loaded(all: Record<string, Record<string, unknown>>, me: string) {
  return all[me] ?? readListOrder(storage(), me);
}

/** The choice of one list for one person (the default before anything was picked, or with no `me`). */
export function listOrder(me: string, list: ListKey): Readable<ListPrefs> {
  return derived(people, (all) =>
    listPrefs(list, me ? loaded(all, me)[list] : undefined),
  );
}

/** Pick a list's choice: kept in this browser for this person (model.ts listOrderKey). */
export function setListOrder(me: string, list: ListKey, prefs: ListPrefs) {
  if (!me) return;
  people.update((all) => {
    const next = withListPrefs(loaded(all, me), list, prefs);
    writeListOrder(storage(), me, next);
    return { ...all, [me]: next };
  });
}
