// The deploy card at a thread's end, dismissed with its × (Valls: several PRs to prod in one thread). Kept per account
// on this device (localStorage "vb.prod.dismissed.<email>"); never on the server. The key is the epic and the deploy
// it shows (stage and time), so a new deploy, or its verification, shows the card again.
import type { Epic } from "../../../shared/room";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
type Prod = NonNullable<Epic["prod"]>;

/** How many dismissed deploys are kept (the oldest go first). */
export const KEPT_DISMISSALS = 200;
const key = (account: string) => `vb.prod.dismissed.${account}`;

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** One deploy of one epic: a new `at` or a new stage is another key. */
export function prodDismissKey(epic: string, prod: Prod): string {
  return `${epic}:${prod.stage}:${prod.at ?? ""}`;
}

export function dismissedProds(
  account: string | undefined,
  storage: Storage | null = browserStorage(),
): ReadonlySet<string> {
  if (!account || !storage) return new Set();
  try {
    const list: unknown = JSON.parse(storage.getItem(key(account)) ?? "[]");
    return new Set(
      Array.isArray(list)
        ? list
            .filter((k): k is string => typeof k === "string")
            .slice(-KEPT_DISMISSALS)
        : [],
    );
  } catch {
    return new Set();
  }
}

/** Hides this deploy's card; returns the new set. */
export function dismissProd(
  account: string | undefined,
  epic: string,
  prod: Prod,
  storage: Storage | null = browserStorage(),
): ReadonlySet<string> {
  if (!account || !storage) return new Set();
  const k = prodDismissKey(epic, prod);
  const next = [
    ...[...dismissedProds(account, storage)].filter((d) => d !== k),
    k,
  ].slice(-KEPT_DISMISSALS);
  try {
    storage.setItem(key(account), JSON.stringify(next));
  } catch {
    // Full or blocked storage: the card hides until the page reloads.
  }
  return new Set(next);
}

/** The card shows unless this very deploy was dismissed. */
export function prodCardShown(
  epic: string,
  prod: Prod | null | undefined,
  dismissed: ReadonlySet<string>,
): boolean {
  return !!prod && !dismissed.has(prodDismissKey(epic, prod));
}
