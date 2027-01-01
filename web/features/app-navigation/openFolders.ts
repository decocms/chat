// Which of your rail folders are open, on this device, per person (localStorage "vb_rail_open:<email>"). The folders
// themselves are on the server (src/railFolders.ts); open or closed is how you left this screen.
import { createCell, type Reading } from "../../lib/cell.svelte";

const key = (email: string) => `vb_rail_open:${email}`;

function load(email: string | null): ReadonlySet<string> {
  if (!email) return new Set();
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key(email)) ?? "[]");
    return new Set(
      Array.isArray(list)
        ? list
            .filter((id): id is string => typeof id === "string")
            .slice(0, 300)
        : [],
    );
  } catch {
    return new Set();
  }
}

export function createOpenFolders(account: string | null) {
  let owner = account;
  const ids = createCell<ReadonlySet<string>>(load(owner));
  const save = (next: ReadonlySet<string>) => {
    ids.set(next);
    if (!owner) return;
    try {
      localStorage.setItem(key(owner), JSON.stringify([...next]));
    } catch {}
  };
  return {
    ids: ids as Reading<ReadonlySet<string>>,
    toggle(id: string) {
      const next = new Set(ids.peek());
      if (!next.delete(id)) next.add(id);
      save(next);
    },
    open(id: string) {
      if (!ids.peek().has(id)) save(new Set([...ids.peek(), id]));
    },
    closeAll() {
      if (ids.peek().size) save(new Set());
    },
    /** The signed-in person changed (or just loaded): their own open folders. */
    belongsTo(account: string | null) {
      if (account === owner) return;
      owner = account;
      ids.set(load(owner));
    },
  };
}
